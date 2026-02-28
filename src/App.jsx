import { useState, useEffect, useCallback } from 'react'

// ---------- helpers ----------
const API = (path, opts) => fetch(path, opts).then(r => r.json())

function StatusMsg({ status }) {
  if (!status || status.type === 'loading') return null
  return (
    <div className={`status-message status-${status.type}`}>
      {status.type === 'success' ? '✓ ' : '✗ '}{status.msg}
    </div>
  )
}

// ---------- tabs ----------
const TABS = ['Profile', 'Compose', 'My Threads', 'Insights']

// ============================
// Tab: Profile
// ============================
function ProfileTab({ profile }) {
  const [limit, setLimit] = useState(null)
  const [limitLoading, setLimitLoading] = useState(true)

  useEffect(() => {
    API('/api/threads/publishing-limit')
      .then(d => setLimit(d))
      .catch(() => setLimit({ error: 'Could not load' }))
      .finally(() => setLimitLoading(false))
  }, [])

  if (!profile) return <p className="muted">No profile loaded.</p>

  return (
    <div>
      <div className="profile-header">
        {profile.threads_profile_picture_url
          ? <img src={profile.threads_profile_picture_url} alt="Avatar" className="avatar" />
          : <div className="avatar avatar-placeholder" />}
        <div>
          <h2 className="username">@{profile.username || 'User'}</h2>
          <p className="name">{profile.name}</p>
          {profile.threads_biography && <p className="bio">{profile.threads_biography}</p>}
        </div>
      </div>

      <div className="section-title">Publishing Quota</div>
      {limitLoading ? (
        <p className="muted">Loading quota…</p>
      ) : limit?.error ? (
        <p className="muted">{limit.error}</p>
      ) : limit?.data?.[0] ? (
        <div className="quota-card">
          <div className="quota-row">
            <span>Used</span>
            <strong>{limit.data[0].quota_usage ?? '—'}</strong>
          </div>
          {limit.data[0].config && (
            <>
              <div className="quota-row">
                <span>Limit</span>
                <strong>{limit.data[0].config.quota_total ?? '—'}</strong>
              </div>
              <div className="quota-row">
                <span>Window</span>
                <strong>{limit.data[0].config.quota_duration ?? '—'}s</strong>
              </div>
            </>
          )}
        </div>
      ) : (
        <p className="muted">No quota data available.</p>
      )}
    </div>
  )
}

// ============================
// Tab: Compose
// ============================
function ComposeTab() {
  const [mode, setMode] = useState('text') // 'text' | 'image' | 'reply'
  const [text, setText] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [replyToId, setReplyToId] = useState('')
  const [replyText, setReplyText] = useState('')
  const [replyControl, setReplyControl] = useState('everyone')
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)

  const reset = () => {
    setText(''); setImageUrl(''); setReplyToId(''); setReplyText(''); setStatus(null)
  }

  const handleTextPublish = async () => {
    if (!text.trim()) return
    setLoading(true)
    setStatus({ type: 'loading' })
    try {
      const data = await API('/api/threads/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, reply_control: replyControl })
      })
      if (data.success) {
        setStatus({ type: 'success', msg: `Posted! ID: ${data.id}` })
        setText('')
      } else {
        setStatus({ type: 'error', msg: data.error || JSON.stringify(data.details) })
      }
    } catch { setStatus({ type: 'error', msg: 'Network error' }) }
    finally { setLoading(false) }
  }

  const handleImagePublish = async () => {
    if (!imageUrl.trim()) return
    setLoading(true)
    setStatus({ type: 'loading', msg: 'Uploading image (this may take ~5s)...' })
    try {
      const data = await API('/api/threads/publish-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_url: imageUrl, text, reply_control: replyControl })
      })
      if (data.success) {
        setStatus({ type: 'success', msg: `Image posted! ID: ${data.id}` })
        setImageUrl(''); setText('')
      } else {
        setStatus({ type: 'error', msg: data.error || JSON.stringify(data.details) })
      }
    } catch { setStatus({ type: 'error', msg: 'Network error' }) }
    finally { setLoading(false) }
  }

  const handleReply = async () => {
    if (!replyToId.trim() || !replyText.trim()) return
    setLoading(true)
    setStatus({ type: 'loading' })
    try {
      const data = await API('/api/threads/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reply_to_id: replyToId, text: replyText })
      })
      if (data.success) {
        setStatus({ type: 'success', msg: `Reply posted! ID: ${data.id}` })
        setReplyToId(''); setReplyText('')
      } else {
        setStatus({ type: 'error', msg: data.error || JSON.stringify(data.details) })
      }
    } catch { setStatus({ type: 'error', msg: 'Network error' }) }
    finally { setLoading(false) }
  }

  return (
    <div>
      <div className="mode-selector">
        {['text', 'image', 'reply'].map(m => (
          <button
            key={m}
            className={`mode-btn ${mode === m ? 'mode-btn-active' : ''}`}
            onClick={() => { setMode(m); reset() }}
          >
            {m === 'text' ? '📝 Text' : m === 'image' ? '🖼 Image' : '💬 Reply'}
          </button>
        ))}
      </div>

      {mode !== 'reply' && (
        <>
          {mode === 'image' && (
            <input
              className="text-input"
              placeholder="Public image URL (e.g. https://example.com/photo.jpg)"
              value={imageUrl}
              onChange={e => setImageUrl(e.target.value)}
            />
          )}
          <textarea
            className="textarea-compose"
            placeholder={mode === 'image' ? 'Caption (optional)' : "What's new? (max 500 chars)"}
            value={text}
            maxLength={500}
            onChange={e => setText(e.target.value)}
          />
          <div className="char-count">{text.length}/500</div>
          <div className="reply-control-row">
            <label>Who can reply:</label>
            <select className="select-input" value={replyControl} onChange={e => setReplyControl(e.target.value)}>
              <option value="everyone">Everyone</option>
              <option value="accounts_you_follow">Accounts you follow</option>
              <option value="mentioned_only">Mentioned only</option>
              <option value="followers_only">Followers only</option>
            </select>
          </div>
          <button
            className="publish-btn"
            onClick={mode === 'image' ? handleImagePublish : handleTextPublish}
            disabled={loading || (mode === 'text' ? !text.trim() : !imageUrl.trim())}
          >
            {loading ? (status?.msg || 'Publishing...') : `Publish ${mode === 'image' ? 'Image' : 'Thread'}`}
          </button>
        </>
      )}

      {mode === 'reply' && (
        <>
          <input
            className="text-input"
            placeholder="Thread ID to reply to"
            value={replyToId}
            onChange={e => setReplyToId(e.target.value)}
          />
          <textarea
            className="textarea-compose"
            placeholder="Your reply text…"
            value={replyText}
            maxLength={500}
            onChange={e => setReplyText(e.target.value)}
          />
          <div className="char-count">{replyText.length}/500</div>
          <button
            className="publish-btn"
            onClick={handleReply}
            disabled={loading || !replyToId.trim() || !replyText.trim()}
          >
            {loading ? 'Posting reply…' : 'Post Reply'}
          </button>
        </>
      )}

      <StatusMsg status={status} />
    </div>
  )
}

// ============================
// Tab: My Threads
// ============================
function ThreadItem({ post }) {
  const [expanded, setExpanded] = useState(false)
  const [insights, setInsights] = useState(null)
  const [insightsLoading, setInsightsLoading] = useState(false)
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyStatus, setReplyStatus] = useState(null)

  const loadInsights = async () => {
    if (insights) return
    setInsightsLoading(true)
    try {
      const d = await API(`/api/threads/post/${post.id}/insights`)
      setInsights(d)
    } catch { setInsights({ error: 'Failed' }) }
    finally { setInsightsLoading(false) }
  }

  const handleInsights = () => {
    setExpanded(v => !v)
    if (!insights) loadInsights()
  }

  const postReply = async () => {
    if (!replyText.trim()) return
    setReplyStatus({ type: 'loading' })
    try {
      const data = await API('/api/threads/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reply_to_id: post.id, text: replyText })
      })
      if (data.success) {
        setReplyStatus({ type: 'success', msg: `Replied! ID: ${data.id}` })
        setReplyText('')
      } else {
        setReplyStatus({ type: 'error', msg: data.error || JSON.stringify(data.details) })
      }
    } catch { setReplyStatus({ type: 'error', msg: 'Network error' }) }
  }

  const metricMap = {}
  if (insights?.data) {
    insights.data.forEach(m => {
      metricMap[m.name] = m.values?.[0]?.value ?? 0
    })
  }

  return (
    <div className="thread-item">
      <div className="thread-type-badge">{post.media_type || 'TEXT'}</div>
      <p className="thread-text">{post.text || <em className="muted">No text</em>}</p>
      {post.media_url && (
        <img src={post.media_url} alt="media" className="thread-media-img" />
      )}
      <div className="thread-meta">
        <span>{new Date(post.timestamp).toLocaleString('vi-VN')}</span>
        {post.permalink && (
          <a href={post.permalink} target="_blank" rel="noreferrer" className="permalink-link">
            View on Threads ↗
          </a>
        )}
        <span className="thread-id">ID: {post.id}</span>
      </div>

      <div className="thread-actions">
        <button className="action-btn" onClick={handleInsights}>
          {expanded ? '▲ Hide Insights' : '📊 Show Insights'}
        </button>
        <button className="action-btn" onClick={() => setReplyOpen(v => !v)}>
          {replyOpen ? '✕ Cancel' : '💬 Reply'}
        </button>
      </div>

      {expanded && (
        <div className="insights-mini">
          {insightsLoading ? (
            <p className="muted">Loading insights…</p>
          ) : insights?.error ? (
            <p className="muted">{insights.error}</p>
          ) : (
            <div className="metrics-row">
              {['views', 'likes', 'replies', 'reposts', 'quotes', 'shares'].map(m => (
                <div key={m} className="metric-pill">
                  <span className="metric-val">{metricMap[m] ?? '—'}</span>
                  <span className="metric-lbl">{m}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {replyOpen && (
        <div className="inline-reply">
          <textarea
            className="textarea-compose"
            placeholder="Write a reply…"
            value={replyText}
            maxLength={500}
            onChange={e => setReplyText(e.target.value)}
            style={{ minHeight: 70 }}
          />
          <button className="publish-btn" onClick={postReply} disabled={!replyText.trim()}>
            Post Reply
          </button>
          <StatusMsg status={replyStatus} />
        </div>
      )}
    </div>
  )
}

function MyThreadsTab() {
  const [posts, setPosts] = useState(null)
  const [loading, setLoading] = useState(true)
  const [limit, setLimit] = useState(10)

  const load = useCallback((n) => {
    setLoading(true)
    API(`/api/threads/posts?limit=${n}`)
      .then(d => setPosts(d))
      .catch(() => setPosts({ error: 'Failed to load' }))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load(limit) }, [load, limit])

  if (loading) return <p className="muted">Loading threads…</p>
  if (posts?.error) return <p className="muted">Error: {posts.error}</p>

  const items = posts?.data || []

  return (
    <div>
      <div className="list-header">
        <span>{items.length} threads</span>
        <div className="limit-controls">
          <span>Show:</span>
          {[5, 10, 25].map(n => (
            <button
              key={n}
              className={`limit-btn ${limit === n ? 'limit-btn-active' : ''}`}
              onClick={() => setLimit(n)}
            >{n}</button>
          ))}
        </div>
      </div>

      {items.length === 0
        ? <p className="muted">No threads found.</p>
        : items.map(p => <ThreadItem key={p.id} post={p} />)
      }
    </div>
  )
}

// ============================
// Tab: Insights
// ============================
function InsightsTab() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    API('/api/threads/insights')
      .then(d => setData(d))
      .catch(() => setData({ error: 'Failed to load insights' }))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <p className="muted">Loading your analytics…</p>
  if (data?.error) return <p className="muted">Error: {data.error} — <em>threads_manage_insights scope required, please re-login.</em></p>

  const metrics = {}
  if (data?.data) {
    data.data.forEach(m => {
      const val = m.total_value?.value ?? m.values?.reduce((a, b) => a + (b.value || 0), 0) ?? '—'
      metrics[m.name] = { value: val, title: m.title || m.name }
    })
  }

  const icons = {
    views: '👁', likes: '❤️', replies: '💬', reposts: '🔁',
    quotes: '💭', clicks: '🔗', followers_count: '👥'
  }

  return (
    <div>
      <p className="muted" style={{ marginBottom: '1.5rem' }}>
        User-level analytics (default: last 2 days)
      </p>
      <div className="insights-grid">
        {Object.entries(metrics).map(([key, m]) => (
          <div key={key} className="insight-card">
            <div className="insight-icon">{icons[key] || '📈'}</div>
            <div className="insight-value">{typeof m.value === 'number' ? m.value.toLocaleString() : m.value}</div>
            <div className="insight-label">{m.title}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ============================
// Root App
// ============================
function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(0)

  useEffect(() => { checkAuth() }, [])

  const checkAuth = async () => {
    try {
      const d = await API('/api/auth/status')
      if (d.authenticated) {
        setIsAuthenticated(true)
        fetchProfile()
      } else {
        setLoading(false)
      }
    } catch {
      setLoading(false)
    }
  }

  const fetchProfile = async () => {
    try {
      const d = await API('/api/threads/profile')
      if (!d.error) setProfile(d)
    } catch { }
    finally { setLoading(false) }
  }

  const logout = async () => {
    await API('/api/auth/logout', { method: 'POST' })
    setIsAuthenticated(false)
    setProfile(null)
  }

  if (loading) {
    return (
      <div className="card center-card">
        <div className="spinner" />
        <p className="muted">Loading…</p>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="card center-card">
        <div className="app-logo">🧵</div>
        <h1>Threads API Tester</h1>
        <p className="muted">Sign in with your Threads account to test all API endpoints.</p>
        <button onClick={() => window.location.href = '/api/auth/login'} className="login-btn">
          <svg style={{ width: 22, height: 22 }} viewBox="0 0 192 192" fill="none">
            <path d="M141.537 88.988a66.667 66.667 0 0 0-2.518-1.143c-1.482-27.307-16.403-42.94-41.457-43.1h-.34c-14.986 0-27.449 6.396-35.12 18.035l13.779 9.452c5.73-8.694 14.723-10.548 21.348-10.548h.229c8.249.053 14.474 2.452 18.503 7.129 2.932 3.405 4.893 8.111 5.864 14.05-7.314-1.243-15.224-1.626-23.68-1.14-23.82 1.371-39.134 15.264-38.105 34.568.522 9.792 5.4 18.216 13.735 23.719 7.047 4.652 16.124 6.927 25.557 6.412 12.458-.683 22.231-5.436 29.049-14.127 5.178-6.6 8.453-15.153 9.899-25.93 5.937 3.583 10.337 8.298 12.767 13.966 4.132 9.635 4.373 25.468-8.546 38.376-11.319 11.308-24.925 16.2-45.488 16.351-22.809-.169-40.06-7.484-51.275-21.742C35.236 139.966 29.808 120.682 29.605 96c.203-24.682 5.63-43.966 16.133-57.317C56.954 24.425 74.204 17.11 97.013 16.94c22.975.17 40.526 7.52 52.171 21.847 5.71 7.026 10.015 15.86 12.853 26.162l16.147-4.308c-3.44-12.68-8.853-23.606-16.219-32.668C147.036 9.607 125.202.195 97.07 0h-.113C68.882.195 47.292 9.642 32.788 28.08 19.882 44.485 13.224 67.315 13.001 95.932L13 96v.067c.224 28.617 6.882 51.447 19.788 67.854C47.292 182.358 68.882 191.805 96.957 192h.113c24.96-.173 42.554-6.708 57.048-21.189 18.963-18.945 18.392-42.692 12.142-57.27-4.484-10.454-13.033-18.945-24.723-24.553Z" fill="currentColor" />
            <path d="M98.44 129.507c-10.177.568-20.793-3.985-21.313-13.714-.37-6.952 4.93-14.664 20.893-15.578 1.828-.105 3.622-.155 5.38-.155a97.6 97.6 0 0 1 17.107 1.509c-1.957 24.396-12.72 27.374-22.067 27.938Z" fill="currentColor" />
          </svg>
          Login with Threads
        </button>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-left">
          <span className="app-logo-sm">🧵</span>
          <span className="header-title">Threads API Tester</span>
        </div>
        {profile && (
          <div className="header-right">
            {profile.threads_profile_picture_url
              ? <img src={profile.threads_profile_picture_url} alt="avatar" className="header-avatar" />
              : <div className="header-avatar avatar-placeholder" />}
            <span className="header-username">@{profile.username}</span>
            <button className="logout-btn" onClick={logout}>Logout</button>
          </div>
        )}
      </header>

      <div className="tab-bar">
        {TABS.map((t, i) => (
          <button
            key={t}
            className={`tab-btn ${activeTab === i ? 'tab-btn-active' : ''}`}
            onClick={() => setActiveTab(i)}
          >
            {['👤', '✏️', '📋', '📊'][i]} {t}
          </button>
        ))}
      </div>

      <div className="tab-content card">
        {activeTab === 0 && <ProfileTab profile={profile} />}
        {activeTab === 1 && <ComposeTab />}
        {activeTab === 2 && <MyThreadsTab />}
        {activeTab === 3 && <InsightsTab />}
      </div>
    </div>
  )
}

export default App
