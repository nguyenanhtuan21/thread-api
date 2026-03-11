import express from 'express';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import cookieSession from 'cookie-session';
import axios from 'axios';
import JSONbig from 'json-bigint';
import { 
  addOrUpdateAccount, getAccounts, getAccountDetail, removeAccount,
  addScheduledPost, getScheduledPosts, deleteScheduledPost, getDuePosts, updateScheduledPostStatus 
} from './database.js';

const JSONbigString = JSONbig({ storeAsString: true });

// Load env vars
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 8080;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session setup
app.use(cookieSession({
  name: 'session',
  keys: [process.env.SECRET_KEY || 'local-dev-secret'],
  maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
}));

// Helper: axios instance that parses BigInt-safe JSON
const bigIntTransform = {
  transformResponse: [data => {
    try {
      return JSONbigString.parse(data);
    } catch (e) {
      return data;
    }
  }]
};

// --- THREADS API CONFIG ---
const THREADS_APP_ID = process.env.APP_ID;
const THREADS_SECRET_KEY = process.env.SECRET_KEY;
const REDIRECT_URI = 'https://localhost:8080/auth/threads/callback';
const SCOPES = 'threads_basic,threads_content_publish,threads_manage_insights,threads_read_replies';

// Middleware to ensure account is selected
const withAccount = async (req, res, next) => {
  if (!req.session.activeAccountId) {
    return res.status(401).json({ error: 'No active account selected' });
  }
  
  const account = await getAccountDetail(req.session.activeAccountId);
  if (!account) {
    req.session.activeAccountId = null;
    return res.status(401).json({ error: 'Account not found in database' });
  }
  
  req.threadsAccessToken = account.access_token;
  req.threadsUserId = account.id;
  next();
};

// --- AUTH ROUTES ---
app.get('/api/auth/login', (req, res) => {
  const authUrl = `https://threads.net/oauth/authorize?client_id=${THREADS_APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=${SCOPES}&response_type=code`;
  res.redirect(authUrl);
});

app.get('/auth/threads/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) return res.status(400).send(`OAuth Error: ${error}`);
  if (!code) return res.status(400).send('No code provided');

  try {
    const tokenResponse = await axios.post('https://graph.threads.net/oauth/access_token', new URLSearchParams({
      client_id: THREADS_APP_ID,
      client_secret: THREADS_SECRET_KEY,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
      code: code
    }).toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    const shortToken = tokenResponse.data.access_token;
    const userId = tokenResponse.data.user_id;

    const longLivedResponse = await axios.get(`https://graph.threads.net/access_token?grant_type=th_exchange_token&client_secret=${THREADS_SECRET_KEY}&access_token=${shortToken}`);
    const longToken = longLivedResponse.data.access_token;

    // Fetch profile to save info
    const profileRes = await axios.get(`https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url&access_token=${longToken}`);
    const profile = profileRes.data;

    await addOrUpdateAccount({
      id: profile.id,
      username: profile.username,
      name: profile.name,
      avatar_url: profile.threads_profile_picture_url,
      access_token: longToken
    });

    req.session.activeAccountId = profile.id;
    res.redirect('/');
  } catch (err) {
    console.error('Auth Error:', err.response?.data || err.message);
    res.status(500).send('Authentication failed');
  }
});

// --- ACCOUNT MGMT ROUTES ---
app.get('/api/accounts', async (req, res) => {
  try {
    const accounts = await getAccounts();
    res.json({ accounts, activeId: req.session.activeAccountId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

// NEW: Aggregate Insights for all accounts
app.get('/api/accounts/aggregate-insights', async (req, res) => {
  try {
    const accounts = await getAccounts();
    const results = await Promise.allSettled(accounts.map(async (acc) => {
      const detail = await getAccountDetail(acc.id);
      try {
        const response = await axios.get(
          `https://graph.threads.net/v1.0/me/threads_insights?metric=views,likes,replies,reposts,quotes,followers_count&access_token=${detail.access_token}`
        );
        return { 
          id: acc.id, 
          username: acc.username, 
          avatar_url: acc.avatar_url,
          insights: response.data.data 
        };
      } catch (err) {
        return { id: acc.id, username: acc.username, error: 'Auth failed' };
      }
    }));

    const data = results.map(r => r.status === 'fulfilled' ? r.value : { error: 'Failed' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate report' });
  }
});

// NEW: Top posts across all accounts
app.get('/api/accounts/aggregate-posts', async (req, res) => {
  try {
    const accounts = await getAccounts();
    const allPosts = [];

    await Promise.allSettled(accounts.map(async (acc) => {
      const detail = await getAccountDetail(acc.id);
      try {
        // 1. Get last 5 posts
        const postsRes = await axios.get(
          `https://graph.threads.net/v1.0/me/threads?fields=id,text,timestamp,shortcode,username&limit=5&access_token=${detail.access_token}`
        );
        
        const posts = postsRes.data.data || [];
        
        // 2. Get insights for each post
        const postsWithInsights = await Promise.all(posts.map(async (p) => {
          try {
            const insRes = await axios.get(
              `https://graph.threads.net/v1.0/${p.id}/insights?metric=views,likes,replies&access_token=${detail.access_token}`
            );
            const metrics = {};
            insRes.data.data.forEach(m => {
              metrics[m.name] = m.values?.[0]?.value ?? 0;
            });
            return { ...p, metrics, avatar_url: acc.avatar_url };
          } catch {
            return { ...p, metrics: { views: 0, likes: 0, replies: 0 }, avatar_url: acc.avatar_url };
          }
        }));

        allPosts.push(...postsWithInsights);
      } catch (err) {
        console.error(`Failed to fetch posts for ${acc.username}`);
      }
    }));

    // Sort by views descending
    const sorted = allPosts.sort((a, b) => (b.metrics.views || 0) - (a.metrics.views || 0)).slice(0, 10);
    res.json(sorted);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch top posts' });
  }
});

app.post('/api/accounts/switch', (req, res) => {
  const { id } = req.body;
  req.session.activeAccountId = id;
  res.json({ success: true });
});

// --- SCHEDULING ROUTES ---
app.post('/api/scheduled', async (req, res) => {
  const { account_id, text, image_url, scheduled_at } = req.body;
  if (!account_id || !text || !scheduled_at) {
     return res.status(400).json({ error: 'Missing required fields' });
  }
  try {
    const id = await addScheduledPost({ account_id, text, image_url, scheduled_at });
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to schedule post' });
  }
});

app.post('/api/scheduled/bulk', async (req, res) => {
  const { posts } = req.body; // Array of { account_id, text, image_url, scheduled_at }
  if (!posts || !Array.isArray(posts)) {
    return res.status(400).json({ error: 'Invalid posts data' });
  }
  try {
    const results = [];
    for (const p of posts) {
      const id = await addScheduledPost(p);
      results.push(id);
    }
    res.json({ success: true, count: results.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to bulk schedule posts' });
  }
});

app.get('/api/scheduled', async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const posts = await getScheduledPosts(status);
    res.json(posts);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch scheduled posts' });
  }
});

app.delete('/api/scheduled/:id', async (req, res) => {
  try {
    await deleteScheduledPost(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete scheduled post' });
  }
});

// --- BACKGROUND SCHEDULER ---
const processScheduledPosts = async () => {
  try {
    const duePosts = await getDuePosts();
    if (duePosts.length === 0) return;

    console.log(`Processing ${duePosts.length} scheduled posts...`);

    for (const post of duePosts) {
      try {
        const media_type = post.image_url ? 'IMAGE' : 'TEXT';
        const payload = { 
          media_type, 
          text: post.text, 
          access_token: post.access_token 
        };
        if (post.image_url) payload.image_url = post.image_url;

        // 1. Create container
        const containerRes = await axios.post(`https://graph.threads.net/v1.0/me/threads`, payload, bigIntTransform);
        const creationId = containerRes.data.id;

        // 2. Wait 5s for images
        if (media_type === 'IMAGE') await new Promise(r => setTimeout(r, 5000));

        // 3. Publish
        await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
          creation_id: creationId,
          access_token: post.access_token
        });

        await updateScheduledPostStatus(post.id, 'sent');
        console.log(`Scheduled post ${post.id} published successfully`);
      } catch (err) {
        console.error(`Failed to publish scheduled post ${post.id}:`, err.response?.data || err.message);
        await updateScheduledPostStatus(post.id, 'failed', err.response?.data?.error?.message || err.message);
      }
    }
  } catch (err) {
    console.error('Scheduler error:', err);
  }
};

// Check for due posts every minute
setInterval(processScheduledPosts, 60000);

app.delete('/api/accounts/:id', async (req, res) => {
  try {
    await removeAccount(req.params.id);
    if (req.session.activeAccountId === req.params.id) {
       req.session.activeAccountId = null;
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to remove account' });
  }
});

app.get('/api/auth/status', async (req, res) => {
  if (req.session.activeAccountId) {
    const account = await getAccountDetail(req.session.activeAccountId);
    res.json({ authenticated: true, account });
  } else {
    res.json({ authenticated: false });
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session = null;
  res.json({ success: true });
});

// --- THREADS API ROUTES (withAccount middleware) ---

app.get('/api/threads/profile', withAccount, async (req, res) => {
  try {
    const response = await axios.get(`https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url,threads_biography&access_token=${req.threadsAccessToken}`);
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

app.get('/api/threads/posts', withAccount, async (req, res) => {
  try {
    const limit = req.query.limit || 10;
    const response = await axios.get(
      `https://graph.threads.net/v1.0/me/threads?fields=id,text,timestamp,media_type,media_url,permalink,is_quote_post,username&limit=${limit}&access_token=${req.threadsAccessToken}`,
      bigIntTransform
    );
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch threads' });
  }
});

app.get('/api/threads/post/:id', withAccount, async (req, res) => {
  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/${req.params.id}?fields=id,text,timestamp,media_type,media_url,permalink,username,is_quote_post&access_token=${req.threadsAccessToken}`,
      bigIntTransform
    );
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch thread' });
  }
});

app.get('/api/threads/post/:id/insights', withAccount, async (req, res) => {
  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/${req.params.id}/insights?metric=views,likes,replies,reposts,quotes,shares&access_token=${req.threadsAccessToken}`
    );
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch insights' });
  }
});

app.get('/api/threads/insights', withAccount, async (req, res) => {
  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/me/threads_insights?metric=views,likes,replies,reposts,quotes,followers_count&access_token=${req.threadsAccessToken}`
    );
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user insights' });
  }
});

app.get('/api/threads/publishing-limit', withAccount, async (req, res) => {
  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/me/threads_publishing_limit?fields=quota_usage,config&access_token=${req.threadsAccessToken}`
    );
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch publishing limit' });
  }
});

app.post('/api/threads/publish', withAccount, async (req, res) => {
  const { text, reply_control } = req.body;
  if (!text) return res.status(400).json({ error: 'Text content is required' });

  try {
    const containerPayload = { media_type: 'TEXT', text: text, access_token: req.threadsAccessToken };
    if (reply_control) containerPayload.reply_control = reply_control;

    const containerResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads`, containerPayload, bigIntTransform);
    const creationId = containerResponse.data.id;

    const publishResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
       creation_id: creationId,
       access_token: req.threadsAccessToken
    });

    res.json({ success: true, id: publishResponse.data.id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to publish thread' });
  }
});

app.post('/api/threads/publish-image', withAccount, async (req, res) => {
  const { image_url, text, reply_control } = req.body;
  if (!image_url) return res.status(400).json({ error: 'image_url is required' });

  try {
    const containerPayload = { media_type: 'IMAGE', image_url: image_url, access_token: req.threadsAccessToken };
    if (text) containerPayload.text = text;
    if (reply_control) containerPayload.reply_control = reply_control;

    const containerResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads`, containerPayload, bigIntTransform);
    const creationId = containerResponse.data.id;

    await new Promise(resolve => setTimeout(resolve, 5000));

    const publishResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
       creation_id: creationId,
       access_token: req.threadsAccessToken
    });

    res.json({ success: true, id: publishResponse.data.id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to publish image thread' });
  }
});

app.post('/api/threads/reply', withAccount, async (req, res) => {
  const { reply_to_id, text } = req.body;
  if (!reply_to_id || !text) return res.status(400).json({ error: 'reply_to_id and text are required' });

  try {
    const containerResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads`, {
        media_type: 'TEXT', text: text, reply_to_id: reply_to_id, access_token: req.threadsAccessToken
      }, bigIntTransform);

    const creationId = containerResponse.data.id;
    const publishResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
       creation_id: creationId, access_token: req.threadsAccessToken
    });

    res.json({ success: true, id: publishResponse.data.id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to post reply' });
  }
});

// --- STATIC FILES ---
app.use(express.static(path.join(__dirname, 'dist')));
app.get('/{0,}', (req, res) => {
  if (!req.path.startsWith('/api') && !req.path.startsWith('/auth')) {
     res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  } else {
     res.status(404).json({ error: 'Not found' });
  }
});

const credentials = { 
  key: fs.readFileSync(path.join(__dirname, 'certs', 'localhost.key'), 'utf8'),
  cert: fs.readFileSync(path.join(__dirname, 'certs', 'localhost.cert'), 'utf8')
};

https.createServer(credentials, app).listen(port, () => {
  console.log(`HTTPS Server running on https://localhost:${port}`);
});
