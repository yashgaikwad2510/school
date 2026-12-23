import React, { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { Link, useNavigate } from 'react-router-dom'
import { Building, ArrowLeft, AlertCircle } from 'lucide-react'

const ALLOWED_ROLES = ['admin', 'editor', 'viewer', 'super_admin', 'staff']

const Login = () => {
  const { user, role, isActive, login, error: authError, loading } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [localError, setLocalError] = useState(null)
  const [attempting, setAttempting] = useState(false)

  useEffect(() => {
    if (!loading && user?.id && isActive && ALLOWED_ROLES.includes(role)) {
      navigate('/admin', { replace: true })
    }
  }, [user, role, isActive, loading, navigate])

  const handleLogin = async (e) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setLocalError('Please enter both your email address and password.')
      return
    }
    setAttempting(true)
    setLocalError(null)

    const result = await login(email.trim(), password)

    if (result.success) {
      if (result.isActive && ALLOWED_ROLES.includes(result.role)) {
        navigate('/admin', { replace: true })
      } else if (!result.isActive) {
        setLocalError('Your account is inactive. Please contact a school administrator.')
      } else {
        setLocalError('Access denied: Your account does not have dashboard permissions.')
      }
    } else {
      setLocalError(result.error || 'Invalid email or password.')
    }

    setAttempting(false)
  }

  const displayedError = localError || authError

  return (
    <div className="login-page">
      <div className="login-wrapper">
        <div className="login-card">
          <div className="login-header">
            <Building size={44} color="#0c1a9c" />
            <h2>School CMS Login</h2>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: '#64748b' }}>
              Sign in with your administrator, editor, or viewer account
            </p>
          </div>

          {displayedError && (
            <div
              className="alert alert-error"
              role="alert"
              style={{
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{displayedError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="login-form" noValidate>
            <div className="form-group">
              <label htmlFor="email" className="form-label">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@school.edu"
                autoComplete="email"
                required
                disabled={attempting}
              />
            </div>

            <div className="form-group">
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                disabled={attempting}
              />
            </div>

            <button
              type="submit"
              disabled={attempting || loading}
              className="btn-login"
            >
              {attempting ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="login-footer">
              <p>
                <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <ArrowLeft size={14} /> Back to School Website
                </Link>
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default Login
