import React, { useEffect } from 'react'
import { X, AlertCircle, CheckCircle2, Info, AlertTriangle, Search } from 'lucide-react'

export function formatDate(dateStr) {
  if (!dateStr) return 'Not set'
  try {
    const d = new Date(dateStr)
    if (Number.isNaN(d.getTime())) return String(dateStr)
    return d.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return String(dateStr)
  }
}

export function formatDateTime(dateStr) {
  if (!dateStr) return 'Not set'
  try {
    const d = new Date(dateStr)
    if (Number.isNaN(d.getTime())) return String(dateStr)
    return d.toLocaleString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return String(dateStr)
  }
}

export function normalizeRole(role) {
  if (role === 'super_admin' || role === 'admin') return 'admin'
  if (role === 'staff' || role === 'editor') return 'editor'
  return 'viewer'
}

export function getRoleLabel(role) {
  const norm = normalizeRole(role)
  if (norm === 'admin') return 'Admin'
  if (norm === 'editor') return 'Editor'
  return 'Viewer'
}

export const Modal = ({ open, title, subtitle, onClose, size = 'md', children }) => {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="cms-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div className={`cms-modal cms-modal-${size}`}>
        <div className="cms-modal-header">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="cms-modal-subtitle">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="cms-icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>
        <div className="cms-modal-body">{children}</div>
      </div>
    </div>
  )
}

export const ConfirmDialog = ({
  open,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
  children,
}) => {
  if (!open) return null
  return (
    <Modal open={open} title={title} onClose={loading ? undefined : onCancel} size="sm">
      <div className="cms-confirm-body">
        <div className={`cms-confirm-icon cms-confirm-icon-${variant}`}>
          {variant === 'danger' ? <AlertTriangle size={22} /> : <Info size={22} />}
        </div>
        <div className="cms-confirm-copy">
          {message && <p>{message}</p>}
          {children}
        </div>
      </div>
      <div className="cms-modal-footer">
        <button
          type="button"
          className="cms-btn cms-btn-secondary"
          onClick={onCancel}
          disabled={loading}
        >
          {cancelLabel}
        </button>
        {onConfirm && (
          <button
            type="button"
            className={`cms-btn ${variant === 'danger' ? 'cms-btn-danger' : 'cms-btn-primary'}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        )}
      </div>
    </Modal>
  )
}

export const Toast = ({ toast, onDismiss }) => {
  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => onDismiss?.(), 4500)
    return () => window.clearTimeout(timer)
  }, [toast, onDismiss])

  if (!toast) return null

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
        ? AlertCircle
        : Info

  return (
    <div className={`cms-toast cms-toast-${toast.type || 'info'}`} role="status" aria-live="polite">
      <Icon size={18} />
      <span>{toast.message}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss notification">
        <X size={15} />
      </button>
    </div>
  )
}

export const StatusBadge = ({ status }) => {
  const map = {
    published: { label: 'Published', cls: 'success' },
    draft: { label: 'Draft', cls: 'neutral' },
    archived: { label: 'Archived', cls: 'muted' },
    pending_approval: { label: 'Pending Review', cls: 'warning' },
    upcoming: { label: 'Upcoming', cls: 'info' },
    completed: { label: 'Completed', cls: 'success' },
    cancelled: { label: 'Cancelled', cls: 'danger' },
    active: { label: 'Active', cls: 'success' },
    inactive: { label: 'Inactive', cls: 'danger' },
    normal: { label: 'Normal', cls: 'neutral' },
    important: { label: 'Important', cls: 'warning' },
    urgent: { label: 'Urgent', cls: 'danger' },
    admin: { label: 'Admin', cls: 'primary' },
    editor: { label: 'Editor', cls: 'info' },
    viewer: { label: 'Viewer', cls: 'neutral' },
  }
  const entry = map[String(status || '').toLowerCase()] || { label: String(status || 'Unknown'), cls: 'neutral' }
  return <span className={`cms-badge cms-badge-${entry.cls}`}>{entry.label}</span>
}

export const EmptyState = ({ icon: Icon, title, description, action }) => (
  <div className="cms-empty-state">
    {Icon && (
      <div className="cms-empty-icon">
        <Icon size={28} />
      </div>
    )}
    <h4>{title}</h4>
    {description && <p>{description}</p>}
    {action && <div className="cms-empty-action">{action}</div>}
  </div>
)

export const SearchInput = ({ value, onChange, placeholder = 'Search...' }) => (
  <div className="cms-search-box">
    <Search size={15} className="cms-search-icon" />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
    />
  </div>
)

export const ProgressBar = ({ value = 0, label }) => (
  <div className="cms-progress-wrap">
    {label && (
      <div className="cms-progress-meta">
        <span>{label}</span>
        <span>{Math.min(100, Math.max(0, Math.round(value)))}%</span>
      </div>
    )}
    <div className="cms-progress-track">
      <div className="cms-progress-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  </div>
)
