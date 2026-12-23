import React from 'react'
import {
  Bell,
  CheckCircle2,
  FolderOpen,
  Image as ImageIcon,
  Video,
  Calendar,
  Users,
  HardDrive,
  Plus,
  Upload,
  Film,
  FolderPlus,
  CalendarPlus,
  Clock,
  ArrowRight,
  Activity,
} from 'lucide-react'
import { formatBytes } from '../../lib/storage'
import { StatusBadge, EmptyState, formatDateTime } from './AdminUI'

const OverviewTab = ({
  stats,
  loading,
  recentNotices = [],
  activityLogs = [],
  canEdit,
  onNavigate,
  onQuickAction,
}) => {
  const cards = [
    {
      label: 'Total Notices',
      value: stats.totalNotices,
      hint: 'All notices in database',
      icon: Bell,
      target: 'notices',
    },
    {
      label: 'Published Notices',
      value: stats.publishedNotices,
      hint: 'Live on public website',
      icon: CheckCircle2,
      target: 'notices',
    },
    {
      label: 'Total Photo Albums',
      value: stats.totalAlbums,
      hint: 'Gallery collections',
      icon: FolderOpen,
      target: 'albums',
    },
    {
      label: 'Total Photos',
      value: stats.totalPhotos,
      hint: 'Uploaded media library photos',
      icon: ImageIcon,
      target: 'media',
    },
    {
      label: 'Total Videos',
      value: stats.totalVideos,
      hint: 'Uploaded & YouTube videos',
      icon: Video,
      target: 'videos',
    },
    {
      label: 'Upcoming Events',
      value: stats.upcomingEvents,
      hint: 'Scheduled school programs',
      icon: Calendar,
      target: 'events',
    },
    {
      label: 'Registered Users',
      value: stats.totalUsers,
      hint: 'Admin, Editor & Viewer accounts',
      icon: Users,
      target: 'users',
    },
    {
      label: 'Media Storage Used',
      value: formatBytes(stats.storageBytes),
      hint: 'Tracked photo & video uploads',
      icon: HardDrive,
      target: 'media',
    },
  ]

  const describeActivity = (log) => {
    const action = (log.action || 'updated').toUpperCase()
    const tableMap = {
      notices: 'Notice',
      events: 'Event',
      gallery_albums: 'Photo Album',
      gallery_images: 'Album Photo',
      media_assets: 'Media Asset',
      school_profile: 'School Information',
      profiles: 'User Account',
      teachers: 'Teacher Record',
    }
    const label = tableMap[log.table_name] || log.table_name || 'Record'
    const verb =
      action === 'INSERT'
        ? 'created'
        : action === 'DELETE'
          ? 'deleted'
          : 'updated'
    return `${label} ${verb}`
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <section className="cms-stats-grid" aria-label="Dashboard statistics">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <button
              key={card.label}
              type="button"
              className="cms-stat-card clickable"
              onClick={() => onNavigate(card.target)}
            >
              <div className="cms-stat-top">
                <span className="cms-stat-label">{card.label}</span>
                <span className="cms-stat-icon">
                  <Icon size={18} />
                </span>
              </div>
              <div className="cms-stat-value">{loading ? '—' : card.value}</div>
              <span className="cms-stat-hint">{card.hint}</span>
            </button>
          )
        })}
      </section>

      <section className="cms-card">
        <div className="cms-card-header">
          <div>
            <h2>Quick Actions</h2>
            <p className="cms-card-subtitle">Jump directly to common content and media tasks</p>
          </div>
        </div>
        <div className="cms-quick-actions">
          <button
            type="button"
            className="cms-quick-btn"
            disabled={!canEdit}
            onClick={() => onQuickAction('create_notice')}
          >
            <Plus size={18} /> Create New Notice
          </button>
          <button
            type="button"
            className="cms-quick-btn"
            disabled={!canEdit}
            onClick={() => onQuickAction('upload_photos')}
          >
            <Upload size={18} /> Upload Photos
          </button>
          <button
            type="button"
            className="cms-quick-btn"
            disabled={!canEdit}
            onClick={() => onQuickAction('upload_video')}
          >
            <Film size={18} /> Upload Video
          </button>
          <button
            type="button"
            className="cms-quick-btn"
            disabled={!canEdit}
            onClick={() => onQuickAction('create_album')}
          >
            <FolderPlus size={18} /> Create Photo Album
          </button>
          <button
            type="button"
            className="cms-quick-btn"
            disabled={!canEdit}
            onClick={() => onQuickAction('add_event')}
          >
            <CalendarPlus size={18} /> Add School Event
          </button>
        </div>
      </section>

      <div className="cms-two-col">
        <section className="cms-card">
          <div className="cms-card-header">
            <div>
              <h2>Recent Notices</h2>
              <p className="cms-card-subtitle">Latest announcements saved in Supabase</p>
            </div>
            <button
              type="button"
              className="cms-btn cms-btn-secondary cms-btn-sm"
              onClick={() => onNavigate('notices')}
            >
              Manage Notices <ArrowRight size={14} />
            </button>
          </div>
          {recentNotices.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No notices yet"
              description="Create your first notice to display it on the school notice board."
            />
          ) : (
            <div className="cms-activity-list">
              {recentNotices.slice(0, 6).map((n) => (
                <div key={n.id} className="cms-activity-item">
                  <div className="cms-activity-main" style={{ minWidth: 0 }}>
                    <strong>{n.title_en || n.title_mr}</strong>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                        marginTop: '0.25rem',
                      }}
                    >
                      <StatusBadge status={n.status} />
                      <StatusBadge status={n.priority || 'normal'} />
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {n.category || 'General'}
                      </span>
                    </div>
                  </div>
                  <span className="cms-activity-time">
                    <Clock size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                    {formatDateTime(n.publish_date)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="cms-card">
          <div className="cms-card-header">
            <div>
              <h2>Recent Activity</h2>
              <p className="cms-card-subtitle">Administrative audit trail from Supabase</p>
            </div>
          </div>
          {activityLogs.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No recent activity logs"
              description="Database changes made by administrators and editors will appear here."
            />
          ) : (
            <div className="cms-activity-list">
              {activityLogs.slice(0, 8).map((log) => (
                <div key={log.id} className="cms-activity-item">
                  <div className="cms-activity-main">
                    <strong>{describeActivity(log)}</strong>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Table: <code>{log.table_name}</code>
                    </div>
                  </div>
                  <span className="cms-activity-time">{formatDateTime(log.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default OverviewTab
