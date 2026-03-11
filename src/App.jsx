import { useState, useEffect, useCallback } from 'react'
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell 
} from 'recharts'
import Papa from 'papaparse'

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
const TABS = ['Profile', 'Compose', 'My Threads', 'Insights', 'Aggregate', 'Scheduler']

// ============================
// Tab: Scheduler (Queue Management)
// ============================
function SchedulerTab({ accounts }) {
  const [text, setText] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [accountId, setAccountId] = useState('')
  const [posts, setPosts] = useState([])
  const [failedPosts, setFailedPosts] = useState([])
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState(null)

  useEffect(() => { loadAll() }, [])

  const loadAll = async () => {
    const [pending, failed] = await Promise.all([
      API('/api/scheduled?status=pending'),
      API('/api/scheduled?status=failed')
    ])
    setPosts(pending)
    setFailedPosts(failed)
  }

  const handleSchedule = async () => {
    if (!accountId || !text || !scheduledAt) return
    setLoading(true)
    try {
      const isoDate = new Date(scheduledAt).toISOString().replace('T', ' ').split('.')[0]
      const res = await API('/api/scheduled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id: accountId, text, image_url: imageUrl, scheduled_at: isoDate })
      })
      if (res.success) {
        setStatus({ type: 'success', msg: 'Post scheduled!' })
        setText(''); setImageUrl(''); setScheduledAt('')
        loadAll()
      } else {
        setStatus({ type: 'error', msg: res.error })
      }
    } catch { setStatus({ type: 'error', msg: 'Network error' }) }
    finally { setLoading(false) }
  }

  const deletePost = async (id) => {
    await API(`/api/scheduled/${id}`, { method: 'DELETE' })
    loadAll()
  }

  const retryPost = async (p) => {
    const newTime = new Date(Date.now() + 60000).toISOString().replace('T', ' ').split('.')[0]
    await API('/api/scheduled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account_id: p.account_id, text: p.text, image_url: p.image_url, scheduled_at: newTime })
    })
    await API(`/api/scheduled/${p.id}`, { method: 'DELETE' }) // Remove the failed entry
    loadAll()
  }

  const handleBulkUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    
    setLoading(true)
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const postsToSchedule = results.data.map(row => ({
          account_id: accountId || accounts[0]?.id, // Use selected or first account
          text: row.text,
          image_url: row.image_url || '',
          scheduled_at: new Date(row.scheduled_at).toISOString().replace('T', ' ').split('.')[0]
        })).filter(p => p.text && p.scheduled_at)

        try {
          const res = await API('/api/scheduled/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ posts: postsToSchedule })
          })
          if (res.success) {
            alert(`Successfully scheduled ${res.count} posts!`)
            loadAll()
          }
        } catch { alert('Bulk upload failed') }
        finally { setLoading(false) }
      }
    })
  }

  const downloadTemplate = () => {
    const csv = "text,image_url,scheduled_at\nHello world,,2026-03-10 10:00:00\nAnother post,https://example.com/img.jpg,2026-03-10 11:00:00"
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = "threads_bulk_template.csv"
    a.click()
  }

  return (
    <div className="scheduler-tab">
      <div className="agg-header-row">
        <div className="section-title">Schedule a Thread</div>
        <button className="export-btn" onClick={downloadTemplate}>📄 Download CSV Template</button>
      </div>

      <div className="scheduler-form card" style={{ marginBottom: '1rem' }}>
        <div className="bulk-upload-section">
          <label className="bulk-label">🚀 Bulk Upload from CSV:</label>
          <input type="file" accept=".csv" onChange={handleBulkUpload} disabled={loading} />
        </div>
        <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.05)', margin: '1rem 0' }} />
        
        <select className="select-input" value={accountId} onChange={e => setAccountId(e.target.value)}>
          <option value="">Select Account</option>
          {accounts.map(acc => <option key={acc.id} value={acc.id}>@{acc.username}</option>)}
        </select>
        <textarea 
          className="textarea-compose" 
          placeholder="What's new?" 
          value={text} 
          onChange={e => setText(e.target.value)} 
        />
        <input 
          className="text-input" 
          placeholder="Image URL (optional)" 
          value={imageUrl} 
          onChange={e => setImageUrl(e.target.value)} 
        />
        <div className="schedule-time-row">
          <label>Post at:</label>
          <input 
            type="datetime-local" 
            className="text-input" 
            style={{ width: 'auto' }}
            value={scheduledAt} 
            onChange={e => setScheduledAt(e.target.value)} 
          />
        </div>
        <button className="publish-btn" onClick={handleSchedule} disabled={loading || !accountId || !text || !scheduledAt}>
          {loading ? 'Scheduling...' : 'Confirm Schedule'}
        </button>
        <StatusMsg status={status} />
      </div>

      <div className="section-title">Pending Queue ({posts.length})</div>
      <div className="queue-list" style={{ marginBottom: '2rem' }}>
        {posts.length === 0 ? (
          <p className="muted">No posts in queue.</p>
        ) : (
          posts.map(p => (
            <div key={p.id} className="queue-item">
              <div className="queue-meta">
                <img src={p.avatar_url} alt="v" className="queue-avatar" />
                <strong>@{p.username}</strong>
                <span className="queue-time">📅 {new Date(p.scheduled_at).toLocaleString()}</span>
              </div>
              <p className="queue-text">{p.text}</p>
              <button className="delete-queue-btn" onClick={() => deletePost(p.id)}>Cancel</button>
            </div>
          ))
        )}
      </div>

      {failedPosts.length > 0 && (
        <>
          <div className="section-title" style={{ color: '#ef4444' }}>Failed Posts ({failedPosts.length})</div>
          <div className="queue-list">
            {failedPosts.map(p => (
              <div key={p.id} className="queue-item failed-item">
                <div className="queue-meta">
                  <img src={p.avatar_url} alt="v" className="queue-avatar" />
                  <strong>@{p.username}</strong>
                  <span className="error-tag">Error: {p.error_message}</span>
                </div>
                <p className="queue-text">{p.text}</p>
                <div className="queue-actions">
                  <button className="retry-btn" onClick={() => retryPost(p)}>Retry Now</button>
                  <button className="delete-queue-btn" onClick={() => deletePost(p.id)}>Dismiss</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ============================
// Tab: Aggregate (Agency Report)
// ============================
function AggregateTab() {
  const [data, setData] = useState(null)
  const [topPosts, setTopPosts] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      API('/api/accounts/aggregate-insights'),
      API('/api/accounts/aggregate-posts')
    ]).then(([insights, posts]) => {
      setData(insights)
      setTopPosts(posts)
    }).catch(() => setData({ error: 'Failed' }))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <p className="muted">Generating multi-account report…</p>
  if (data?.error) return <p className="muted">Error: {data.error}</p>

  const getMetric = (acc, name) => {
    if (!acc.insights) return 0
    const m = acc.insights.find(i => i.name === name)
    return m?.total_value?.value ?? m?.values?.reduce((a, b) => a + (b.value || 0), 0) ?? 0
  }

  const exportCSV = () => {
    const headers = ['Username', 'Name', 'Views', 'Likes', 'Replies', 'Reposts', 'Followers']
    const rows = data.map(acc => [
      `@${acc.username}`,
      acc.name || '',
      getMetric(acc, 'views'),
      getMetric(acc, 'likes'),
      getMetric(acc, 'replies'),
      getMetric(acc, 'reposts'),
      getMetric(acc, 'followers_count')
    ])

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `threads_agency_report_${new Date().toISOString().split('T')[0]}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="aggregate-container">
      <div className="agg-header-row">
        <div className="section-title">Agency Comparison Report</div>
        <button className="export-btn" onClick={exportCSV}>📥 Export CSV</button>
      </div>

      <div className="charts-grid">
        <div className="chart-card">
          <h4>Views Comparison</h4>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                <XAxis dataKey="username" stroke="#888" fontSize={10} />
                <YAxis stroke="#888" fontSize={10} />
                <Tooltip 
                  contentStyle={{ background: '#1a1a1a', border: '1px solid #333' }}
                  itemStyle={{ color: '#a855f7' }}
                />
                <Bar dataKey={(acc) => getMetric(acc, 'views')} name="Views" fill="#a855f7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-card">
          <h4>Followers Comparison</h4>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                <XAxis dataKey="username" stroke="#888" fontSize={10} />
                <YAxis stroke="#888" fontSize={10} />
                <Tooltip 
                  contentStyle={{ background: '#1a1a1a', border: '1px solid #333' }}
                  itemStyle={{ color: '#22c55e' }}
                />
                <Bar dataKey={(acc) => getMetric(acc, 'followers_count')} name="Followers" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="agg-table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Views</th>
              <th>Likes</th>
              <th>Replies</th>
              <th>Reposts</th>
              <th>Followers</th>
            </tr>
          </thead>
          <tbody>
            {data.map(acc => (
              <tr key={acc.id}>
                <td>
                  <div className="acc-cell">
                    <img src={acc.avatar_url || 'https://via.placeholder.com/20'} alt="v" />
                    <span>@{acc.username}</span>
                  </div>
                </td>
                <td>{getMetric(acc, 'views').toLocaleString()}</td>
                <td>{getMetric(acc, 'likes').toLocaleString()}</td>
                <td>{getMetric(acc, 'replies').toLocaleString()}</td>
                <td>{getMetric(acc, 'reposts').toLocaleString()}</td>
                <td>{getMetric(acc, 'followers_count').toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section-title" style={{ marginTop: '2rem' }}>Agency Top Posts</div>
      <div className="top-posts-list">
        {!topPosts || topPosts.length === 0 ? (
          <p className="muted">No data yet.</p>
        ) : (
          topPosts.map((p, i) => (
            <div key={p.id} className="top-post-item">
              <div className="rank-badge">#{i+1}</div>
              <div className="tp-content">
                <div className="tp-header">
                  <img src={p.avatar_url || 'https://via.placeholder.com/20'} alt="v" />
                  <strong>@{p.username}</strong>
                </div>
                <p className="tp-text">{p.text}</p>
                <div className="tp-stats">
                  <span>👁 {p.metrics.views.toLocaleString()}</span>
                  <span>❤️ {p.metrics.likes.toLocaleString()}</span>
                  <span>💬 {p.metrics.replies.toLocaleString()}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ============================
// Component: Account Sidebar
// ============================
function AccountSidebar({ accounts, activeId, onSwitch, onAdd, onRemove }) {
  return (
    <div className="account-sidebar">
      <div className="sidebar-header">
        <h3>Accounts</h3>
        <button className="add-acc-btn" onClick={onAdd} title="Add account">+</button>
      </div>
      <div className="account-list">
        {accounts.map(acc => (
          <div 
            key={acc.id} 
            className={`account-item ${activeId === acc.id ? 'active' : ''}`}
            onClick={() => onSwitch(acc.id)}
          >
            <img src={acc.avatar_url || 'https://via.placeholder.com/40'} alt="avatar" />
            <div className="acc-info">
              <span className="acc-username">@{acc.username}</span>
              <span className="acc-name">{acc.name}</span>
            </div>
            <button 
              className="remove-acc-btn" 
              onClick={(e) => { e.stopPropagation(); onRemove(acc.id); }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ============================
// Tab: Profile
// ============================
function ProfileTab({ profile }) {
  const [limit, setLimit] = useState(null)
  const [limitLoading, setLimitLoading] = useState(true)

  useEffect(() => {
    setLimitLoading(true)
    API('/api/threads/publishing-limit')
      .then(d => setLimit(d))
      .catch(() => setLimit({ error: 'Could not load' }))
      .finally(() => setLimitLoading(false))
  }, [profile?.id])

  if (!profile) return <p className="muted">No account selected.</p>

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
        setStatus({ type: 'error', msg: data.error || 'Failed to publish' })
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
        setStatus({ type: 'error', msg: data.error || 'Failed to publish image' })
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
        setStatus({ type: 'error', msg: data.error || 'Failed to reply' })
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
        setReplyStatus({ type: 'error', msg: 'Failed to post reply' })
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
        <span>{new Date(post.timestamp).toLocaleString()}</span>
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

function MyThreadsTab({ profileId }) {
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

  useEffect(() => { if (profileId) load(limit) }, [profileId, limit, load])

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
function InsightsTab({ profileId }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profileId) return
    setLoading(true)
    API('/api/threads/insights')
      .then(d => setData(d))
      .catch(() => setData({ error: 'Failed to load insights' }))
      .finally(() => setLoading(false))
  }, [profileId])

  if (loading) return <p className="muted">Loading analytics…</p>
  if (data?.error) return <p className="muted">Error: {data.error} — <em>threads_manage_insights scope required.</em></p>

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
        User-level analytics (last 2 days)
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
  const [accounts, setAccounts] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(0)

  useEffect(() => { loadAccounts() }, [])

  const loadAccounts = async () => {
    try {
      const d = await API('/api/accounts')
      setAccounts(d.accounts || [])
      if (d.activeId) {
        setActiveId(d.activeId)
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

  const switchAccount = async (id) => {
    setLoading(true)
    await API('/api/accounts/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    })
    setActiveId(id)
    fetchProfile()
  }

  const removeAcc = async (id) => {
    if (!confirm('Disconnect this account?')) return
    await API(`/api/accounts/${id}`, { method: 'DELETE' })
    loadAccounts()
  }

  const addAccount = () => {
    window.location.href = '/api/auth/login'
  }

  if (loading && accounts.length === 0) {
    return (
      <div className="card center-card">
        <div className="spinner" />
        <p className="muted">Loading Agency Dashboard…</p>
      </div>
    )
  }

  return (
    <div className="agency-layout">
      <AccountSidebar 
        accounts={accounts} 
        activeId={activeId} 
        onSwitch={switchAccount}
        onAdd={addAccount}
        onRemove={removeAcc}
      />
      
      <div className="main-content">
        <header className="app-header">
          <div className="header-left">
            <span className="app-logo-sm">🧵</span>
            <span className="header-title">Threads Agency Manager</span>
          </div>
          {profile && (
            <div className="header-right">
              <span className="header-username">@{profile.username}</span>
            </div>
          )}
        </header>

        {accounts.length === 0 ? (
          <div className="card center-card" style={{ marginTop: '2rem' }}>
            <h2>Welcome to Agency Manager</h2>
            <p className="muted">Connect your first Threads account to get started.</p>
            <button onClick={addAccount} className="login-btn">Connect Threads Account</button>
          </div>
        ) : !activeId ? (
          <div className="card center-card" style={{ marginTop: '2rem' }}>
            <p className="muted">Please select an account from the sidebar.</p>
          </div>
        ) : (
          <>
            <div className="tab-bar">
              {TABS.map((t, i) => (
                <button
                  key={t}
                  className={`tab-btn ${activeTab === i ? 'tab-btn-active' : ''}`}
                  onClick={() => setActiveTab(i)}
                >
                  {['👤', '✏️', '📋', '📊', '📈', '📅'][i]} {t}
                </button>
              ))}
            </div>

            <div className="tab-content card">
              {loading && <div className="spinner-overlay"><div className="spinner" /></div>}
              {activeTab === 0 && <ProfileTab profile={profile} />}
              {activeTab === 1 && <ComposeTab />}
              {activeTab === 2 && <MyThreadsTab profileId={activeId} />}
              {activeTab === 3 && <InsightsTab profileId={activeId} />}
              {activeTab === 4 && <AggregateTab />}
              {activeTab === 5 && <SchedulerTab accounts={accounts} />}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default App
