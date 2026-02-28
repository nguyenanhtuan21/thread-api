import express from 'express';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import cookieSession from 'cookie-session';
import axios from 'axios';
import JSONbig from 'json-bigint';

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
  maxAge: 24 * 60 * 60 * 1000 // 24 hours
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

// Basic test route
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Threads Demo API Running' });
});

// --- THREADS API CONFIG ---
const THREADS_APP_ID = process.env.APP_ID;
const THREADS_SECRET_KEY = process.env.SECRET_KEY;
const REDIRECT_URI = 'https://localhost:8080/auth/threads/callback';
const SCOPES = 'threads_basic,threads_content_publish,threads_manage_insights,threads_read_replies';

// --- AUTH ROUTES ---
app.get('/api/auth/login', (req, res) => {
  const authUrl = `https://threads.net/oauth/authorize?client_id=${THREADS_APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=${SCOPES}&response_type=code`;
  res.redirect(authUrl);
});

app.get('/auth/threads/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    return res.status(400).send(`OAuth Error: ${error}`);
  }

  if (!code) {
     return res.status(400).send('No code provided');
  }

  try {
    // 1. Exchange code for short-lived token
    const tokenResponse = await axios.post('https://graph.threads.net/oauth/access_token', new URLSearchParams({
      client_id: THREADS_APP_ID,
      client_secret: THREADS_SECRET_KEY,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
      code: code
    }).toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    const accessToken = tokenResponse.data.access_token;
    const userId = tokenResponse.data.user_id;

    // 2. Exchange for long-lived token
    const longLivedResponse = await axios.get(`https://graph.threads.net/access_token?grant_type=th_exchange_token&client_secret=${THREADS_SECRET_KEY}&access_token=${accessToken}`);
    
    // Save to session
    req.session.accessToken = longLivedResponse.data.access_token;
    req.session.userId = userId;

    // Redirect to frontend dashboard
    res.redirect('/');
  } catch (err) {
    console.error('Error exchanging token:', err.response?.data || err.message);
    res.status(500).send('Failed to authenticate with Threads');
  }
});

app.get('/api/auth/status', (req, res) => {
  if (req.session && req.session.accessToken) {
    res.json({ authenticated: true, userId: req.session.userId });
  } else {
    res.json({ authenticated: false });
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session = null;
  res.json({ success: true });
});

// --- THREADS API ROUTES ---

// GET profile
app.get('/api/threads/profile', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const response = await axios.get(`https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url,threads_biography&access_token=${req.session.accessToken}`);
    res.json(response.data);
  } catch (err) {
    console.error('Profile fetch error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// GET list of user's threads
app.get('/api/threads/posts', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const limit = req.query.limit || 10;
    const response = await axios.get(
      `https://graph.threads.net/v1.0/me/threads?fields=id,text,timestamp,media_type,media_url,permalink,is_quote_post,username&limit=${limit}&access_token=${req.session.accessToken}`,
      bigIntTransform
    );
    res.json(response.data);
  } catch (err) {
    console.error('Posts list error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch threads', details: err.response?.data });
  }
});

// GET single thread detail
app.get('/api/threads/post/:id', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/${req.params.id}?fields=id,text,timestamp,media_type,media_url,permalink,username,is_quote_post&access_token=${req.session.accessToken}`,
      bigIntTransform
    );
    res.json(response.data);
  } catch (err) {
    console.error('Post detail error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch thread', details: err.response?.data });
  }
});

// GET media insights for a specific thread
app.get('/api/threads/post/:id/insights', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/${req.params.id}/insights?metric=views,likes,replies,reposts,quotes,shares&access_token=${req.session.accessToken}`
    );
    res.json(response.data);
  } catch (err) {
    console.error('Media insights error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch insights', details: err.response?.data });
  }
});

// GET user-level insights
app.get('/api/threads/insights', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/me/threads_insights?metric=views,likes,replies,reposts,quotes,followers_count&access_token=${req.session.accessToken}`
    );
    res.json(response.data);
  } catch (err) {
    console.error('User insights error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch user insights', details: err.response?.data });
  }
});

// GET publishing limit / quota
app.get('/api/threads/publishing-limit', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const response = await axios.get(
      `https://graph.threads.net/v1.0/me/threads_publishing_limit?fields=quota_usage,config&access_token=${req.session.accessToken}`
    );
    res.json(response.data);
  } catch (err) {
    console.error('Publishing limit error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch publishing limit', details: err.response?.data });
  }
});

// POST publish text thread
app.post('/api/threads/publish', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });
  
  const { text, reply_control } = req.body;
  if (!text) return res.status(400).json({ error: 'Text content is required' });

  try {
    // 1. Create container
    const containerPayload = {
      media_type: 'TEXT',
      text: text,
      access_token: req.session.accessToken
    };
    if (reply_control) containerPayload.reply_control = reply_control;

    const containerResponse = await axios.post(
      `https://graph.threads.net/v1.0/me/threads`,
      containerPayload,
      bigIntTransform
    );

    const creationId = containerResponse.data.id;

    // 2. Publish
    const publishResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
       creation_id: creationId,
       access_token: req.session.accessToken
    });

    res.json({ success: true, id: publishResponse.data.id });
  } catch (err) {
    console.error('Publish error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to publish thread', details: err.response?.data });
  }
});

// POST publish image thread
app.post('/api/threads/publish-image', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });
  
  const { image_url, text, reply_control } = req.body;
  if (!image_url) return res.status(400).json({ error: 'image_url is required' });

  try {
    // 1. Create image container
    const containerPayload = {
      media_type: 'IMAGE',
      image_url: image_url,
      access_token: req.session.accessToken
    };
    if (text) containerPayload.text = text;
    if (reply_control) containerPayload.reply_control = reply_control;

    const containerResponse = await axios.post(
      `https://graph.threads.net/v1.0/me/threads`,
      containerPayload,
      bigIntTransform
    );

    const creationId = containerResponse.data.id;

    // 2. Wait a moment for server processing
    await new Promise(resolve => setTimeout(resolve, 5000));

    // 3. Publish
    const publishResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
       creation_id: creationId,
       access_token: req.session.accessToken
    });

    res.json({ success: true, id: publishResponse.data.id });
  } catch (err) {
    console.error('Image publish error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to publish image thread', details: err.response?.data });
  }
});

// POST reply to a thread
app.post('/api/threads/reply', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Unauthorized' });
  
  const { reply_to_id, text } = req.body;
  if (!reply_to_id || !text) return res.status(400).json({ error: 'reply_to_id and text are required' });

  try {
    // 1. Create reply container
    const containerResponse = await axios.post(
      `https://graph.threads.net/v1.0/me/threads`,
      {
        media_type: 'TEXT',
        text: text,
        reply_to_id: reply_to_id,
        access_token: req.session.accessToken
      },
      bigIntTransform
    );

    const creationId = containerResponse.data.id;

    // 2. Publish reply
    const publishResponse = await axios.post(`https://graph.threads.net/v1.0/me/threads_publish`, {
       creation_id: creationId,
       access_token: req.session.accessToken
    });

    res.json({ success: true, id: publishResponse.data.id });
  } catch (err) {
    console.error('Reply error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to post reply', details: err.response?.data });
  }
});

// --- WEBHOOK ROUTES ---
app.post('/webhooks/threads/deauthorize', (req, res) => {
  console.log('Received deauthorize webhook:', req.body);
  res.status(200).send('OK');
});

app.post('/webhooks/threads/data-deletion', (req, res) => {
  console.log('Received data-deletion webhook:', req.body);
  res.status(200).send('OK');
});

app.use(express.static(path.join(__dirname, 'dist')));

app.get('/{0,}', (req, res) => {
  if (!req.path.startsWith('/api') && !req.path.startsWith('/auth') && !req.path.startsWith('/webhooks')) {
     res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  } else {
     res.status(404).json({ error: 'Not found' });
  }
});

// Read certificates
const privateKey = fs.readFileSync(path.join(__dirname, 'certs', 'localhost.key'), 'utf8');
const certificate = fs.readFileSync(path.join(__dirname, 'certs', 'localhost.cert'), 'utf8');

const credentials = { key: privateKey, cert: certificate };

const httpsServer = https.createServer(credentials, app);

httpsServer.listen(port, () => {
  console.log(`HTTPS Server running on https://localhost:${port}`);
});
