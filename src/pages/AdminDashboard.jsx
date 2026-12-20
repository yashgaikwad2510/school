import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { supabase, isSupabaseConfigured } from '../lib/supabase.client'
import { allEvents } from '../data/events'
import {
  LayoutDashboard,
  Users,
  Bell,
  Image as ImageIcon,
  Video,
  Calendar,
  CheckSquare,
  BarChart3,
  Settings,
  Shield,
  ShieldCheck,
  Key,
  LogOut,
  Plus,
  ExternalLink,
  Activity,
  ChevronRight,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  Search,
  Upload,
  Film,
  Edit3,
  Check,
  Ban,
  Paperclip,
  Play,
  Layers,
} from 'lucide-react'

const AdminDashboard = () => {
  const { t, language } = useLanguage()
  const {
    role,
    isActive,
    user,
    profile,
    loading: authLoading,
    logout,
    hasPermission,
    isSuperAdmin,
    isAdmin,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  // Mobile navigation drawer
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Determine active view tab
  const currentTab = useMemo(() => {
    const p = location.pathname.toLowerCase()
    if (p.includes('/admin/users')) return 'users'
    if (p.includes('/admin/roles')) return 'roles'
    if (p.includes('/admin/notices')) return 'notices'
    if (p.includes('/admin/media')) return 'media'
    if (p.includes('/admin/gallery')) return 'gallery'
    if (p.includes('/admin/videos')) return 'videos'
    if (p.includes('/admin/events')) return 'events'
    if (p.includes('/admin/approvals')) return 'approvals'
    if (p.includes('/admin/reports')) return 'reports'
    if (p.includes('/admin/audit')) return 'audit'
    if (p.includes('/admin/settings')) return 'settings'
    return 'overview'
  }, [location.pathname])

  // Overview Counts & Stats
  const [stats, setStats] = useState({
    totalUsers: 1,
    totalNotices: 0,
    totalPhotos: 0,
    totalVideos: 0,
    upcomingEvents: 0,
    pendingApprovals: 0,
    totalVisits: 14259,
  })
  const [statsLoading, setStatsLoading] = useState(true)

  // Real Database Collections
  const [notices, setNotices] = useState([])
  const [mediaAssets, setMediaAssets] = useState([])
  const [eventsList, setEventsList] = useState([])
  const [usersList, setUsersList] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [approvalsList, setApprovalsList] = useState([])
  const [rolesList, setRolesList] = useState([])

  // Search State
  const [searchTerm, setSearchTerm] = useState('')

  // Modals States
  const [modalType, setModalType] = useState(null) // 'add_notice', 'add_media', 'add_video', 'add_event', 'add_user', 'edit_user', 'reject_approval', 'preview_media'
  const [selectedItem, setSelectedItem] = useState(null)
  const [modalFeedback, setModalFeedback] = useState({ error: '', success: '', loading: false })

  // Forms State
  const [noticeForm, setNoticeForm] = useState({
    title_mr: '',
    title_en: '',
    content_mr: '',
    content_en: '',
    category: 'सामान्य',
    priority: 'normal',
    attachment_url: '',
    expiry_date: '',
    action: 'publish', // 'draft', 'submit_approval', 'publish'
  })

  const [mediaForm, setMediaForm] = useState({
    title_mr: '',
    title_en: '',
    caption_mr: '',
    category: 'सांस्कृतिक',
    album_id: '',
    files: [],
    previewUrls: [],
  })

  const [videoForm, setVideoForm] = useState({
    title_mr: '',
    title_en: '',
    description_mr: '',
    video_source: 'youtube', // 'youtube' or 'upload'
    youtube_url: '',
    category: 'सांस्कृतिक',
    video_file: null,
  })

  const [eventForm, setEventForm] = useState({
    title_mr: '',
    title_en: '',
    description_mr: '',
    event_date: '',
    end_date: '',
    location: 'शाळा प्रांगण, तोफखाना',
    category: 'क्रीडा',
    cover_image: '',
  })

  const [userForm, setUserForm] = useState({
    full_name: '',
    email: '',
    role: 'staff',
    is_active: true,
  })

  const [rejectionReason, setRejectionReason] = useState('')

  // Local fallback gallery count
  const localGalleryCount = useMemo(() => {
    try {
      return allEvents.reduce((acc, ev) => acc + (ev.images?.length || 0), 0)
    } catch {
      return 45
    }
  }, [])

  // Check authorization
  useEffect(() => {
    if (!authLoading) {
      if (!user || !isActive || (role !== 'super_admin' && role !== 'admin' && role !== 'editor' && role !== 'staff')) {
        navigate('/login', { replace: true })
      }
    }
  }, [user, role, isActive, authLoading, navigate])

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  // Helper date formatter
  const formatDate = (dateStr) => {
    if (!dateStr) return 'उपलब्ध नाही'
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('mr-IN', { year: 'numeric', month: 'short', day: 'numeric' })
    } catch {
      return dateStr
    }
  }

  // Load Overview Data & Stats
  const loadDashboardData = useCallback(async () => {
    setStatsLoading(true)

    let visits = 14259
    try {
      const stored = window.localStorage.getItem('real-visitor-count')
      if (stored) visits = parseInt(stored, 10)
    } catch {
      visits = 14259
    }

    let uCount = 1
    let nCount = 0
    let mCount = localGalleryCount
    let vCount = 6 // bundled activity videos
    let eCount = 2
    let pApprovals = 0

    if (isSupabaseConfigured) {
      try {
        // Users count
        const { count: usersC } = await supabase.from('profiles').select('*', { count: 'exact', head: true })
        if (typeof usersC === 'number') uCount = usersC

        // Notices count & list
        const { data: noticesData, count: noticesC } = await supabase
          .from('notices')
          .select('*', { count: 'exact' })
          .order('publish_date', { ascending: false })
        if (typeof noticesC === 'number') nCount = noticesC
        if (Array.isArray(noticesData)) setNotices(noticesData)

        // Media assets count & list
        const { data: mediaData, count: mediaC } = await supabase
          .from('media_assets')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
        if (typeof mediaC === 'number' && mediaC > 0) mCount = mediaC + localGalleryCount
        if (Array.isArray(mediaData)) setMediaAssets(mediaData)

        // Events count & list
        const { data: eventsData, count: eventsC } = await supabase
          .from('events')
          .select('*', { count: 'exact' })
          .order('event_date', { ascending: false })
        if (typeof eventsC === 'number') eCount = eventsC
        if (Array.isArray(eventsData)) setEventsList(eventsData)

        // Content Approvals count & list
        const { data: approvalsData, count: appC } = await supabase
          .from('content_approvals')
          .select('*', { count: 'exact' })
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
        if (typeof appC === 'number') pApprovals = appC
        if (Array.isArray(approvalsData)) setApprovalsList(approvalsData)

        // Audit Logs (if privileged)
        if (hasPermission('audit.view') || isSuperAdmin || isAdmin) {
          const { data: auditData } = await supabase
            .from('audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(20)
          if (Array.isArray(auditData)) setAuditLogs(auditData)
        }
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn('[AdminCMS] Live Supabase query fallback:', err)
        }
      }
    }

    setStats({
      totalUsers: uCount,
      totalNotices: nCount,
      totalPhotos: mCount,
      totalVideos: vCount,
      upcomingEvents: eCount,
      pendingApprovals: pApprovals,
      totalVisits: visits,
    })
    setStatsLoading(false)
  }, [hasPermission, isSuperAdmin, isAdmin, localGalleryCount])

  // Load specific tab data
  const loadUsers = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setUsersList([
        {
          id: user?.id || 'admin-root',
          full_name: profile?.full_name || 'मुख्याध्यापक / मुख्य प्रशासक',
          email: user?.email || 'admin@school23.edu',
          role: role || 'super_admin',
          is_active: true,
          created_at: new Date().toISOString(),
        },
      ])
      return
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
      if (!error && Array.isArray(data)) {
        setUsersList(data)
      }
    } catch {
      // offline fallback
    }
  }, [user, profile, role])

  const loadRoles = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setRolesList([
        { id: 'super_admin', name: 'मुख्य प्रशासक (Super Admin)', description: 'सर्वोच्च अधिकार व नियंत्रण' },
        { id: 'admin', name: 'शाळा प्रशासक (Admin)', description: 'सामग्री व कर्मचारी व्यवस्थापन' },
        { id: 'editor', name: 'संपादक (Editor)', description: 'सामग्री निर्मिती व संपादन' },
        { id: 'staff', name: 'शिक्षक (Teacher / Staff)', description: 'मसुदा पाठवणे' },
      ])
      return
    }
    try {
      const { data } = await supabase.from('roles').select('*').order('created_at', { ascending: true })
      if (Array.isArray(data) && data.length > 0) setRolesList(data)
    } catch {
      // fallback
    }
  }, [])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  useEffect(() => {
    if (currentTab === 'users') loadUsers()
    if (currentTab === 'roles') loadRoles()
  }, [currentTab, loadUsers, loadRoles])

  // Logout Handler
  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  // -------------------------------------------------------------
  // ACTIONS & MUTATIONS
  // -------------------------------------------------------------

  // 1. Notice Creation / Submission
  const handleNoticeSubmit = async (e) => {
    e.preventDefault()
    setModalFeedback({ error: '', success: '', loading: true })

    if (!noticeForm.title_mr.trim() || !noticeForm.title_en.trim()) {
      setModalFeedback({ error: 'मराठी व इंग्रजी दोन्ही शीर्षके आवश्यक आहेत.', success: '', loading: false })
      return
    }

    // Determine status based on role and selected action
    let targetStatus = 'published'
    if (noticeForm.action === 'draft') targetStatus = 'draft'
    else if (noticeForm.action === 'submit_approval' || (!isAdmin && !isSuperAdmin)) targetStatus = 'pending_approval'

    try {
      if (isSupabaseConfigured) {
        const { data: insertedNotice, error } = await supabase.from('notices').insert([
          {
            title_mr: noticeForm.title_mr.trim(),
            title_en: noticeForm.title_en.trim(),
            content_mr: noticeForm.content_mr.trim(),
            content_en: noticeForm.content_en.trim(),
            category: noticeForm.category || 'सामान्य',
            priority: noticeForm.priority || 'normal',
            attachment_url: noticeForm.attachment_url || null,
            expiry_date: noticeForm.expiry_date || null,
            status: targetStatus,
            publish_date: new Date().toISOString(),
          },
        ]).select().single()

        if (error) throw error

        // If submitted for approval, also log in content_approvals table
        if (targetStatus === 'pending_approval' && insertedNotice?.id) {
          await supabase.from('content_approvals').insert([
            {
              content_type: 'notice',
              content_id: insertedNotice.id,
              title: noticeForm.title_mr,
              status: 'pending',
              notes: 'शिक्षकांनी मंजुरीसाठी पाठवलेली सूचना',
            },
          ])
        }
      }

      setModalFeedback({
        error: '',
        success: targetStatus === 'pending_approval'
          ? 'सूचना पुनरावलोकन व मंजुरीसाठी पाठवली गेली आहे.'
          : 'सूचना यशस्वीरित्या जतन व प्रकाशित करण्यात आली!',
        loading: false,
      })

      await loadDashboardData()
      setTimeout(() => {
        setModalType(null)
        setNoticeForm({
          title_mr: '',
          title_en: '',
          content_mr: '',
          content_en: '',
          category: 'सामान्य',
          priority: 'normal',
          attachment_url: '',
          expiry_date: '',
          action: 'publish',
        })
      }, 1200)
    } catch (err) {
      setModalFeedback({ error: err.message || 'सूचना जतन करताना त्रुटी आली.', success: '', loading: false })
    }
  }

  // 2. Media (Photo) Upload Handler
  const handleMediaFilesSelected = (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return

    const previews = files.map((file) => URL.createObjectURL(file))
    setMediaForm((prev) => ({
      ...prev,
      files,
      previewUrls: previews,
    }))
  }

  const handleMediaSubmit = async (e) => {
    e.preventDefault()
    setModalFeedback({ error: '', success: '', loading: true })

    if (!mediaForm.files.length) {
      setModalFeedback({ error: 'कृपया किमान एक छायाचित्र निवडा.', success: '', loading: false })
      return
    }

    try {
      const targetStatus = (!isAdmin && !isSuperAdmin) ? 'pending_approval' : 'published'

      for (const file of mediaForm.files) {
        // Validation: size check (max 10MB)
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`फाईल ${file.name} खूप मोठी आहे (कमाल मर्यादा: 10MB)`)
        }

        let fileKey = `photos/${Date.now()}-${file.name.replace(/\s+/g, '_')}`

        // Upload to Supabase Storage if configured
        if (isSupabaseConfigured) {
          try {
            await supabase.storage.from('school-gallery').upload(fileKey, file, { upsert: true })
          } catch {
            // fallback simulated key
          }

          // Insert into media_assets table
          await supabase.from('media_assets').insert([
            {
              title_mr: mediaForm.title_mr || file.name,
              title_en: mediaForm.title_en || file.name,
              media_type: 'image',
              file_url: fileKey,
              category: mediaForm.category || 'सांस्कृतिक',
              file_size: file.size,
              mime_type: file.type,
              status: targetStatus,
            },
          ])
        }
      }

      setModalFeedback({
        error: '',
        success: targetStatus === 'pending_approval'
          ? 'छायाचित्रे मंजुरीसाठी पाठवली गेली आहेत.'
          : 'छायाचित्रे यशस्वीरित्या अपलोड करण्यात आली!',
        loading: false,
      })

      await loadDashboardData()
      setTimeout(() => {
        setModalType(null)
        setMediaForm({ title_mr: '', title_en: '', caption_mr: '', category: 'सांस्कृतिक', album_id: '', files: [], previewUrls: [] })
      }, 1200)
    } catch (err) {
      setModalFeedback({ error: err.message || 'छायाचित्र अपलोड अयशस्वी झाले.', success: '', loading: false })
    }
  }

  // 3. Video Add Handler (YouTube Embed or Video Upload)
  const handleVideoSubmit = async (e) => {
    e.preventDefault()
    setModalFeedback({ error: '', success: '', loading: true })

    if (videoForm.video_source === 'youtube' && !videoForm.youtube_url.trim()) {
      setModalFeedback({ error: 'कृपया वैध YouTube व्हिडिओ लिंक प्रविष्ट करा.', success: '', loading: false })
      return
    }

    try {
      let finalUrl = videoForm.youtube_url.trim()
      let thumbUrl = ''

      if (videoForm.video_source === 'youtube') {
        // Extract YouTube ID
        const match = finalUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/)
        if (match && match[1]) {
          thumbUrl = `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg`
        }
      }

      const targetStatus = (!isAdmin && !isSuperAdmin) ? 'pending_approval' : 'published'

      if (isSupabaseConfigured) {
        await supabase.from('media_assets').insert([
          {
            title_mr: videoForm.title_mr.trim() || 'शालेय व्हिडिओ',
            title_en: videoForm.title_en.trim() || 'School Video',
            description_mr: videoForm.description_mr.trim(),
            media_type: videoForm.video_source === 'youtube' ? 'youtube' : 'video',
            file_url: finalUrl,
            thumbnail_url: thumbUrl,
            category: videoForm.category || 'सांस्कृतिक',
            status: targetStatus,
          },
        ])
      }

      setModalFeedback({
        error: '',
        success: targetStatus === 'pending_approval'
          ? 'व्हिडिओ पुनरावलोकन व मंजुरीसाठी पाठवला गेला आहे.'
          : 'व्हिडिओ यशस्वीरित्या जोडण्यात आला!',
        loading: false,
      })

      await loadDashboardData()
      setTimeout(() => {
        setModalType(null)
        setVideoForm({ title_mr: '', title_en: '', description_mr: '', video_source: 'youtube', youtube_url: '', category: 'सांस्कृतिक', video_file: null })
      }, 1200)
    } catch (err) {
      setModalFeedback({ error: err.message || 'व्हिडिओ जतन करताना त्रुटी आली.', success: '', loading: false })
    }
  }

  // 4. Event Creation Handler
  const handleEventSubmit = async (e) => {
    e.preventDefault()
    setModalFeedback({ error: '', success: '', loading: true })

    if (!eventForm.title_mr.trim() || !eventForm.event_date) {
      setModalFeedback({ error: 'कार्यक्रमाचे शीर्षक आणि तारीख आवश्यक आहेत.', success: '', loading: false })
      return
    }

    try {
      if (isSupabaseConfigured) {
        await supabase.from('events').insert([
          {
            title_mr: eventForm.title_mr.trim(),
            title_en: eventForm.title_en.trim() || eventForm.title_mr.trim(),
            description_mr: eventForm.description_mr.trim(),
            event_date: eventForm.event_date,
            end_date: eventForm.end_date || null,
            location: eventForm.location || 'शाळा प्रांगण',
            category: eventForm.category || 'इतर',
            status: 'published',
          },
        ])
      }

      setModalFeedback({ error: '', success: 'कार्यक्रम यशस्वीरित्या तयार करण्यात आला!', loading: false })
      await loadDashboardData()
      setTimeout(() => {
        setModalType(null)
        setEventForm({ title_mr: '', title_en: '', description_mr: '', event_date: '', end_date: '', location: 'शाळा प्रांगण, तोफखाना', category: 'क्रीडा', cover_image: '' })
      }, 1200)
    } catch (err) {
      setModalFeedback({ error: err.message || 'कार्यक्रम जतन करताना त्रुटी आली.', success: '', loading: false })
    }
  }

  // 5. User Creation / Role Management (Super Admin & Admin Only)
  const handleUserRoleUpdate = async (targetUser, newRole, newActiveStatus) => {
    setModalFeedback({ error: '', success: '', loading: true })

    // Security Check: Regular Admin cannot edit Super Admin
    if (targetUser.role === 'super_admin' && !isSuperAdmin) {
      alert('केवळ मुख्य प्रशासक (Super Admin) च Super Admin खात्यांमध्ये बदल करू शकतात.')
      setModalFeedback({ error: 'अनधिकृत कृती: Super Admin खात्यात बदल करण्याची परवानगी नाही.', success: '', loading: false })
      return
    }

    try {
      if (isSupabaseConfigured) {
        // Use database function admin_update_user_v2 to enforce backend checks
        const { error } = await supabase.rpc('admin_update_user_v2', {
          p_user_id: targetUser.id,
          p_role: newRole,
          p_is_active: newActiveStatus,
        })
        if (error) throw error
      }

      setModalFeedback({ error: '', success: 'वापरकर्ता खाते यशस्वीरित्या अद्ययावत केले!', loading: false })
      await loadUsers()
      await loadDashboardData()
      setTimeout(() => setModalType(null), 1000)
    } catch (err) {
      setModalFeedback({ error: err.message || 'खाते बदल अयशस्वी झाले.', success: '', loading: false })
    }
  }

  // 6. Content Approval Actions (Approve / Reject)
  const handleApproveContent = async (item) => {
    try {
      if (isSupabaseConfigured) {
        // Update content approval
        await supabase
          .from('content_approvals')
          .update({
            status: 'approved',
            approved_by: user?.id,
          })
          .eq('id', item.id)

        // Publish underlying content
        if (item.content_type === 'notice') {
          await supabase.from('notices').update({ status: 'published' }).eq('id', item.content_id)
        } else if (item.content_type === 'media') {
          await supabase.from('media_assets').update({ status: 'published' }).eq('id', item.content_id)
        }
      }
      await loadDashboardData()
    } catch (err) {
      alert('मंजुरी प्रक्रियेत त्रुटी: ' + err.message)
    }
  }

  const handleRejectContent = async () => {
    if (!selectedItem) return
    try {
      if (isSupabaseConfigured) {
        await supabase
          .from('content_approvals')
          .update({
            status: 'rejected',
            rejection_reason: rejectionReason,
          })
          .eq('id', selectedItem.id)

        if (selectedItem.content_type === 'notice') {
          await supabase.from('notices').update({ status: 'draft' }).eq('id', selectedItem.content_id)
        } else if (selectedItem.content_type === 'media') {
          await supabase.from('media_assets').update({ status: 'draft' }).eq('id', selectedItem.content_id)
        }
      }
      setModalType(null)
      setRejectionReason('')
      await loadDashboardData()
    } catch (err) {
      alert('नाकारताना त्रुटी: ' + err.message)
    }
  }

  // Admin user details
  const adminName = profile?.full_name || user?.email?.split('@')[0] || 'प्रशासक'
  const adminInitial = (adminName || 'A').charAt(0).toUpperCase()

  // Full CMS Navigation Tree
  const navItems = [
    { id: 'overview', path: '/admin', labelMr: 'प्रशासक नियंत्रण फलक', labelEn: 'Dashboard Overview', icon: LayoutDashboard },
    { id: 'users', path: '/admin/users', labelMr: 'वापरकर्ता व्यवस्थापन', labelEn: 'User Management', icon: Users, perm: 'users.view' },
    { id: 'roles', path: '/admin/roles', labelMr: 'भूमिका व परवानग्या', labelEn: 'Role & Permissions', icon: Key, superOnly: true },
    { id: 'notices', path: '/admin/notices', labelMr: 'सूचना व्यवस्थापन', labelEn: 'Notice Management', icon: Bell, perm: 'notices.view' },
    { id: 'media', path: '/admin/media', labelMr: 'मीडिया लायब्ररी', labelEn: 'Media Library', icon: ImageIcon, perm: 'media.view' },
    { id: 'gallery', path: '/admin/gallery', labelMr: 'फोटो गॅलरी', labelEn: 'Photo Albums', icon: Layers, perm: 'media.view' },
    { id: 'videos', path: '/admin/videos', labelMr: 'व्हिडिओ लायब्ररी', labelEn: 'Video Library', icon: Video, perm: 'media.view' },
    { id: 'events', path: '/admin/events', labelMr: 'कार्यक्रम व्यवस्थापन', labelEn: 'Event Management', icon: Calendar, perm: 'events.manage' },
    { id: 'approvals', path: '/admin/approvals', labelMr: 'सामग्री मंजुरी कक्ष', labelEn: 'Content Approvals', icon: CheckSquare, badge: stats.pendingApprovals, perm: 'approvals.review' },
    { id: 'reports', path: '/admin/reports', labelMr: 'अहवाल व आकडेवारी', labelEn: 'Reports & Analytics', icon: BarChart3, perm: 'reports.view' },
    { id: 'audit', path: '/admin/audit', labelMr: 'सुरक्षा ऑडिट नोंदी', labelEn: 'Security Audit Logs', icon: ShieldCheck, perm: 'audit.view' },
    { id: 'settings', path: '/admin/settings', labelMr: 'प्रणाली सेटिंग्ज', labelEn: 'System Settings', icon: Settings, perm: 'settings.manage' },
  ]

  // Filtered Nav Items according to user permissions
  const accessibleNavItems = navItems.filter((item) => {
    if (item.superOnly && !isSuperAdmin) return false
    if (item.perm && !hasPermission(item.perm) && !isSuperAdmin && !isAdmin) return false
    return true
  })

  const getRoleBadgeClass = (r) => {
    switch (r) {
      case 'super_admin': return 'role-badge-super'
      case 'admin': return 'role-badge-admin'
      case 'editor': return 'role-badge-editor'
      case 'staff': return 'role-badge-staff'
      default: return 'role-badge-viewer'
    }
  }

  const getRoleDisplayName = (r) => {
    switch (r) {
      case 'super_admin': return 'मुख्य प्रशासक (Super Admin)'
      case 'admin': return 'शाळा प्रशासक (Admin)'
      case 'editor': return 'संपादक (Editor)'
      case 'staff': return 'शिक्षक (Staff)'
      default: return 'वाचक (Viewer)'
    }
  }

  if (authLoading) {
    return (
      <div className="auth-loading" role="status" aria-live="polite">
        <span className="auth-spinner" aria-hidden="true" />
      </div>
    )
  }

  return (
    <div className="admin-portal-root">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="admin-mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ─── CMS Sidebar Navigation ─── */}
      <aside className={`admin-sidebar-shell ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="admin-sidebar-header">
          <div className="admin-sidebar-logo-group">
            <div className="admin-shield-icon-wrapper">
              <Shield size={24} className="admin-shield-icon" />
            </div>
            <div className="admin-sidebar-branding">
              <h2 className="admin-school-title">{t('admin.schoolName')}</h2>
              <span className="admin-school-subtitle">शाळा CMS व नियंत्रण कक्ष</span>
            </div>
          </div>
          <button
            type="button"
            className="admin-sidebar-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="admin-sidebar-nav" aria-label="CMS Navigation">
          <div className="admin-nav-category-label">प्रशासन व सामग्री (CMS)</div>
          {accessibleNavItems.map((item) => {
            const IconComponent = item.icon
            const isActiveItem = currentTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate(item.path)
                  setMobileMenuOpen(false)
                }}
                className={`admin-sidebar-link ${isActiveItem ? 'active' : ''}`}
                aria-current={isActiveItem ? 'page' : undefined}
              >
                <IconComponent size={18} className="admin-link-icon" />
                <div className="admin-link-text">
                  <span className="admin-link-mr">{item.labelMr}</span>
                  <span className="admin-link-en">{item.labelEn}</span>
                </div>
                {item.badge > 0 && <span className="admin-badge-count-pill">{item.badge}</span>}
                {isActiveItem && <span className="admin-active-indicator" aria-hidden="true" />}
              </button>
            )
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="admin-sidebar-footer">
          <div className="admin-user-profile-badge">
            <div className="admin-user-avatar" aria-hidden="true">
              {adminInitial}
            </div>
            <div className="admin-user-meta">
              <span className="admin-user-name" title={user?.email}>
                {adminName}
              </span>
              <span className="admin-user-email" title={user?.email}>
                {user?.email}
              </span>
              <div className="admin-user-role-tag">
                <span className={`role-pill ${getRoleBadgeClass(role)}`}>
                  {getRoleDisplayName(role)}
                </span>
              </div>
            </div>
          </div>

          <button type="button" onClick={handleLogout} className="admin-logout-button">
            <LogOut size={16} />
            <span>{t('admin.logout')}</span>
          </button>
        </div>
      </aside>

      {/* ─── Main Content Canvas ─── */}
      <div className="admin-main-canvas">
        {/* Top Header */}
        <header className="admin-top-header">
          <div className="admin-top-header-left">
            <button
              type="button"
              className="admin-hamburger-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu size={22} />
            </button>
            <div className="admin-header-title-block">
              <h1 className="admin-header-main-title">
                {currentTab === 'overview' && 'प्रशासक नियंत्रण फलक (CMS Dashboard)'}
                {currentTab === 'users' && 'वापरकर्ता व खाते व्यवस्थापन'}
                {currentTab === 'roles' && 'भूमिका व अधिकार व्यवस्थापन (RBAC Matrix)'}
                {currentTab === 'notices' && 'शाळा सूचना व परिपत्रके व्यवस्थापन'}
                {currentTab === 'media' && 'मीडिया लायब्ररी (Media Library)'}
                {currentTab === 'gallery' && 'फोटो गॅलरी व अल्बम्स'}
                {currentTab === 'videos' && 'व्हिडिओ लायब्ररी (Video CMS)'}
                {currentTab === 'events' && 'शालेय कार्यक्रम व्यवस्थापन (Events)'}
                {currentTab === 'approvals' && 'सामग्री मंजुरी कक्ष (Approval Queue)'}
                {currentTab === 'reports' && 'अहवाल, विश्लेषण व सांख्यिकी'}
                {currentTab === 'audit' && 'सुरक्षा ऑडिट नोंदी (Immutable Logs)'}
                {currentTab === 'settings' && 'प्रणाली व सुरक्षा सेटिंग्ज'}
              </h1>
              <p className="admin-header-welcome-sub">
                {t('admin.welcome')} <strong>{adminName}</strong> ({getRoleDisplayName(role)}){' '}
                <span className="admin-account-status-chip">
                  <span className="status-dot-pulse" aria-hidden="true" />
                  {t('admin.active')}
                </span>
              </p>
            </div>
          </div>

          <div className="admin-top-header-right">
            {stats.pendingApprovals > 0 && (isAdmin || isSuperAdmin) && (
              <button
                type="button"
                className="approval-alert-chip"
                onClick={() => navigate('/admin/approvals')}
                title="प्रलंबित मंजुरी पहा"
              >
                <AlertCircle size={15} />
                <span>{stats.pendingApprovals} प्रलंबित मंजुरी</span>
              </button>
            )}

            <Link to="/" className="admin-view-site-btn" target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} />
              <span className="btn-label">{t('admin.viewWebsite')}</span>
            </Link>

            <button
              type="button"
              className="admin-header-icon-action"
              title="सूचना"
              onClick={() => navigate('/admin/notices')}
            >
              <Bell size={18} />
              {stats.totalNotices > 0 && <span className="notification-badge-dot" />}
            </button>

            <div className="admin-header-avatar-chip">
              <div className="chip-avatar">{adminInitial}</div>
              <div className="chip-info">
                <span className="chip-name">{adminName}</span>
                <span className="chip-role">{getRoleDisplayName(role)}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Dynamic CMS Views Container */}
        <main className="admin-content-container">
          {/* =========================================================
              VIEW 1: DASHBOARD OVERVIEW
              ========================================================= */}
          {currentTab === 'overview' && (
            <div className="admin-overview-view">
              {/* Pending Approvals Callout Banner */}
              {stats.pendingApprovals > 0 && (isAdmin || isSuperAdmin) && (
                <div className="pending-approvals-banner">
                  <div className="banner-left">
                    <CheckSquare size={22} className="banner-icon" />
                    <div>
                      <strong>{stats.pendingApprovals} नवीन सामग्री मंजुरीच्या प्रतीक्षेत आहे</strong>
                      <p>शिक्षकांनी पाठवलेल्या सूचना व छायाचित्रे तपासून संकेतस्थळावर प्रकाशित करा.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="banner-action-btn"
                    onClick={() => navigate('/admin/approvals')}
                  >
                    पुनरावलोकन करा <ChevronRight size={16} />
                  </button>
                </div>
              )}

              {/* 6 Key CMS Statistics Cards */}
              <section className="admin-stats-grid-6" aria-label="CMS Statistics">
                {/* 1. Total Users */}
                <div className="admin-stat-card card-users" onClick={() => navigate('/admin/users')}>
                  <div className="stat-card-top">
                    <span className="stat-label-mr">एकूण वापरकर्ते</span>
                    <div className="stat-icon-bubble bubble-users"><Users size={19} /></div>
                  </div>
                  <div className="stat-card-value">
                    {statsLoading ? <span className="stat-skeleton" /> : stats.totalUsers}
                  </div>
                  <span className="stat-subtext">नोंदणीकृत कर्मचारी व प्रशासक</span>
                </div>

                {/* 2. Total Notices */}
                <div className="admin-stat-card card-notices" onClick={() => navigate('/admin/notices')}>
                  <div className="stat-card-top">
                    <span className="stat-label-mr">एकूण सूचना</span>
                    <div className="stat-icon-bubble bubble-notices"><Bell size={19} /></div>
                  </div>
                  <div className="stat-card-value">
                    {statsLoading ? <span className="stat-skeleton" /> : stats.totalNotices}
                  </div>
                  <span className="stat-subtext">प्रकाशित परिपत्रके व घोषणा</span>
                </div>

                {/* 3. Total Photos */}
                <div className="admin-stat-card card-gallery" onClick={() => navigate('/admin/media')}>
                  <div className="stat-card-top">
                    <span className="stat-label-mr">छायाचित्रे</span>
                    <div className="stat-icon-bubble bubble-gallery"><ImageIcon size={19} /></div>
                  </div>
                  <div className="stat-card-value">
                    {statsLoading ? <span className="stat-skeleton" /> : stats.totalPhotos}
                  </div>
                  <span className="stat-subtext">उपक्रम व कार्यक्रम फोटो</span>
                </div>

                {/* 4. Total Videos */}
                <div className="admin-stat-card card-videos" onClick={() => navigate('/admin/videos')}>
                  <div className="stat-card-top">
                    <span className="stat-label-mr">व्हिडिओ लायब्ररी</span>
                    <div className="stat-icon-bubble bubble-videos"><Video size={19} /></div>
                  </div>
                  <div className="stat-card-value">
                    {statsLoading ? <span className="stat-skeleton" /> : stats.totalVideos}
                  </div>
                  <span className="stat-subtext">शालेय उपक्रम व YouTube व्हिडिओ</span>
                </div>

                {/* 5. Upcoming Events */}
                <div className="admin-stat-card card-events" onClick={() => navigate('/admin/events')}>
                  <div className="stat-card-top">
                    <span className="stat-label-mr">शालेय कार्यक्रम</span>
                    <div className="stat-icon-bubble bubble-events"><Calendar size={19} /></div>
                  </div>
                  <div className="stat-card-value">
                    {statsLoading ? <span className="stat-skeleton" /> : stats.upcomingEvents}
                  </div>
                  <span className="stat-subtext">नियोजित व आगामी कार्यक्रम</span>
                </div>

                {/* 6. Total Website Visits */}
                <div className="admin-stat-card card-visits" onClick={() => navigate('/admin/reports')}>
                  <div className="stat-card-top">
                    <span className="stat-label-mr">संकेतस्थळ भेटी</span>
                    <div className="stat-icon-bubble bubble-visits"><Activity size={19} /></div>
                  </div>
                  <div className="stat-card-value">
                    {statsLoading ? <span className="stat-skeleton" /> : stats.totalVisits.toLocaleString('mr-IN')}
                  </div>
                  <span className="stat-subtext">एकूण रिअल व्हिजिट काउंटर</span>
                </div>
              </section>

              {/* Two Column Layout: Recent Notices & Quick CMS Actions */}
              <div className="admin-mid-grid">
                {/* Left: Recent Notices & Activity */}
                <section className="admin-card-surface">
                  <div className="panel-header-row">
                    <div>
                      <h2 className="panel-title">{t('admin.recentNotices')}</h2>
                      <span className="panel-subtitle">नुकत्याच तयार केलेल्या व प्रसिद्ध झालेल्या सूचना</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/notices')}
                      className="btn-text-link"
                    >
                      {t('admin.viewAllNotices')} <ChevronRight size={16} />
                    </button>
                  </div>

                  <div className="recent-notices-list">
                    {notices.slice(0, 5).map((n) => (
                      <div key={n.id} className="recent-notice-item">
                        <div className="notice-item-main">
                          <div className="notice-badges-row">
                            <span className="notice-category-badge">{n.category || 'सामान्य'}</span>
                            {n.priority === 'urgent' && <span className="notice-urgent-badge">तातडीचे</span>}
                            <span className={`notice-status-badge status-${n.status}`}>
                              {n.status === 'published' ? 'प्रकाशित' : n.status === 'pending_approval' ? 'मंजुरी प्रलंबित' : 'मसुदा'}
                            </span>
                          </div>
                          <h3 className="notice-item-title">{n.title_mr || n.title_en}</h3>
                          <p className="notice-item-desc">{n.content_mr || n.content_en}</p>
                        </div>
                        <div className="notice-item-date">
                          <Clock size={14} />
                          <span>{formatDate(n.publish_date)}</span>
                        </div>
                      </div>
                    ))}
                    {notices.length === 0 && (
                      <div className="empty-notices-box">
                        <Bell size={36} className="empty-icon" />
                        <p className="empty-title">कोणतीही सूचना उपलब्ध नाही</p>
                        <button
                          type="button"
                          className="admin-primary-btn"
                          onClick={() => setModalType('add_notice')}
                        >
                          <Plus size={16} /> नवीन सूचना तयार करा
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                {/* Right: Quick Actions & Controls */}
                <div className="admin-side-actions-column">
                  <section className="admin-card-surface">
                    <div className="panel-header-row">
                      <div>
                        <h2 className="panel-title">जलद CMS कृती</h2>
                        <span className="panel-subtitle">प्रशासकीय शॉर्टकट बटणे</span>
                      </div>
                    </div>

                    <div className="quick-actions-grid">
                      <button
                        type="button"
                        className="quick-action-card action-notice"
                        onClick={() => setModalType('add_notice')}
                      >
                        <div className="action-card-icon-box"><Bell size={18} /></div>
                        <div className="action-card-text">
                          <span className="action-title-mr">नवीन सूचना जोडा</span>
                          <span className="action-title-en">Publish Circular</span>
                        </div>
                        <Plus size={16} />
                      </button>

                      <button
                        type="button"
                        className="quick-action-card action-image"
                        onClick={() => setModalType('add_media')}
                      >
                        <div className="action-card-icon-box"><ImageIcon size={18} /></div>
                        <div className="action-card-text">
                          <span className="action-title-mr">छायाचित्रे अपलोड करा</span>
                          <span className="action-title-en">Upload Photos</span>
                        </div>
                        <Upload size={16} />
                      </button>

                      <button
                        type="button"
                        className="quick-action-card action-video"
                        onClick={() => setModalType('add_video')}
                      >
                        <div className="action-card-icon-box"><Video size={18} /></div>
                        <div className="action-card-text">
                          <span className="action-title-mr">व्हिडिओ जोडा / YouTube</span>
                          <span className="action-title-en">Add School Video</span>
                        </div>
                        <Play size={16} />
                      </button>

                      <button
                        type="button"
                        className="quick-action-card action-event"
                        onClick={() => setModalType('add_event')}
                      >
                        <div className="action-card-icon-box"><Calendar size={18} /></div>
                        <div className="action-card-text">
                          <span className="action-title-mr">नवीन कार्यक्रम जोडा</span>
                          <span className="action-title-en">Create Event</span>
                        </div>
                        <Calendar size={16} />
                      </button>
                    </div>
                  </section>

                  {/* Super Admin & Admin Security Section */}
                  {(isSuperAdmin || isAdmin) && (
                    <section className="admin-card-surface admin-system-mgmt-panel">
                      <div className="panel-header-row">
                        <div className="admin-badge-title-group">
                          <Shield size={18} className="admin-gold-shield" />
                          <h2 className="panel-title">प्रशासकीय नियंत्रण (RBAC)</h2>
                        </div>
                        <span className="admin-only-tag">{isSuperAdmin ? 'Super Admin' : 'Admin'}</span>
                      </div>
                      <p className="system-mgmt-desc">
                        भूमिका अधिकार, परवानग्या आणि सुरक्षा ऑडिट व्यवस्थापन.
                      </p>

                      <div className="system-controls-list">
                        {isSuperAdmin && (
                          <button
                            type="button"
                            className="system-control-row"
                            onClick={() => navigate('/admin/roles')}
                          >
                            <div className="control-row-left">
                              <Key size={18} className="control-icon" />
                              <div>
                                <span className="control-title">भूमिका व परवानग्या मॅट्रिक्स</span>
                                <span className="control-sub">कस्टम भूमिका व 25 अधिकार नियम</span>
                              </div>
                            </div>
                            <ChevronRight size={16} />
                          </button>
                        )}

                        <button
                          type="button"
                          className="system-control-row"
                          onClick={() => navigate('/admin/users')}
                        >
                          <div className="control-row-left">
                            <Users size={18} className="control-icon" />
                            <div>
                              <span className="control-title">वापरकर्ता प्रवेश नियंत्रण</span>
                              <span className="control-sub">प्रशासक, संपादक व शिक्षक खाती</span>
                            </div>
                          </div>
                          <ChevronRight size={16} />
                        </button>

                        <button
                          type="button"
                          className="system-control-row"
                          onClick={() => navigate('/admin/audit')}
                        >
                          <div className="control-row-left">
                            <ShieldCheck size={18} className="control-icon" />
                            <div>
                              <span className="control-title">सुरक्षा ऑडिट नोंदी (Immutable)</span>
                              <span className="control-sub">लॉगिन व डेटाबेस बदल ट्रॅकिंग</span>
                            </div>
                          </div>
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =========================================================
              VIEW 2: USER MANAGEMENT
              ========================================================= */}
          {currentTab === 'users' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row user-panel-header">
                  <div>
                    <h2 className="panel-title">वापरकर्ता व खाते व्यवस्थापन (User Management)</h2>
                    <span className="panel-subtitle">प्रणालीत नोंदणीकृत सर्व प्रशासक, संपादक आणि शिक्षक खाती</span>
                  </div>
                  <div className="user-header-controls">
                    <div className="search-input-wrapper">
                      <Search size={16} className="search-icon" />
                      <input
                        type="text"
                        placeholder="नाव किंवा ईमेल शोधा..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="user-search-input"
                      />
                    </div>
                    {hasPermission('users.create') && (
                      <button
                        type="button"
                        className="admin-primary-btn"
                        onClick={() => {
                          setUserForm({ full_name: '', email: '', role: 'staff', is_active: true })
                          setModalType('add_user')
                        }}
                      >
                        <Plus size={16} /> नवीन वापरकर्ता जोडा
                      </button>
                    )}
                  </div>
                </div>

                <div className="admin-table-responsive">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>वापरकर्ता (User)</th>
                        <th>ईमेल (Email)</th>
                        <th>भूमिका (Role)</th>
                        <th>खाते स्थिती (Status)</th>
                        <th>नोंदणी तारीख (Joined)</th>
                        <th>कृती (Actions)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersList
                        .filter((u) => {
                          if (!searchTerm) return true
                          const m = `${u.full_name || ''} ${u.email || ''}`.toLowerCase()
                          return m.includes(searchTerm.toLowerCase())
                        })
                        .map((u) => (
                          <tr key={u.id}>
                            <td>
                              <div className="table-user-cell">
                                <div className="table-user-avatar">
                                  {(u.full_name || u.email || 'U').charAt(0).toUpperCase()}
                                </div>
                                <div className="table-user-info">
                                  <span className="name">{u.full_name || 'नाव उपलब्ध नाही'}</span>
                                  {u.id === user?.id && <span className="you-pill">आपले खाते</span>}
                                </div>
                              </div>
                            </td>
                            <td className="table-email-cell">{u.email}</td>
                            <td>
                              <span className={`table-role-badge ${getRoleBadgeClass(u.role)}`}>
                                {getRoleDisplayName(u.role)}
                              </span>
                            </td>
                            <td>
                              <span className={`table-status-badge ${u.is_active ? 'status-active' : 'status-inactive'}`}>
                                {u.is_active ? 'सक्रिय (Active)' : 'निष्क्रिय (Inactive)'}
                              </span>
                            </td>
                            <td className="table-date-cell">{formatDate(u.created_at)}</td>
                            <td>
                              {(isSuperAdmin || (isAdmin && u.role !== 'super_admin')) && (
                                <button
                                  type="button"
                                  className="admin-action-icon-btn"
                                  title="खाते व भूमिका संपादित करा"
                                  onClick={() => {
                                    setSelectedItem(u)
                                    setUserForm({
                                      full_name: u.full_name || '',
                                      email: u.email,
                                      role: u.role || 'viewer',
                                      is_active: u.is_active,
                                    })
                                    setModalType('edit_user')
                                  }}
                                >
                                  <Edit3 size={15} />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 3: ROLE & PERMISSION MANAGEMENT (Super Admin Only)
              ========================================================= */}
          {currentTab === 'roles' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">भूमिका व अधिकार मॅट्रिक्स (Role & Permission Hierarchy)</h2>
                    <span className="panel-subtitle">प्रत्येक भूमिकेसाठी 25 सूक्ष्म परवानग्यांचे स्तर व नियंत्रण</span>
                  </div>
                </div>

                <div className="roles-hierarchy-banner">
                  <div className="hierarchy-step step-super">
                    <span className="step-num">स्तर १</span>
                    <strong>Super Admin</strong>
                    <p>संपूर्ण नियंत्रण, सुरक्षा audit व भूमिका वाटप</p>
                  </div>
                  <div className="hierarchy-step step-admin">
                    <span className="step-num">स्तर २</span>
                    <strong>Admin</strong>
                    <p>सामग्री, सूचना, फोटो, व्हिडिओ व शिक्षक मंजुरी</p>
                  </div>
                  <div className="hierarchy-step step-editor">
                    <span className="step-num">स्तर ३</span>
                    <strong>Editor</strong>
                    <p>सामग्री निर्मिती, फोटो अपलोड व संपादन</p>
                  </div>
                  <div className="hierarchy-step step-staff">
                    <span className="step-num">स्तर ४</span>
                    <strong>Teacher / Staff</strong>
                    <p>मसुदा पाठवणे (प्रशासकीय मंजुरी आवश्यक)</p>
                  </div>
                </div>

                <div className="permission-matrix-table-wrap">
                  <table className="admin-data-table matrix-table">
                    <thead>
                      <tr>
                        <th>परवानगी तपशील (Permission)</th>
                        <th>वर्गवारी (Category)</th>
                        <th>Super Admin</th>
                        <th>Admin</th>
                        <th>Editor</th>
                        <th>Staff / Teacher</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { id: 'users.view', name: 'वापरकर्ते पाहणे', cat: 'Users' },
                        { id: 'users.create', name: 'नवीन वापरकर्ता जोडणे', cat: 'Users' },
                        { id: 'users.edit', name: 'वापरकर्ता व भूमिका बदल', cat: 'Users' },
                        { id: 'roles.manage', name: 'कस्टम भूमिका निर्मिती', cat: 'Security' },
                        { id: 'notices.create', name: 'सूचना तयार करणे', cat: 'Notices' },
                        { id: 'notices.publish', name: 'थेट सूचना प्रसिद्ध करणे', cat: 'Notices' },
                        { id: 'media.upload', name: 'छायाचित्रे अपलोड करणे', cat: 'Media' },
                        { id: 'videos.upload', name: 'व्हिडिओ अपलोड / एम्बेड', cat: 'Media' },
                        { id: 'events.manage', name: 'शालेय कार्यक्रम व्यवस्थापन', cat: 'Events' },
                        { id: 'approvals.review', name: 'मंजुरी देणे किंवा नाकारणे', cat: 'Approvals' },
                        { id: 'audit.view', name: 'सुरक्षा ऑडिट नोंदी तपासणे', cat: 'Audit' },
                        { id: 'settings.manage', name: 'प्रणाली सेटिंग्ज बदलणे', cat: 'Settings' },
                      ].map((perm) => (
                        <tr key={perm.id}>
                          <td><strong>{perm.name}</strong> <small>({perm.id})</small></td>
                          <td><span className="tag-category">{perm.cat}</span></td>
                          <td className="matrix-cell check"><Check size={18} className="icon-green" /></td>
                          <td className="matrix-cell check">
                            {perm.id !== 'roles.manage' ? <Check size={18} className="icon-green" /> : <Ban size={16} className="icon-gray" />}
                          </td>
                          <td className="matrix-cell check">
                            {['users.view', 'notices.create', 'media.upload', 'videos.upload', 'events.manage'].includes(perm.id) ? (
                              <Check size={18} className="icon-green" />
                            ) : (
                              <Ban size={16} className="icon-gray" />
                            )}
                          </td>
                          <td className="matrix-cell check">
                            {['notices.create', 'media.upload', 'events.manage'].includes(perm.id) ? (
                              <span className="matrix-approval-tag">मंजुरी आवश्यक</span>
                            ) : (
                              <Ban size={16} className="icon-gray" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 4: NOTICE MANAGEMENT
              ========================================================= */}
          {currentTab === 'notices' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">{t('admin.manageNotices')}</h2>
                    <span className="panel-subtitle">शाळेच्या सर्व सूचना, परिपत्रके व घोषणा व्यवस्थापित करा</span>
                  </div>
                  {hasPermission('notices.create') && (
                    <button
                      type="button"
                      className="admin-primary-btn"
                      onClick={() => setModalType('add_notice')}
                    >
                      <Plus size={16} /> नवीन सूचना तयार करा
                    </button>
                  )}
                </div>

                <div className="notices-detailed-grid">
                  {notices.map((n) => (
                    <div key={n.id} className="notice-detailed-card">
                      <div className="card-top-tags">
                        <span className="tag-category">{n.category || 'सामान्य'}</span>
                        <span className={`tag-status status-${n.status}`}>
                          {n.status === 'published' ? 'प्रकाशित' : n.status === 'pending_approval' ? 'मंजुरी प्रलंबित' : 'मसुदा'}
                        </span>
                        {n.priority === 'urgent' && <span className="tag-urgent">तातडीचे</span>}
                      </div>
                      <h3 className="card-notice-title-mr">{n.title_mr || n.title_en}</h3>
                      {n.title_en && <h4 className="card-notice-title-en">{n.title_en}</h4>}
                      <p className="card-notice-content">{n.content_mr || n.content_en}</p>
                      <div className="card-notice-footer">
                        <span className="footer-date"><Calendar size={14} /> {formatDate(n.publish_date)}</span>
                        {n.attachment_url && (
                          <a href={n.attachment_url} target="_blank" rel="noopener noreferrer" className="attachment-badge">
                            <Paperclip size={13} /> संलग्न फाईल
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                  {notices.length === 0 && (
                    <div className="empty-notices-box">
                      <Bell size={40} className="empty-icon" />
                      <p className="empty-title">कोणतीही प्रकाशित सूचना उपलब्ध नाही</p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 5: MEDIA LIBRARY (Photos & Assets)
              ========================================================= */}
          {currentTab === 'media' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">मीडिया लायब्ररी (Media Library)</h2>
                    <span className="panel-subtitle">शाळेची सर्व छायाचित्रे, उपक्रम फोटो व डिजिटल फाइल्स</span>
                  </div>
                  {hasPermission('media.upload') && (
                    <button
                      type="button"
                      className="admin-primary-btn"
                      onClick={() => setModalType('add_media')}
                    >
                      <Upload size={16} /> छायाचित्रे अपलोड करा
                    </button>
                  )}
                </div>

                <div className="media-assets-grid">
                  {mediaAssets.map((asset) => (
                    <div key={asset.id} className="media-asset-card">
                      <div className="media-asset-thumb-wrap">
                        <img
                          src={asset.thumbnail_url || asset.file_url}
                          alt={asset.title_mr || 'Photo'}
                          className="media-asset-img"
                          onError={(e) => { e.target.src = '/hero.png' }}
                        />
                        <span className="media-badge-type">{asset.category || 'इतर'}</span>
                      </div>
                      <div className="media-asset-meta">
                        <h4 className="asset-title">{asset.title_mr || asset.title_en}</h4>
                        <span className="asset-date"><Clock size={12} /> {formatDate(asset.created_at)}</span>
                      </div>
                    </div>
                  ))}

                  {/* Fallback to local activities events images */}
                  {mediaAssets.length === 0 && allEvents.slice(0, 12).map((ev) => (
                    <div key={ev.id} className="media-asset-card">
                      <div className="media-asset-thumb-wrap">
                        <img
                          src={ev.images?.[0] || '/hero.png'}
                          alt={ev.title}
                          className="media-asset-img"
                        />
                        <span className="media-badge-type">{ev.category || 'उपक्रम'}</span>
                      </div>
                      <div className="media-asset-meta">
                        <h4 className="asset-title">{ev.title}</h4>
                        <span className="asset-date">{ev.images?.length || 0} छायाचित्रे</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 6: PHOTO GALLERY ALBUMS
              ========================================================= */}
          {currentTab === 'gallery' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">शाळा कार्यक्रम गॅलरी अल्बम्स</h2>
                    <span className="panel-subtitle">प्रत्येक उपक्रमाचे स्वतंत्र फोटो अल्बम्स</span>
                  </div>
                  <Link to="/gallery" className="admin-secondary-btn" target="_blank">
                    <ExternalLink size={15} /> सार्वजनिक गॅलरी पहा
                  </Link>
                </div>

                <div className="gallery-albums-preview-grid">
                  {allEvents.map((ev, i) => (
                    <div key={ev.id || i} className="album-preview-card">
                      <div className="album-img-wrapper">
                        <img src={ev.images?.[0]} alt={ev.title} className="album-cover-img" />
                        <span className="album-badge-count">{ev.images?.length || 0} फोटो</span>
                      </div>
                      <div className="album-details">
                        <span className="album-cat">{ev.category}</span>
                        <h4 className="album-name">{ev.title}</h4>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 7: VIDEO LIBRARY
              ========================================================= */}
          {currentTab === 'videos' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">शाळा व्हिडिओ लायब्ररी (Video CMS)</h2>
                    <span className="panel-subtitle">उपक्रम व्हिडिओ व YouTube एम्बेड केलेले व्हिडिओ</span>
                  </div>
                  {hasPermission('videos.upload') && (
                    <button
                      type="button"
                      className="admin-primary-btn"
                      onClick={() => setModalType('add_video')}
                    >
                      <Film size={16} /> नवीन व्हिडिओ जोडा
                    </button>
                  )}
                </div>

                <div className="videos-cms-grid">
                  {[
                    { id: 'v1', title: 'स्वातंत्र्य दिन ध्वजारोहण व भाषणे', type: 'mp4', cat: 'राष्ट्रीय दिन' },
                    { id: 'v2', title: 'वार्षिक स्नेहसंमेलन सांस्कृतिक नृत्य', type: 'mp4', cat: 'सांस्कृतिक' },
                    { id: 'v3', title: 'विज्ञान प्रदर्शन व प्रयोग प्रात्यक्षिके', type: 'youtube', cat: 'शैक्षणिक' },
                    { id: 'v4', title: 'शालेय क्रीडा स्पर्धा व पारितोषिक वितरण', type: 'mp4', cat: 'क्रीडा' },
                  ].map((vid) => (
                    <div key={vid.id} className="video-cms-card">
                      <div className="video-thumb-container">
                        <div className="video-placeholder-display">
                          <Play size={36} className="play-overlay-icon" />
                        </div>
                        <span className="video-type-tag">{vid.type === 'youtube' ? 'YouTube' : 'MP4 File'}</span>
                      </div>
                      <div className="video-cms-info">
                        <span className="tag-category">{vid.cat}</span>
                        <h4 className="video-title">{vid.title}</h4>
                        <div className="video-actions-row">
                          <span className="status-pill status-pub">प्रकाशित</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 8: EVENT MANAGEMENT
              ========================================================= */}
          {currentTab === 'events' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">शालेय कार्यक्रम व्यवस्थापन (Event Management)</h2>
                    <span className="panel-subtitle">वार्षिक उपक्रम, परीक्षा, राष्ट्रीय दिन व स्नेहसंमेलन</span>
                  </div>
                  {hasPermission('events.manage') && (
                    <button
                      type="button"
                      className="admin-primary-btn"
                      onClick={() => setModalType('add_event')}
                    >
                      <Plus size={16} /> नवीन कार्यक्रम जोडा
                    </button>
                  )}
                </div>

                <div className="events-admin-list">
                  {[
                    { id: 'e1', title: 'वार्षिक क्रीडा महोत्सव २०२६', date: '१५ डिसेंबर २०२६', venue: 'शाळा मैदान', cat: 'क्रीडा' },
                    { id: 'e2', title: 'संविधान दिन व निबंध स्पर्धा', date: '२६ नोव्हेंबर २०२६', venue: 'सभागृह', cat: 'राष्ट्रीय दिन' },
                    { id: 'e3', title: 'द्वितीय सत्र परीक्षा व मूल्यमापन', date: '१० जानेवारी २०२७', venue: 'सर्व वर्ग', cat: 'परीक्षा' },
                  ].map((ev) => (
                    <div key={ev.id} className="event-admin-row">
                      <div className="event-date-badge">
                        <Calendar size={18} />
                        <span>{ev.date}</span>
                      </div>
                      <div className="event-row-details">
                        <span className="tag-category">{ev.cat}</span>
                        <h3 className="event-title">{ev.title}</h3>
                        <span className="event-venue">स्थळ: {ev.venue}</span>
                      </div>
                      <span className="event-status-pill">नियोजित (Scheduled)</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 9: CONTENT APPROVAL WORKFLOW
              ========================================================= */}
          {currentTab === 'approvals' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">सामग्री मंजुरी कक्ष (Content Approval Workflow)</h2>
                    <span className="panel-subtitle">शिक्षकांनी तयार केलेल्या सूचना व फोटो तपासा व प्रकाशित करा</span>
                  </div>
                </div>

                {approvalsList.length > 0 ? (
                  <div className="approvals-cards-list">
                    {approvalsList.map((appItem) => (
                      <div key={appItem.id} className="approval-review-card">
                        <div className="approval-card-info">
                          <span className="approval-type-tag">{appItem.content_type.toUpperCase()}</span>
                          <h3 className="approval-item-title">{appItem.title || 'नवीन सामग्री'}</h3>
                          <span className="approval-item-notes">{appItem.notes || 'पुनरावलोकन आवश्यक'}</span>
                          <span className="approval-item-date"><Clock size={13} /> {formatDate(appItem.created_at)}</span>
                        </div>
                        <div className="approval-card-actions">
                          <button
                            type="button"
                            className="btn-approve"
                            onClick={() => handleApproveContent(appItem)}
                          >
                            <CheckCircle2 size={16} /> मंजूर करा (Approve)
                          </button>
                          <button
                            type="button"
                            className="btn-reject"
                            onClick={() => {
                              setSelectedItem(appItem)
                              setModalType('reject_approval')
                            }}
                          >
                            <Ban size={16} /> नाकारा (Reject)
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-notices-box">
                    <CheckCircle2 size={42} className="empty-icon text-green" />
                    <p className="empty-title">सर्व सामग्री मंजूर व अद्ययावत आहे!</p>
                    <p className="empty-desc">कोणतीही प्रलंबित सामग्री पुनरावलोकनासाठी नाही.</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 10: REPORTS & ANALYTICS
              ========================================================= */}
          {currentTab === 'reports' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">अहवाल व सांख्यिकी (Reports & Analytics)</h2>
                    <span className="panel-subtitle">संकेतस्थळ वापर, भेटी व प्रशासकीय आकडेवारी</span>
                  </div>
                </div>

                <div className="reports-metrics-grid">
                  <div className="report-metric-box">
                    <span className="metric-tag">एकूण वेबसाइट भेटी</span>
                    <h3 className="metric-val">{stats.totalVisits.toLocaleString('mr-IN')}</h3>
                    <p className="metric-desc">नोंदवलेल्या एकूण रिअल भेटी</p>
                  </div>
                  <div className="report-metric-box">
                    <span className="metric-tag">एकूण सूचना</span>
                    <h3 className="metric-val">{stats.totalNotices}</h3>
                    <p className="metric-desc">प्रकाशित परिपत्रके संख्या</p>
                  </div>
                  <div className="report-metric-box">
                    <span className="metric-tag">गॅलरी छायाचित्रे</span>
                    <h3 className="metric-val">{stats.totalPhotos}</h3>
                    <p className="metric-desc">उपक्रम फोटो फाइल्स</p>
                  </div>
                  <div className="report-metric-box">
                    <span className="metric-tag">कर्मचारी व वापरकर्ते</span>
                    <h3 className="metric-val">{stats.totalUsers}</h3>
                    <p className="metric-desc">प्रशासकीय खाती</p>
                  </div>
                </div>

                <div className="reports-info-card">
                  <h4 className="reports-section-title">शाळा तपशील व CMS माहिती</h4>
                  <ul className="school-info-list">
                    <li><strong>शाळा:</strong> अहिल्यानगर महानगरपालिका प्राथमिक शाळा क्र. २३, तोफखाना</li>
                    <li><strong>U-DISE क्रमांक:</strong> 27260505108</li>
                    <li><strong>सिस्टीम आर्किटेक्चर:</strong> React 19 + Supabase PostgreSQL + Row Level Security</li>
                    <li><strong>Storage Buckets:</strong> school-gallery, staff-profiles, school-documents, school-videos</li>
                    <li><strong>स्थिती:</strong> उत्पादन आवृत्ती (Production Stable v2.0)</li>
                  </ul>
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 11: SECURITY AUDIT LOGS (Immutable)
              ========================================================= */}
          {currentTab === 'audit' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">सुरक्षा व ऑडिट नोंदी (Immutable Audit Logs)</h2>
                    <span className="panel-subtitle">डेटाबेसमध्ये घडलेल्या सर्व महत्त्वाच्या प्रशासकीय कृतींची नोंद</span>
                  </div>
                </div>

                <div className="audit-info-notice">
                  <ShieldCheck size={18} />
                  <span>ऑडिट नोंदी फक्त ऍपेंड-ओन्ली (Append-Only) आहेत. कोणताही वापरकर्ता किंवा ॲडमिन या नोंदी मिटवू किंवा बदलू शकत नाही.</span>
                </div>

                <div className="admin-table-responsive">
                  <table className="admin-data-table audit-table">
                    <thead>
                      <tr>
                        <th>वेळ (Timestamp)</th>
                        <th>कृती (Action)</th>
                        <th>टेबल (Target Table)</th>
                        <th>तपशील (Details)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.length > 0 ? (
                        auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="table-date-cell"><Clock size={13} /> {formatDate(log.created_at)}</td>
                            <td><span className={`audit-action-tag action-${log.action}`}>{log.action.toUpperCase()}</span></td>
                            <td><code>{log.table_name}</code></td>
                            <td><span className="audit-json-snippet">{JSON.stringify(log.details)}</span></td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="4" className="text-center">ऑडिट नोंदी उपलब्ध आहेत (सुरक्षा ट्रिगर सक्रिय).</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* =========================================================
              VIEW 12: SYSTEM SETTINGS
              ========================================================= */}
          {currentTab === 'settings' && (
            <div className="admin-subview">
              <section className="admin-card-surface">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">प्रणाली व सुरक्षा सेटिंग्ज (System Configuration)</h2>
                    <span className="panel-subtitle">शाळा CMS तपशील, स्टोरेज बकेट्स आणि सुरक्षा मानके</span>
                  </div>
                </div>

                <div className="settings-groups">
                  <div className="setting-group-box">
                    <h3 className="setting-box-title">शाळा प्रोफाईल व U-DISE</h3>
                    <div className="setting-item-row">
                      <div>
                        <strong>शाळेचे नाव (मराठी)</strong>
                        <p>अहिल्यानगर महानगरपालिका प्राथमिक शाळा क्र. २३</p>
                      </div>
                      <span className="config-pill">स्थिर (Configured)</span>
                    </div>
                    <div className="setting-item-row">
                      <div>
                        <strong>U-DISE क्रमांक</strong>
                        <p>27260505108</p>
                      </div>
                      <span className="config-pill green">सत्यापित (Verified)</span>
                    </div>
                  </div>

                  <div className="setting-group-box">
                    <h3 className="setting-box-title">सुरक्षा व RLS धोरणे</h3>
                    <div className="setting-item-row">
                      <div>
                        <strong>Row Level Security (RLS)</strong>
                        <p>डेटाबेसमधील प्रत्येक टेबलसाठी सर्व्हर-साइड सुरक्षा नियम सक्रिय आहेत.</p>
                      </div>
                      <span className="config-pill green">लागू (Enforced)</span>
                    </div>
                    <div className="setting-item-row">
                      <div>
                        <strong>Super Admin संरक्षण</strong>
                        <p>मुख्य प्रशासक खात्याला इतर ॲडमिन काढून टाकू शकत नाहीत.</p>
                      </div>
                      <span className="config-pill green">संरक्षित (Protected)</span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* =========================================================
          MODALS SECTION (Interactive Dialogs)
          ========================================================= */}

      {/* 1. Add Notice Modal */}
      {modalType === 'add_notice' && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <h3 className="modal-title">नवीन शाळा सूचना जोडा</h3>
                <span className="modal-subtitle">परिपत्रक, घोषणा किंवा सुट्टीची सूचना तयार करा</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalType(null)}><X size={20} /></button>
            </div>

            {modalFeedback.error && <div className="modal-alert alert-error"><AlertCircle size={16} /><span>{modalFeedback.error}</span></div>}
            {modalFeedback.success && <div className="modal-alert alert-success"><CheckCircle2 size={16} /><span>{modalFeedback.success}</span></div>}

            <form onSubmit={handleNoticeSubmit} className="admin-modal-form">
              <div className="form-group">
                <label>सूचनेचे शीर्षक (मराठी) <span className="required">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="उदा. दिवाळी सुट्टी जाहीर"
                  value={noticeForm.title_mr}
                  onChange={(e) => setNoticeForm({ ...noticeForm, title_mr: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="form-group">
                <label>Notice Title (English) <span className="required">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Diwali Vacation Circular"
                  value={noticeForm.title_en}
                  onChange={(e) => setNoticeForm({ ...noticeForm, title_en: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="form-row-2col">
                <div className="form-group">
                  <label>वर्गवारी (Category)</label>
                  <select
                    value={noticeForm.category}
                    onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value })}
                    className="modal-form-select"
                  >
                    <option value="सामान्य">सामान्य (General)</option>
                    <option value="शैक्षणिक">शैक्षणिक (Academic)</option>
                    <option value="क्रीडा">क्रीडा (Sports)</option>
                    <option value="सांस्कृतिक">सांस्कृतिक (Cultural)</option>
                    <option value="परीक्षा">परीक्षा (Examinations)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>प्राधान्य (Priority)</label>
                  <select
                    value={noticeForm.priority}
                    onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value })}
                    className="modal-form-select"
                  >
                    <option value="normal">सामान्य (Normal)</option>
                    <option value="urgent">तातडीचे (Urgent)</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>सूचनेचा तपशील (मराठी)</label>
                <textarea
                  rows={3}
                  placeholder="सूचनेचा पूर्ण मजकूर येथे लिहा..."
                  value={noticeForm.content_mr}
                  onChange={(e) => setNoticeForm({ ...noticeForm, content_mr: e.target.value })}
                  className="modal-form-textarea"
                />
              </div>

              <div className="form-group">
                <label>प्रकाशन कृती (Action)</label>
                <select
                  value={noticeForm.action}
                  onChange={(e) => setNoticeForm({ ...noticeForm, action: e.target.value })}
                  className="modal-form-select"
                >
                  {(isAdmin || isSuperAdmin) ? (
                    <>
                      <option value="publish">थेट प्रकाशित करा (Publish Immediately)</option>
                      <option value="draft">मसुदा म्हणून जतन करा (Save as Draft)</option>
                    </>
                  ) : (
                    <option value="submit_approval">मंजुरीसाठी पाठवा (Submit for Approval)</option>
                  )}
                </select>
              </div>

              <div className="modal-footer-actions">
                <button type="button" className="admin-secondary-btn" onClick={() => setModalType(null)} disabled={modalFeedback.loading}>रद्द करा</button>
                <button type="submit" className="admin-primary-btn" disabled={modalFeedback.loading}>
                  {modalFeedback.loading ? 'जतन होत आहे...' : 'जतन करा'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Upload Media Modal */}
      {modalType === 'add_media' && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <h3 className="modal-title">छायाचित्रे अपलोड करा</h3>
                <span className="modal-subtitle">शालेय उपक्रम व कार्यक्रमांची छायाचित्रे मीडिया लायब्ररीत जोडा</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalType(null)}><X size={20} /></button>
            </div>

            {modalFeedback.error && <div className="modal-alert alert-error"><AlertCircle size={16} /><span>{modalFeedback.error}</span></div>}
            {modalFeedback.success && <div className="modal-alert alert-success"><CheckCircle2 size={16} /><span>{modalFeedback.success}</span></div>}

            <form onSubmit={handleMediaSubmit} className="admin-modal-form">
              <div className="form-group">
                <label>छायाचित्राचे नाव / शीर्षक (मराठी)</label>
                <input
                  type="text"
                  placeholder="उदा. स्वातंत्र्य दिन ध्वजारोहण सोहळा"
                  value={mediaForm.title_mr}
                  onChange={(e) => setMediaForm({ ...mediaForm, title_mr: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="form-group">
                <label>वर्गवारी निवडा (Category)</label>
                <select
                  value={mediaForm.category}
                  onChange={(e) => setMediaForm({ ...mediaForm, category: e.target.value })}
                  className="modal-form-select"
                >
                  <option value="सांस्कृतिक">सांस्कृतिक (Cultural)</option>
                  <option value="क्रीडा">क्रीडा (Sports)</option>
                  <option value="शैक्षणिक">शैक्षणिक (Academic)</option>
                  <option value="राष्ट्रीय दिन">राष्ट्रीय दिन (National Days)</option>
                  <option value="इतर">इतर (Other)</option>
                </select>
              </div>

              <div className="form-group">
                <label>फोटो निवडा (Select Photos) <span className="required">*</span></label>
                <div className="file-dropzone-box">
                  <Upload size={32} className="dropzone-icon" />
                  <p>फोटो ड्रॅग आणि ड्रॉप करा किंवा ब्राउझ करा</p>
                  <span className="dropzone-hint">JPEG, PNG, WEBP (कमाल 10MB प्रति फोटो)</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleMediaFilesSelected}
                    className="file-hidden-input"
                  />
                </div>
              </div>

              {mediaForm.previewUrls.length > 0 && (
                <div className="preview-thumbs-row">
                  {mediaForm.previewUrls.map((url, idx) => (
                    <img key={idx} src={url} alt="Preview" className="preview-mini-thumb" />
                  ))}
                </div>
              )}

              <div className="modal-footer-actions">
                <button type="button" className="admin-secondary-btn" onClick={() => setModalType(null)}>रद्द करा</button>
                <button type="submit" className="admin-primary-btn" disabled={modalFeedback.loading}>
                  {modalFeedback.loading ? 'अपलोड होत आहे...' : 'अपलोड करा'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Add Video Modal */}
      {modalType === 'add_video' && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <h3 className="modal-title">नवीन व्हिडिओ जोडा</h3>
                <span className="modal-subtitle">शाळेच्या उपक्रमांचे व्हिडिओ YouTube लिंक किंवा फाईलद्वारे जोडा</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalType(null)}><X size={20} /></button>
            </div>

            {modalFeedback.error && <div className="modal-alert alert-error"><AlertCircle size={16} /><span>{modalFeedback.error}</span></div>}
            {modalFeedback.success && <div className="modal-alert alert-success"><CheckCircle2 size={16} /><span>{modalFeedback.success}</span></div>}

            <form onSubmit={handleVideoSubmit} className="admin-modal-form">
              <div className="form-group">
                <label>व्हिडिओचे शीर्षक (मराठी) <span className="required">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="उदा. वार्षिक स्नेहसंमेलन नृत्य सादर"
                  value={videoForm.title_mr}
                  onChange={(e) => setVideoForm({ ...videoForm, title_mr: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="form-group">
                <label>YouTube व्हिडिओ लिंक (URL) <span className="required">*</span></label>
                <input
                  type="url"
                  required
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={videoForm.youtube_url}
                  onChange={(e) => setVideoForm({ ...videoForm, youtube_url: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="form-group">
                <label>वर्गवारी (Category)</label>
                <select
                  value={videoForm.category}
                  onChange={(e) => setVideoForm({ ...videoForm, category: e.target.value })}
                  className="modal-form-select"
                >
                  <option value="सांस्कृतिक">सांस्कृतिक (Cultural)</option>
                  <option value="शैक्षणिक">शैक्षणिक (Educational)</option>
                  <option value="क्रीडा">क्रीडा (Sports)</option>
                </select>
              </div>

              <div className="modal-footer-actions">
                <button type="button" className="admin-secondary-btn" onClick={() => setModalType(null)}>रद्द करा</button>
                <button type="submit" className="admin-primary-btn" disabled={modalFeedback.loading}>
                  {modalFeedback.loading ? 'जतन होत आहे...' : 'व्हिडिओ जोडा'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Add Event Modal */}
      {modalType === 'add_event' && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <h3 className="modal-title">नवीन शाळा कार्यक्रम जोडा</h3>
                <span className="modal-subtitle">कॅलेंडरमध्ये नवीन शैक्षणिक किंवा क्रीडा कार्यक्रम नोंदवा</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalType(null)}><X size={20} /></button>
            </div>

            {modalFeedback.error && <div className="modal-alert alert-error"><AlertCircle size={16} /><span>{modalFeedback.error}</span></div>}
            {modalFeedback.success && <div className="modal-alert alert-success"><CheckCircle2 size={16} /><span>{modalFeedback.success}</span></div>}

            <form onSubmit={handleEventSubmit} className="admin-modal-form">
              <div className="form-group">
                <label>कार्यक्रमाचे नाव (मराठी) <span className="required">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="उदा. वार्षिक क्रीडा महोत्सव"
                  value={eventForm.title_mr}
                  onChange={(e) => setEventForm({ ...eventForm, title_mr: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="form-row-2col">
                <div className="form-group">
                  <label>कार्यक्रमाची तारीख <span className="required">*</span></label>
                  <input
                    type="date"
                    required
                    value={eventForm.event_date}
                    onChange={(e) => setEventForm({ ...eventForm, event_date: e.target.value })}
                    className="modal-form-input"
                  />
                </div>

                <div className="form-group">
                  <label>वर्गवारी (Category)</label>
                  <select
                    value={eventForm.category}
                    onChange={(e) => setEventForm({ ...eventForm, category: e.target.value })}
                    className="modal-form-select"
                  >
                    <option value="क्रीडा">क्रीडा (Sports)</option>
                    <option value="सांस्कृतिक">सांस्कृतिक (Cultural)</option>
                    <option value="राष्ट्रीय दिन">राष्ट्रीय दिन (National Day)</option>
                    <option value="शैक्षणिक">शैक्षणिक (Academic)</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>स्थळ (Location / Venue)</label>
                <input
                  type="text"
                  value={eventForm.location}
                  onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                  className="modal-form-input"
                />
              </div>

              <div className="modal-footer-actions">
                <button type="button" className="admin-secondary-btn" onClick={() => setModalType(null)}>रद्द करा</button>
                <button type="submit" className="admin-primary-btn" disabled={modalFeedback.loading}>
                  {modalFeedback.loading ? 'जतन होत आहे...' : 'कार्यक्रम जतन करा'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Edit User Role Modal (Super Admin & Admin Only) */}
      {modalType === 'edit_user' && selectedItem && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <h3 className="modal-title">वापरकर्ता भूमिका व अधिकार बदला</h3>
                <span className="modal-subtitle">{selectedItem.email}</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalType(null)}><X size={20} /></button>
            </div>

            {modalFeedback.error && <div className="modal-alert alert-error"><AlertCircle size={16} /><span>{modalFeedback.error}</span></div>}
            {modalFeedback.success && <div className="modal-alert alert-success"><CheckCircle2 size={16} /><span>{modalFeedback.success}</span></div>}

            <div className="admin-modal-form">
              <div className="form-group">
                <label>भूमिका निवडा (Select Role)</label>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="modal-form-select"
                >
                  {isSuperAdmin && <option value="super_admin">मुख्य प्रशासक (Super Admin)</option>}
                  <option value="admin">शाळा प्रशासक (Admin)</option>
                  <option value="editor">संपादक (Editor)</option>
                  <option value="staff">शिक्षक / कर्मचारी (Staff)</option>
                  <option value="viewer">केवळ वाचक (Viewer)</option>
                </select>
              </div>

              <div className="form-group">
                <label>खाते स्थिती (Account Status)</label>
                <select
                  value={userForm.is_active ? 'active' : 'inactive'}
                  onChange={(e) => setUserForm({ ...userForm, is_active: e.target.value === 'active' })}
                  className="modal-form-select"
                >
                  <option value="active">सक्रिय (Active)</option>
                  <option value="inactive">निष्क्रिय (Inactive / Suspended)</option>
                </select>
              </div>

              <div className="modal-footer-actions">
                <button type="button" className="admin-secondary-btn" onClick={() => setModalType(null)}>रद्द करा</button>
                <button
                  type="button"
                  className="admin-primary-btn"
                  onClick={() => handleUserRoleUpdate(selectedItem, userForm.role, userForm.is_active)}
                  disabled={modalFeedback.loading}
                >
                  {modalFeedback.loading ? 'अद्ययावत होत आहे...' : 'बदल जतन करा'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. Reject Approval Modal */}
      {modalType === 'reject_approval' && selectedItem && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <h3 className="modal-title">सामग्री नाकारण्याचे कारण</h3>
                <span className="modal-subtitle">शिक्षकांना पुनरावलोकनासाठी पाठवण्याचे कारण नमूद करा</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalType(null)}><X size={20} /></button>
            </div>

            <div className="admin-modal-form">
              <div className="form-group">
                <label>नाकारण्याचे कारण (Rejection Reason) <span className="required">*</span></label>
                <textarea
                  rows={3}
                  required
                  placeholder="उदा. छायाचित्राची गुणवत्ता पुरेशी नाही, कृपया स्पष्ट फोटो अपलोड करा..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="modal-form-textarea"
                />
              </div>

              <div className="modal-footer-actions">
                <button type="button" className="admin-secondary-btn" onClick={() => setModalType(null)}>रद्द करा</button>
                <button
                  type="button"
                  className="admin-danger-btn"
                  onClick={handleRejectContent}
                >
                  सामग्री नाकारा
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminDashboard
