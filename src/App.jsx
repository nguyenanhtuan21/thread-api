import { useState, useEffect } from 'react'

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [threadText, setThreadText] = useState('')
  const [publishStatus, setPublishStatus] = useState(null)

  useEffect(() => {
    checkAuthStatus()
  }, [])

  const checkAuthStatus = async () => {
    try {
      const res = await fetch('/api/auth/status')
      const data = await res.json()
      if (data.authenticated) {
        setIsAuthenticated(true)
        fetchProfile()
      } else {
        setLoading(false)
      }
    } catch (err) {
      console.error("Failed to check auth status", err)
      setLoading(false)
    }
  }

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/threads/profile')
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setProfile(data)
    } catch (err) {
      console.error("Failed to fetch profile", err)
    } finally {
      setLoading(false)
    }
  }

  const handleLogin = () => {
    window.location.href = '/api/auth/login'
  }

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    setIsAuthenticated(false)
    setProfile(null)
  }

  const handlePublish = async () => {
    if (!threadText.trim()) return

    setPublishStatus({ type: 'loading', msg: 'Publishing thread...' })
    try {
      const res = await fetch('/api/threads/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: threadText })
      })
      const data = await res.json()

      if (data.success) {
        setPublishStatus({ type: 'success', msg: `Successfully published! ID: ${data.id}` })
        setThreadText('')
      } else {
        setPublishStatus({ type: 'error', msg: data.error || 'Failed to publish' })
      }
    } catch (err) {
      setPublishStatus({ type: 'error', msg: 'An error occurred while publishing.' })
    }
  }

  if (loading) {
    return <div className="card">Loading Threads Data...</div>
  }

  if (!isAuthenticated) {
    return (
      <div className="card">
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <h1 style={{ margin: '0 0 0.5rem 0' }}>Threads API Demo</h1>
          <p style={{ color: '#888', margin: 0 }}>Login to test the Threads API Webhooks & Publishing</p>
        </div>
        <button onClick={handleLogin} className="login-btn">
          <svg style={{ width: '24px', height: '24px' }} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path fillRule="evenodd" clipRule="evenodd" d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22ZM12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4C7.58172 4 4 7.58172 4 12C4 16.4183 7.58172 20 12 20Z" fill="black" />
            <path d="M10.2929 8.29289C10.6834 7.90237 11.3166 7.90237 11.7071 8.29289L15.7071 12.2929C16.0976 12.6834 16.0976 13.3166 15.7071 13.7071L11.7071 17.7071C11.3166 18.0976 10.6834 18.0976 10.2929 17.7071C9.90237 17.3166 9.90237 16.6834 10.2929 16.2929L13.5858 13L10.2929 9.70711C9.90237 9.31658 9.90237 8.68342 10.2929 8.29289Z" fill="black" />
          </svg>
          Login with Threads
        </button>
      </div>
    )
  }

  return (
    <div className="card">
      {profile && (
        <div className="profile-header">
          {profile.threads_profile_picture_url ? (
            <img src={profile.threads_profile_picture_url} alt="Avatar" className="avatar" />
          ) : (
            <div className="avatar" style={{ background: '#333' }} />
          )}
          <div>
            <h2 className="username">@{profile.username || 'User'}</h2>
            <p className="name">{profile.name}</p>
          </div>
        </div>
      )}

      <div style={{ marginTop: '2rem' }}>
        <h3>Create a Thread</h3>
        <textarea
          className="textarea-compose"
          placeholder="What's new?"
          value={threadText}
          onChange={(e) => setThreadText(e.target.value)}
        />
        <button
          className="publish-btn"
          onClick={handlePublish}
          disabled={!threadText.trim() || publishStatus?.type === 'loading'}
        >
          {publishStatus?.type === 'loading' ? 'Publishing...' : 'Publish to Threads'}
        </button>

        {publishStatus && publishStatus.type !== 'loading' && (
          <div className={`status-message status-${publishStatus.type}`}>
            {publishStatus.msg}
          </div>
        )}
      </div>

      <button onClick={handleLogout} className="logout-btn">
        Logout from Demo
      </button>
    </div>
  )
}

export default App
