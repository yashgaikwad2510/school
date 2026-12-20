import React, { useState, useEffect } from 'react'
import { useLanguage } from '../context/LanguageContext'
import { useAuth } from '../context/AuthContext'
import { Link, useNavigate } from 'react-router-dom'
import { Building } from 'lucide-react'

const Login = () => {
  const { t } = useLanguage()
  const { user, role, isActive, login, error: authError, loading } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [localError, setLocalError] = useState(null)
  const [attempting, setAttempting] = useState(false)

  // If already authenticated with authorized role, redirect to admin dashboard
  useEffect(() => {
    if (!loading && user?.id && isActive && (role === 'admin' || role === 'editor')) {
      if (import.meta.env.DEV) {
        console.log(`[Login] Active session found (role: "${role}", active: ${isActive}). Navigating to /admin`)
      }
      navigate('/admin', { replace: true })
    }
  }, [user, role, isActive, loading, navigate])

  const handleLogin = async (e) => {
    e.preventDefault()
    setAttempting(true)
    setLocalError(null)

    if (import.meta.env.DEV) {
      console.log('[Login] Submitting login form...')
    }

    const result = await login(email, password)

    if (result.success) {
      const userRole = result.role
      const userActive = result.isActive

      if (userActive && (userRole === 'admin' || userRole === 'editor')) {
        if (import.meta.env.DEV) {
          console.log(`[Login] Navigation approved: user is active with role "${userRole}". Navigating to /admin`)
        }
        navigate('/admin', { replace: true })
      } else if (!userActive) {
        if (import.meta.env.DEV) {
          console.warn('[Login] Navigation blocked: Account is inactive.')
        }
        setLocalError(t('admin.accountInactive') || 'Your account is inactive. Please contact an administrator.')
      } else {
        if (import.meta.env.DEV) {
          console.warn(`[Login] Navigation blocked: Role "${userRole}" is not authorized for /admin.`)
        }
        setLocalError(t('admin.unauthorizedRole') || 'Access denied: You do not have administrator or editor privileges.')
      }
    } else {
      if (import.meta.env.DEV) {
        console.error('[Login] Login attempt failed:', result.error)
      }
      setLocalError(result.error || t('admin.invalidCredentials') || 'Invalid email or password')
    }

    setAttempting(false)
  }

  const displayedError = localError || authError

  return (
    <div className="login-page">
      <div className="login-wrapper">
        <div className="login-card">
          <div className="login-header">
            <Building size={48} color="#0c1a9c" />
            <h2>{t('admin.loginTitle')}</h2>
          </div>

          {displayedError && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: '1.25rem' }}>
              {displayedError}
            </div>
          )}

          <form onSubmit={handleLogin} className="login-form" noValidate>
            <div className="form-group">
              <label htmlFor="email" className="form-label">
                {t('admin.emailLabel')}
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('admin.emailPlaceholder')}
                autoComplete="email"
                required
                disabled={attempting}
              />
            </div>

            <div className="form-group">
              <label htmlFor="password" className="form-label">
                {t('admin.passwordLabel')}
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('admin.passwordPlaceholder')}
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
              {attempting ? (
                <span>{t('admin.signingIn')}</span>
              ) : (
                <span>{t('admin.loginButton')}</span>
              )}
            </button>

            <div className="login-footer">
              <p>
                {t('admin.noAccount')}
                <Link to="/contact">{t('nav.contact')}</Link>
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default Login
