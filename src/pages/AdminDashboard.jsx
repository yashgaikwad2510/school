import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  LayoutDashboard,
  Building2,
  Bell,
  Calendar,
  Image as ImageIcon,
  FolderOpen,
  Video,
  Users,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Eye,
  RefreshCw,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase, isSupabaseConfigured } from '../lib/supabase.client'
import { useSchoolProfile } from '../lib/cms'
import { bundledPhotoCount, bundledVideos } from '../lib/bundledMedia'
import { Toast, normalizeRole, getRoleLabel } from '../components/admin/AdminUI'
import OverviewTab from '../components/admin/OverviewTab'
import SchoolInfoTab from '../components/admin/SchoolInfoTab'
import NoticesTab from '../components/admin/NoticesTab'
import EventsTab from '../components/admin/EventsTab'
import MediaLibraryTab from '../components/admin/MediaLibraryTab'
import AlbumsTab from '../components/admin/AlbumsTab'
import VideosTab from '../components/admin/VideosTab'
import UsersTab from '../components/admin/UsersTab'
import SettingsTab from '../components/admin/SettingsTab'
import '../styles/admin.css'

const TAB_META = {
  overview: {
    path: '/admin',
    title: 'Admin Dashboard',
    subtitle: 'Overview of your school website, content, and media library',
  },
  school: {
    path: '/admin/school',
    title: 'School Information',
    subtitle: 'Manage school identity, U-DISE number, history, and contact details',
  },
  notices: {
    path: '/admin/notices',
    title: 'Notice Board',
    subtitle: 'Create, publish, archive, and manage official school circulars',
  },
  events: {
    path: '/admin/events',
    title: 'Event Management',
    subtitle: 'Schedule upcoming school events and maintain the event archive',
  },
  media: {
    path: '/admin/media',
    title: 'Media Library',
    subtitle: 'Upload, organize, preview, and permanently delete school photos',
  },
  albums: {
    path: '/admin/albums',
    title: 'Photo Albums',
    subtitle: 'Create and manage gallery albums published to the public website',
  },
  videos: {
    path: '/admin/videos',
    title: 'Video Library',
    subtitle: 'Upload video files to Supabase Storage or manage YouTube videos',
  },
  users: {
    path: '/admin/users',
    title: 'User Management',
    subtitle: 'Manage Admin, Editor, and Viewer accounts and role permissions',
  },
  settings: {
    path: '/admin/settings',
    title: 'Settings',
    subtitle: 'Account preferences, storage configuration, and system status',
  },
}

const AdminDashboard = () => {
  const { user, profile, role, isActive, loading: authLoading, logout, fetchUserProfile } = useAuth()
  const { profile: schoolProfile } = useSchoolProfile()
  const navigate = useNavigate()
  const location = useLocation()

  const effectiveRole = normalizeRole(role)
  const isAdmin = effectiveRole === 'admin'
  const canEdit = effectiveRole === 'admin' || effectiveRole === 'editor'

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [autoAction, setAutoAction] = useState(null)

  const [loading, setLoading] = useState(true)
  const [notices, setNotices] = useState([])
  const [events, setEvents] = useState([])
  const [albums, setAlbums] = useState([])
  const [galleryImages, setGalleryImages] = useState([])
  const [mediaAssets, setMediaAssets] = useState([])
  const [users, setUsers] = useState([])
  const [activityLogs, setActivityLogs] = useState([])

  const notify = useCallback((type, message) => {
    setToast({ type, message })
  }, [])

  const currentTab = useMemo(() => {
    const p = location.pathname.toLowerCase()
    if (p.includes('/admin/school')) return 'school'
    if (p.includes('/admin/notices')) return 'notices'
    if (p.includes('/admin/events')) return 'events'
    if (p.includes('/admin/media')) return 'media'
    if (p.includes('/admin/albums') || p.includes('/admin/gallery')) return 'albums'
    if (p.includes('/admin/videos')) return 'videos'
    if (p.includes('/admin/users') || p.includes('/admin/roles')) return 'users'
    if (p.includes('/admin/settings')) return 'settings'
    return 'overview'
  }, [location.pathname])

  useEffect(() => {
    if (!authLoading) {
      if (!user || !isActive || !['admin', 'editor', 'viewer', 'super_admin', 'staff'].includes(role)) {
        navigate('/login', { replace: true })
      }
    }
  }, [authLoading, user, isActive, role, navigate])

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [noticesRes, eventsRes, albumsRes, galleryImgsRes, mediaRes, usersRes, auditRes] = await Promise.all([
        supabase.from('notices').select('*').order('publish_date', { ascending: false }),
        supabase.from('events').select('*').order('event_date', { ascending: false }),
        supabase.from('gallery_albums').select('*').order('created_at', { ascending: false }),
        supabase.from('gallery_images').select('*').order('display_order', { ascending: true }),
        supabase.from('media_assets').select('*').order('created_at', { ascending: false }),
        isAdmin
          ? supabase.from('profiles').select('*').order('created_at', { ascending: false })
          : supabase.from('profiles').select('*').eq('id', user?.id || ''),
        isAdmin
          ? supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(15)
          : Promise.resolve({ data: [] }),
      ])

      if (!noticesRes.error && Array.isArray(noticesRes.data)) setNotices(noticesRes.data)
      if (!eventsRes.error && Array.isArray(eventsRes.data)) setEvents(eventsRes.data)
      if (!albumsRes.error && Array.isArray(albumsRes.data)) setAlbums(albumsRes.data)
      if (!galleryImgsRes.error && Array.isArray(galleryImgsRes.data)) setGalleryImages(galleryImgsRes.data)
      if (!mediaRes.error && Array.isArray(mediaRes.data)) setMediaAssets(mediaRes.data)
      if (!usersRes.error && Array.isArray(usersRes.data)) setUsers(usersRes.data)
      if (!auditRes?.error && Array.isArray(auditRes?.data)) setActivityLogs(auditRes.data)
    } catch (err) {
      notify('error', err?.message || 'Error loading dashboard data from Supabase.')
    } finally {
      setLoading(false)
    }
  }, [isAdmin, user?.id, notify])

  useEffect(() => {
    if (user?.id) loadData()
  }, [user?.id, loadData])

  const stats = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10)
    const photos = mediaAssets.filter((m) => m.media_type === 'image')
    const rawVideos = mediaAssets.filter((m) => m.media_type === 'video' || m.media_type === 'youtube')
    const handledBundled = new Set()
    for (const v of rawVideos) {
      for (const tag of v.tags || []) {
        if (typeof tag === 'string' && (tag.startsWith('bundled:') || tag.startsWith('bundled_deleted:'))) {
          handledBundled.add(tag.slice(tag.indexOf(':') + 1))
        }
      }
    }
    const activeDbVideos = rawVideos.filter(
      (v) => !(Array.isArray(v.tags) && v.tags.some((t) => String(t).startsWith('bundled_deleted:')))
    )
    const remainingBundledCount = bundledVideos.filter((bv) => !handledBundled.has(bv.fileName)).length
    const storageBytes = mediaAssets.reduce((sum, m) => sum + (Number(m.file_size) || 0), 0)
    const publishedNotices = notices.filter((n) => n.status === 'published').length
    const upcomingEvents = events.filter((e) => {
      if (e.event_status === 'cancelled' || e.event_status === 'completed') return false
      return e.event_date >= todayIso
    }).length

    return {
      totalNotices: notices.length,
      publishedNotices,
      totalAlbums: albums.length,
      totalPhotos: photos.length + galleryImages.length + bundledPhotoCount,
      totalVideos: activeDbVideos.length + remainingBundledCount,
      upcomingEvents,
      totalUsers: users.length,
      storageBytes,
    }
  }, [notices, events, albums, galleryImages, mediaAssets, users])

  const goToTab = useCallback(
    (tabId) => {
      const meta = TAB_META[tabId] || TAB_META.overview
      navigate(meta.path)
      setMobileMenuOpen(false)
    },
    [navigate]
  )

  const handleQuickAction = useCallback(
    (action) => {
      if (!canEdit) return
      if (action === 'create_notice') {
        setAutoAction('create_notice')
        goToTab('notices')
      } else if (action === 'upload_photos') {
        setAutoAction('upload_photos')
        goToTab('media')
      } else if (action === 'upload_video') {
        setAutoAction('upload_video')
        goToTab('videos')
      } else if (action === 'create_album') {
        setAutoAction('create_album')
        goToTab('albums')
      } else if (action === 'add_event') {
        setAutoAction('add_event')
        goToTab('events')
      }
    },
    [canEdit, goToTab]
  )

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'Administrator'
  const initials = displayName.charAt(0).toUpperCase()
  const activeMeta = TAB_META[currentTab] || TAB_META.overview

  const navGroups = [
    {
      label: '',
      items: [
        { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'school', label: 'School Information', icon: Building2 },
      ],
    },
    {
      label: 'Content Management',
      items: [
        { id: 'notices', label: 'Notice Board', icon: Bell },
        { id: 'events', label: 'Event Management', icon: Calendar },
      ],
    },
    {
      label: 'Media Management',
      items: [
        { id: 'media', label: 'Media Library', icon: ImageIcon },
        { id: 'albums', label: 'Photo Albums', icon: FolderOpen },
        { id: 'videos', label: 'Video Library', icon: Video },
      ],
    },
    {
      label: 'Administration',
      items: [
        { id: 'users', label: 'User Management', icon: Users },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ]

  if (authLoading) {
    return (
      <div className="auth-loading" role="status" aria-live="polite">
        <span className="auth-spinner" aria-hidden="true" />
      </div>
    )
  }

  return (
    <div className="cms-shell">
      <div
        className={`cms-backdrop ${mobileMenuOpen ? 'visible' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <aside className={`cms-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="cms-sidebar-brand">
          <div className="cms-brand-left">
            <img
              src={schoolProfile?.resolvedLogoUrl || '/logo.png'}
              alt="School Logo"
              className="cms-brand-logo"
              onError={(e) => {
                e.currentTarget.src = '/logo.png'
              }}
            />
            <div className="cms-brand-text">
              <strong>School CMS</strong>
              <span>Admin Panel</span>
            </div>
          </div>
          <button
            type="button"
            className="cms-collapse-btn"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button
            type="button"
            className="cms-mobile-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="cms-nav" aria-label="Admin Navigation">
          {navGroups.map((group) => (
            <React.Fragment key={group.label || 'top'}>
              {group.label && <div className="cms-nav-group-label">{group.label}</div>}
              {group.items.map((item) => {
                const Icon = item.icon
                const active = currentTab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`cms-nav-item ${active ? 'active' : ''}`}
                    onClick={() => goToTab(item.id)}
                    title={sidebarCollapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon size={18} />
                    <span className="cms-nav-label">{item.label}</span>
                  </button>
                )
              })}
            </React.Fragment>
          ))}
        </nav>

        <div className="cms-sidebar-footer">
          <div className="cms-sidebar-user">
            <span className="cms-avatar" aria-hidden="true">{initials}</span>
            <div className="cms-sidebar-user-meta">
              <strong title={displayName}>{displayName}</strong>
              <span title={user?.email}>{getRoleLabel(effectiveRole)}</span>
            </div>
          </div>
          <button type="button" className="cms-logout-btn" onClick={handleLogout}>
            <LogOut size={16} />
            <span className="cms-logout-label">Logout</span>
          </button>
        </div>
      </aside>

      <div className="cms-main">
        <header className="cms-topbar">
          <div className="cms-topbar-left">
            <button
              type="button"
              className="cms-hamburger"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={19} />
            </button>
            <div className="cms-page-heading">
              <h1>{activeMeta.title}</h1>
              <p>{activeMeta.subtitle}</p>
            </div>
          </div>

          <div className="cms-topbar-right">
            {!canEdit && (
              <span className="cms-readonly-chip" title="Viewer accounts have read-only access">
                <Eye size={13} /> Read-Only
              </span>
            )}
            <button
              type="button"
              className="cms-btn cms-btn-secondary cms-btn-sm"
              onClick={loadData}
              disabled={loading}
              title="Refresh data from Supabase"
            >
              <RefreshCw size={14} />
              <span className="cms-btn-label">Refresh</span>
            </button>
            <Link
              to="/"
              target="_blank"
              rel="noopener noreferrer"
              className="cms-btn cms-btn-secondary cms-btn-sm"
            >
              <ExternalLink size={14} />
              <span className="cms-btn-label">View Website</span>
            </Link>
          </div>
        </header>

        <main className="cms-content">
          {currentTab === 'overview' && (
            <OverviewTab
              stats={stats}
              loading={loading}
              recentNotices={notices}
              activityLogs={activityLogs}
              canEdit={canEdit}
              onNavigate={goToTab}
              onQuickAction={handleQuickAction}
            />
          )}

          {currentTab === 'school' && (
            <SchoolInfoTab isAdmin={isAdmin} notify={notify} />
          )}

          {currentTab === 'notices' && (
            <NoticesTab
              notices={notices}
              canEdit={canEdit}
              isAdmin={isAdmin}
              onRefresh={loadData}
              notify={notify}
              autoOpenModal={autoAction === 'create_notice'}
              onClearAutoOpen={() => setAutoAction(null)}
            />
          )}

          {currentTab === 'events' && (
            <EventsTab
              events={events}
              canEdit={canEdit}
              isAdmin={isAdmin}
              onRefresh={loadData}
              notify={notify}
              autoOpenModal={autoAction === 'add_event'}
              onClearAutoOpen={() => setAutoAction(null)}
            />
          )}

          {currentTab === 'media' && (
            <MediaLibraryTab
              mediaAssets={mediaAssets}
              galleryImages={galleryImages}
              albums={albums}
              canEdit={canEdit}
              isAdmin={isAdmin}
              onRefresh={loadData}
              notify={notify}
              autoOpenModal={autoAction === 'upload_photos'}
              onClearAutoOpen={() => setAutoAction(null)}
            />
          )}

          {currentTab === 'albums' && (
            <AlbumsTab
              albums={albums}
              galleryImages={galleryImages}
              mediaAssets={mediaAssets}
              canEdit={canEdit}
              isAdmin={isAdmin}
              onRefresh={loadData}
              notify={notify}
              autoOpenModal={autoAction === 'create_album'}
              onClearAutoOpen={() => setAutoAction(null)}
            />
          )}

          {currentTab === 'videos' && (
            <VideosTab
              mediaAssets={mediaAssets}
              canEdit={canEdit}
              isAdmin={isAdmin}
              onRefresh={loadData}
              notify={notify}
              autoOpenModal={autoAction === 'upload_video'}
              onClearAutoOpen={() => setAutoAction(null)}
            />
          )}

          {currentTab === 'users' && (
            <UsersTab
              users={users}
              currentUserId={user?.id}
              isAdmin={isAdmin}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsTab
              user={user}
              profile={profile}
              roleLabel={getRoleLabel(effectiveRole)}
              onProfileUpdated={fetchUserProfile}
              notify={notify}
            />
          )}
        </main>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}

export default AdminDashboard
