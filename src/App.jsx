import React, { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Home from './pages/Home'
import About from './pages/About'
import Teachers from './pages/Teachers'
import Students from './pages/Students'
import Facilities from './pages/Facilities'
import Activities from './pages/Activities'
import Gallery from './pages/Gallery'
import Contact from './pages/Contact'
import History from './pages/History'
import Login from './pages/Login'
import AdminDashboard from './pages/AdminDashboard'
import { useLanguage } from './context/LanguageContext'

// Shown only for the protected /admin route while the session is being restored.
const AuthLoading = () => (
  <div className="auth-loading" role="status" aria-live="polite">
    <span className="auth-spinner" aria-hidden="true" />
  </div>
)

function App() {
  const { language } = useLanguage()

  useEffect(() => {
    document.body.className = `lang-${language}`
  }, [language])

  const { role, isActive, loading } = useAuth()

  // Active administrators, editors, and staff may enter the admin CMS
  const isAuthorizedAdmin =
    !loading &&
    (role === 'super_admin' || role === 'admin' || role === 'editor' || role === 'staff') &&
    isActive

  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="about-school" element={<About />} />
        <Route path="teachers" element={<Teachers />} />
        <Route path="students" element={<Students />} />
        <Route path="facilities" element={<Facilities />} />
        <Route path="activities" element={<Activities />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="contact" element={<Contact />} />
        <Route path="history" element={<History />} />
      </Route>

      <Route path="login" element={<Login />} />

      {/* Protected admin route.
          - while the session restores: loading indicator
          - active admin/editor: dashboard
          - everyone else: redirect to login */}
      <Route
        path="admin/*"
        element={
          loading
            ? <AuthLoading />
            : isAuthorizedAdmin
              ? <AdminDashboard />
              : <Navigate to="/login" replace />
        }
      />

      {/* Fallback for unknown URLs */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
