import React, { useState, useMemo } from 'react'
import {
  Plus,
  Edit3,
  Trash2,
  Paperclip,
  Bell,
  CheckCircle2,
  Archive,
  EyeOff,
  X,
  Upload,
} from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import {
  STORAGE_BUCKETS,
  validateAttachmentFile,
  buildStoragePath,
  uploadFileWithProgress,
  formatBytes,
} from '../../lib/storage'
import { Modal, ConfirmDialog, StatusBadge, EmptyState, SearchInput, formatDate } from './AdminUI'

const NOTICE_CATEGORIES = [
  'General',
  'Academic',
  'Examination',
  'Admission',
  'Holidays',
  'Government Circular',
  'Parent Information',
  'Important Announcement',
]

const EMPTY_FORM = {
  title_mr: '',
  title_en: '',
  content_mr: '',
  content_en: '',
  category: 'General',
  publish_date: new Date().toISOString().slice(0, 10),
  expiry_date: '',
  priority: 'normal',
  status: 'published',
  attachment_url: '',
  attachment_name: '',
}

const NoticesTab = ({
  notices = [],
  canEdit,
  isAdmin,
  onRefresh,
  notify,
  autoOpenModal,
  onClearAutoOpen,
}) => {
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [sortOrder, setSortOrder] = useState('newest')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [attachmentFile, setAttachmentFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  React.useEffect(() => {
    if (autoOpenModal && canEdit) {
      openCreate()
      onClearAutoOpen?.()
    }
  }, [autoOpenModal, canEdit, onClearAutoOpen])

  const openCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM, publish_date: new Date().toISOString().slice(0, 10) })
    setAttachmentFile(null)
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (notice) => {
    setEditing(notice)
    setForm({
      title_mr: notice.title_mr || '',
      title_en: notice.title_en || '',
      content_mr: notice.content_mr || '',
      content_en: notice.content_en || '',
      category: notice.category || 'General',
      publish_date: notice.publish_date ? String(notice.publish_date).slice(0, 10) : '',
      expiry_date: notice.expiry_date ? String(notice.expiry_date).slice(0, 10) : '',
      priority: notice.priority || 'normal',
      status: notice.status || 'draft',
      attachment_url: notice.attachment_url || '',
      attachment_name: notice.attachment_name || '',
    })
    setAttachmentFile(null)
    setFormError('')
    setModalOpen(true)
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = notices.filter((n) => {
      if (categoryFilter !== 'All' && (n.category || 'General') !== categoryFilter) return false
      if (statusFilter !== 'All' && n.status !== statusFilter) return false
      if (q) {
        const hay = `${n.title_mr || ''} ${n.title_en || ''} ${n.content_mr || ''} ${n.content_en || ''} ${n.category || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    list.sort((a, b) => {
      const ta = new Date(a.publish_date || a.created_at || 0).getTime()
      const tb = new Date(b.publish_date || b.created_at || 0).getTime()
      return sortOrder === 'newest' ? tb - ta : ta - tb
    })
    return list
  }, [notices, search, categoryFilter, statusFilter, sortOrder])

  const handleAttachmentPick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const err = validateAttachmentFile(file)
    if (err) {
      setFormError(err)
      return
    }
    setFormError('')
    setAttachmentFile(file)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!canEdit || saving) return
    setFormError('')

    const titleMr = form.title_mr.trim()
    const titleEn = form.title_en.trim() || titleMr
    if (!titleMr) {
      setFormError('Notice title (Marathi) is required.')
      return
    }
    if (form.expiry_date && form.publish_date && form.expiry_date < form.publish_date) {
      setFormError('Expiry date cannot be earlier than the publication date.')
      return
    }

    setSaving(true)
    try {
      let attachmentUrl = form.attachment_url || null
      let attachmentName = form.attachment_name || null

      if (attachmentFile) {
        const path = buildStoragePath('notices', attachmentFile.name)
        const uploaded = await uploadFileWithProgress({
          bucket: STORAGE_BUCKETS.attachments,
          path,
          file: attachmentFile,
        })
        attachmentUrl = uploaded.publicUrl || path
        attachmentName = attachmentFile.name
      }

      const payload = {
        title_mr: titleMr,
        title_en: titleEn,
        content_mr: form.content_mr.trim(),
        content_en: form.content_en.trim(),
        category: form.category || 'General',
        priority: form.priority || 'normal',
        status: form.status || 'draft',
        publish_date: form.publish_date
          ? new Date(`${form.publish_date}T00:00:00Z`).toISOString()
          : new Date().toISOString(),
        expiry_date: form.expiry_date
          ? new Date(`${form.expiry_date}T23:59:59Z`).toISOString()
          : null,
        attachment_url: attachmentUrl,
        attachment_name: attachmentName,
      }

      if (editing) {
        const { error } = await supabase.from('notices').update(payload).eq('id', editing.id)
        if (error) throw error
        notify?.('success', 'Notice updated successfully.')
      } else {
        const { error } = await supabase.from('notices').insert([payload])
        if (error) throw error
        notify?.('success', 'Notice created successfully.')
      }

      setModalOpen(false)
      await onRefresh?.()
    } catch (err) {
      setFormError(err.message || 'Failed to save notice.')
    } finally {
      setSaving(false)
    }
  }

  const handleStatusChange = async (notice, nextStatus) => {
    if (!canEdit) return
    try {
      const { error } = await supabase
        .from('notices')
        .update({ status: nextStatus })
        .eq('id', notice.id)
      if (error) throw error
      notify?.('success', `Notice marked as ${nextStatus}.`)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to update notice status.')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isAdmin) return
    setDeleting(true)
    try {
      const { error } = await supabase.from('notices').delete().eq('id', deleteTarget.id)
      if (error) throw error
      notify?.('success', 'Notice deleted permanently.')
      setDeleteTarget(null)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to delete notice.')
    } finally {
      setDeleting(false)
    }
  }

  const isExpired = (n) => n.expiry_date && new Date(n.expiry_date).getTime() < Date.now()

  return (
    <section className="cms-card">
      <div className="cms-card-header">
        <div>
          <h2>Digital Notice Board</h2>
          <p className="cms-card-subtitle">
            Publish circulars, exam announcements, holidays, and downloadable attachments
          </p>
        </div>
        {canEdit && (
          <button type="button" className="cms-btn cms-btn-primary" onClick={openCreate}>
            <Plus size={16} /> Create Notice
          </button>
        )}
      </div>

      <div className="cms-toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder="Search notices..." />
        <select
          className="cms-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="All">All Categories</option>
          {NOTICE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          className="cms-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="All">All Statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <select
          className="cms-select"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          aria-label="Sort by publication date"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notices found"
          description="Try adjusting your filters or create a new school notice."
          action={
            canEdit && (
              <button type="button" className="cms-btn cms-btn-primary" onClick={openCreate}>
                <Plus size={16} /> Create Notice
              </button>
            )
          }
        />
      ) : (
        <div className="cms-table-wrap">
          <table className="cms-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Published</th>
                <th>Attachment</th>
                {canEdit && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((n) => (
                <tr key={n.id}>
                  <td style={{ maxWidth: 300 }}>
                    <div style={{ fontWeight: 600, color: '#0c2340' }}>{n.title_mr || n.title_en}</div>
                    {n.title_en && n.title_en !== n.title_mr && (
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{n.title_en}</div>
                    )}
                    {isExpired(n) && (
                      <span className="cms-badge cms-badge-muted" style={{ marginTop: 4 }}>Expired</span>
                    )}
                  </td>
                  <td>{n.category || 'General'}</td>
                  <td><StatusBadge status={n.priority || 'normal'} /></td>
                  <td><StatusBadge status={n.status} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div>{formatDate(n.publish_date)}</div>
                    {n.expiry_date && (
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        Exp: {formatDate(n.expiry_date)}
                      </div>
                    )}
                  </td>
                  <td>
                    {n.attachment_url ? (
                      <a
                        href={n.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cms-btn cms-btn-secondary cms-btn-sm"
                      >
                        <Paperclip size={13} /> View
                      </a>
                    ) : (
                      <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>None</span>
                    )}
                  </td>
                  {canEdit && (
                    <td>
                      <div className="cms-row-actions">
                        <button
                          type="button"
                          className="cms-icon-btn"
                          title="Edit notice"
                          onClick={() => openEdit(n)}
                        >
                          <Edit3 size={15} />
                        </button>
                        {n.status !== 'published' ? (
                          <button
                            type="button"
                            className="cms-icon-btn"
                            title="Publish notice"
                            onClick={() => handleStatusChange(n, 'published')}
                          >
                            <CheckCircle2 size={15} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="cms-icon-btn"
                            title="Unpublish (move to Draft)"
                            onClick={() => handleStatusChange(n, 'draft')}
                          >
                            <EyeOff size={15} />
                          </button>
                        )}
                        {n.status !== 'archived' && (
                          <button
                            type="button"
                            className="cms-icon-btn"
                            title="Archive notice"
                            onClick={() => handleStatusChange(n, 'archived')}
                          >
                            <Archive size={15} />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            className="cms-icon-btn danger"
                            title="Delete notice"
                            onClick={() => setDeleteTarget(n)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Notice' : 'Create New Notice'}
        subtitle="Fill in the details for the school notice board"
        size="lg"
        onClose={() => !saving && setModalOpen(false)}
      >
        <form className="cms-form" onSubmit={handleSave}>
          {formError && <div className="cms-alert cms-alert-error">{formError}</div>}

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Notice Title (Marathi) <span className="cms-required">*</span></label>
              <input
                className="cms-input"
                value={form.title_mr}
                onChange={(e) => setForm({ ...form, title_mr: e.target.value })}
                placeholder="Enter Marathi title"
                required
              />
            </div>
            <div className="cms-field">
              <label>Notice Title (English) — Optional</label>
              <input
                className="cms-input"
                value={form.title_en}
                onChange={(e) => setForm({ ...form, title_en: e.target.value })}
                placeholder="Enter English title"
              />
            </div>
          </div>

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Notice Content (Marathi)</label>
              <textarea
                className="cms-textarea"
                value={form.content_mr}
                onChange={(e) => setForm({ ...form, content_mr: e.target.value })}
                placeholder="Full notice description in Marathi..."
              />
            </div>
            <div className="cms-field">
              <label>Notice Content (English) — Optional</label>
              <textarea
                className="cms-textarea"
                value={form.content_en}
                onChange={(e) => setForm({ ...form, content_en: e.target.value })}
                placeholder="Full notice description in English..."
              />
            </div>
          </div>

          <div className="cms-form-row-3">
            <div className="cms-field">
              <label>Category</label>
              <select
                className="cms-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {NOTICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="cms-field">
              <label>Priority</label>
              <select
                className="cms-select"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="cms-field">
              <label>Status</label>
              <select
                className="cms-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Publication Date <span className="cms-required">*</span></label>
              <input
                type="date"
                className="cms-input"
                value={form.publish_date}
                onChange={(e) => setForm({ ...form, publish_date: e.target.value })}
                required
              />
            </div>
            <div className="cms-field">
              <label>Expiry Date — Optional</label>
              <input
                type="date"
                className="cms-input"
                value={form.expiry_date}
                onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
              />
            </div>
          </div>

          <div className="cms-field">
            <label>Attachment (PDF / Image) — Optional</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Choose File
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={handleAttachmentPick}
                  hidden
                />
              </label>
              {attachmentFile && (
                <span className="cms-badge cms-badge-info">
                  {attachmentFile.name} ({formatBytes(attachmentFile.size)})
                  <button
                    type="button"
                    onClick={() => setAttachmentFile(null)}
                    style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                    aria-label="Remove attachment"
                  >
                    <X size={13} />
                  </button>
                </span>
              )}
              {!attachmentFile && form.attachment_url && (
                <span className="cms-badge cms-badge-success">
                  {form.attachment_name || 'Attached file'}
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, attachment_url: '', attachment_name: '' })}
                    style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                    aria-label="Remove existing attachment"
                  >
                    <X size={13} />
                  </button>
                </span>
              )}
            </div>
            <span className="cms-field-hint">Supported: PDF, JPEG, JPG, PNG, WEBP (max 20 MB)</span>
          </div>

          <div className="cms-modal-footer">
            <button
              type="button"
              className="cms-btn cms-btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Update Notice' : 'Save Notice'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Notice"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title_en || deleteTarget?.title_mr}"?`}
        confirmLabel="Delete Notice"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  )
}

export default NoticesTab
