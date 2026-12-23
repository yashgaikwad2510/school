import React, { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Home from './pages/Home'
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

  const { user, role, isActive, loading } = useAuth()

  // Active Admin, Editor, and Viewer accounts can access /admin (Viewer is read-only).
  // Legacy super_admin / staff enum values are mapped seamlessly for backward compatibility.
  const allowedRoles = ['admin', 'editor', 'viewer', 'super_admin', 'staff']
  const isAuthorizedDashboardUser =
    !loading && Boolean(user?.id) && isActive && allowedRoles.includes(role)

  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="teachers" element={<Teachers />} />
        <Route path="students" element={<Students />} />
        <Route path="facilities" element={<Facilities />} />
        <Route path="activities" element={<Activities />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="contact" element={<Contact />} />
        <Route path="history" element={<History />} />
      </Route>

      <Route path="login" element={<Login />} />

      <Route
        path="admin/*"
        element={
          loading
            ? <AuthLoading />
            : isAuthorizedDashboardUser
              ? <AdminDashboard />
              : <Navigate to="/login" replace />
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
