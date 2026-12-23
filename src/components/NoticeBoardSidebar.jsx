import React, { useState } from 'react'
import { Bell, Paperclip, X, Calendar, AlertTriangle } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import { usePublishedNotices, pickLocalized } from '../lib/cms'

const formatNoticeDate = (dateStr, language) => {
  if (!dateStr) return ''
  try {
    return new Date(dateStr).toLocaleDateString(language === 'en' ? 'en-IN' : 'mr-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return ''
  }
}

const NoticeBoardSidebar = () => {
  const { t, language } = useLanguage()
  const { notices, loading } = usePublishedNotices()
  const [activeNotice, setActiveNotice] = useState(null)

  const getPriorityBadge = (priority) => {
    if (priority === 'urgent') {
      return (
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 3,
          padding: '1px 6px',
          borderRadius: 4,
          background: '#fee2e2',
          color: '#b91c1c',
          fontSize: '0.68rem',
          fontWeight: 700,
          marginRight: 6,
        }}>
          <AlertTriangle size={10} />
          {language === 'en' ? 'URGENT' : 'तातडीचे'}
        </span>
      )
    }
    if (priority === 'important') {
      return (
        <span style={{
          display: 'inline-block',
          padding: '1px 6px',
          borderRadius: 4,
          background: '#fef3c7',
          color: '#92400e',
          fontSize: '0.68rem',
          fontWeight: 700,
          marginRight: 6,
        }}>
          {language === 'en' ? 'IMPORTANT' : 'महत्त्वाचे'}
        </span>
      )
    }
    return null
  }

  return (
    <div id="notices" className="gov-sidebar gov-notice-board nb-sidebar">
      <style>{`
        .nb-sidebar { background:#fff; border:1px solid #8ab8d0; border-radius:2px; overflow:hidden; margin-top:0; }
        .nb-sidebar .gov-sidebar-header { background:#0c1a9c; color:#fff; padding:12px 15px; font-size:1.05rem; font-weight:700; display:flex; align-items:center; gap:10px; border-bottom:2px solid #ffb833; }
        .nb-sidebar .gov-notice-item { padding:11px 14px; border-bottom:1px dotted #8ab8d0; font-size:0.85rem; color:#333; line-height:1.45; }
        .nb-sidebar .gov-notice-item:last-child { border-bottom:none; }
        .nb-sidebar .gov-notice-date { color:#d9381e; font-weight:700; font-size:0.74rem; }
      `}</style>
      <div className="gov-sidebar-header">
        <Bell size={20} />
        {t('sidebar.noticeBoard')}
      </div>

      <div className="gov-notice-list">
        {loading ? (
          <div className="gov-notice-item" style={{ color: '#64748b' }}>
            {language === 'en' ? 'Loading notices...' : 'सूचना लोड होत आहेत...'}
          </div>
        ) : notices.length > 0 ? (
          notices.slice(0, 6).map((n) => {
            const title = pickLocalized(n, 'title', language)
            const content = pickLocalized(n, 'content', language)
            const isUrgent = n.priority === 'urgent'
            const isImportant = n.priority === 'important'
            return (
              <div
                key={n.id}
                className="gov-notice-item"
                style={{
                  borderLeft: isUrgent
                    ? '3px solid #dc2626'
                    : isImportant
                      ? '3px solid #f59e0b'
                      : undefined,
                  background: isUrgent ? '#fef2f2' : undefined,
                  paddingLeft: isUrgent || isImportant ? 12 : undefined,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginBottom: 3 }}>
                  {getPriorityBadge(n.priority)}
                  <span className="gov-notice-date" style={{ display: 'inline', margin: 0 }}>
                    {formatNoticeDate(n.publish_date, language)}
                  </span>
                  {n.category && (
                    <span style={{ fontSize: '0.68rem', color: '#475569' }}>· {n.category}</span>
                  )}
                </div>
                <strong style={{ display: 'block', color: '#0c1a9c', fontSize: '0.86rem', marginBottom: 2 }}>
                  {title}
                </strong>
                {content && (
                  <p style={{ margin: '0 0 5px', fontSize: '0.8rem', color: '#334155', lineHeight: 1.4 }}>
                    {content.length > 100 ? `${content.slice(0, 100)}…` : content}
                  </p>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setActiveNotice(n)}
                    style={{
                      background: 'none',
                      border: 0,
                      padding: 0,
                      color: '#0c1a9c',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                    }}
                  >
                    {t('common.more')} →
                  </button>
                  {n.attachment_url && (
                    <a
                      href={n.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        color: '#b91c1c',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                      }}
                    >
                      <Paperclip size={11} />
                      {language === 'en' ? 'Attachment' : 'डाउनलोड'}
                    </a>
                  )}
                </div>
              </div>
            )
          })
        ) : (
          <div className="gov-notice-item" style={{ color: '#64748b' }}>
            {language === 'en'
              ? 'No active notices right now. Published notices from the Admin CMS will appear here.'
              : 'सध्या कोणतीही सक्रिय सूचना नाही.'}
          </div>
        )}
      </div>

      {activeNotice && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1100,
            background: 'rgba(15, 23, 42, 0.6)',
            display: 'grid',
            placeItems: 'center',
            padding: '1rem',
          }}
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveNotice(null)}
        >
          <div
            style={{
              width: 'min(560px, 100%)',
              background: '#fff',
              borderRadius: 10,
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              background: '#0c1a9c',
              color: '#fff',
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              borderBottom: '3px solid #ffb833',
            }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#fff' }}>
                {pickLocalized(activeNotice, 'title', language)}
              </h3>
              <button
                type="button"
                onClick={() => setActiveNotice(null)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 0, color: '#fff', width: 30, height: 30, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                aria-label={t('common.close')}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12, fontSize: '0.82rem', color: '#475569' }}>
                {getPriorityBadge(activeNotice.priority)}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={13} />
                  {formatNoticeDate(activeNotice.publish_date, language)}
                </span>
                {activeNotice.category && <span>· {activeNotice.category}</span>}
              </div>
              <p style={{ margin: 0, color: '#1e293b', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                {pickLocalized(activeNotice, 'content', language)}
              </p>
              {activeNotice.attachment_url && (
                <a
                  href={activeNotice.attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 16,
                    padding: '8px 14px',
                    borderRadius: 6,
                    background: '#0c1a9c',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                  }}
                >
                  <Paperclip size={15} />
                  {activeNotice.attachment_name || (language === 'en' ? 'Download Attachment' : 'संलग्न फाईल डाउनलोड करा')}
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default NoticeBoardSidebar
