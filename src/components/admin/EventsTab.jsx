import React, { useState, useMemo, useEffect } from 'react'
import {
  Plus,
  Edit3,
  Trash2,
  Ban,
  Calendar as CalendarIcon,
  List,
  ChevronLeft,
  ChevronRight,
  Upload,
  X,
  MapPin,
  Clock,
} from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import {
  STORAGE_BUCKETS,
  validatePhotoFile,
  buildStoragePath,
  uploadFileWithProgress,
  resolveStorageUrls,
} from '../../lib/storage'
import { Modal, ConfirmDialog, StatusBadge, EmptyState, SearchInput, formatDate } from './AdminUI'

const EVENT_CATEGORIES = [
  'Academic',
  'Sports',
  'Cultural',
  'National Days',
  'Celebrations',
  'School Activities',
  'Other',
]

const EMPTY_EVENT = {
  title_mr: '',
  title_en: '',
  description_mr: '',
  description_en: '',
  event_date: new Date().toISOString().slice(0, 10),
  start_time: '',
  end_time: '',
  category: 'School Activities',
  location: '',
  event_status: 'upcoming',
  cover_image: '',
}

const EventsTab = ({
  events = [],
  canEdit,
  isAdmin,
  onRefresh,
  notify,
  autoOpenModal,
  onClearAutoOpen,
}) => {
  const [viewMode, setViewMode] = useState('list') // 'list' | 'calendar'
  const [tabFilter, setTabFilter] = useState('all') // 'all' | 'upcoming' | 'completed' | 'cancelled'
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [dateFilter, setDateFilter] = useState('')
  const [search, setSearch] = useState('')
  const [coverMap, setCoverMap] = useState(new Map())

  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_EVENT)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (autoOpenModal && canEdit) {
      openCreate()
      onClearAutoOpen?.()
    }
  }, [autoOpenModal, canEdit, onClearAutoOpen])

  useEffect(() => {
    let active = true
    const paths = events.map((e) => e.cover_image).filter(Boolean)
    if (paths.length === 0) return undefined
    resolveStorageUrls(STORAGE_BUCKETS.photos, paths).then((map) => {
      if (active) setCoverMap(map)
    })
    return () => {
      active = false
    }
  }, [events])

  const openCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_EVENT, event_date: new Date().toISOString().slice(0, 10) })
    setImageFile(null)
    setImagePreview('')
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (ev) => {
    setEditing(ev)
    setForm({
      title_mr: ev.title_mr || '',
      title_en: ev.title_en || '',
      description_mr: ev.description_mr || '',
      description_en: ev.description_en || '',
      event_date: ev.event_date || '',
      start_time: ev.start_time || '',
      end_time: ev.end_time || '',
      category: ev.category || 'Other',
      location: ev.location || '',
      event_status: ev.event_status || 'upcoming',
      cover_image: ev.cover_image || '',
    })
    setImageFile(null)
    setImagePreview(ev.cover_image ? coverMap.get(ev.cover_image) || '' : '')
    setFormError('')
    setModalOpen(true)
  }

  const getEffectiveStatus = (ev) => {
    if (ev.event_status) return ev.event_status
    const today = new Date().toISOString().slice(0, 10)
    return ev.event_date >= today ? 'upcoming' : 'completed'
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return events
      .filter((ev) => {
        const st = getEffectiveStatus(ev)
        if (tabFilter !== 'all' && st !== tabFilter) return false
        if (categoryFilter !== 'All' && (ev.category || 'Other') !== categoryFilter) return false
        if (dateFilter && ev.event_date !== dateFilter) return false
        if (q) {
          const hay = `${ev.title_mr || ''} ${ev.title_en || ''} ${ev.description_mr || ''} ${ev.location || ''} ${ev.category || ''}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => (a.event_date || '').localeCompare(b.event_date || ''))
  }, [events, tabFilter, categoryFilter, dateFilter, search])

  const handleImagePick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const err = validatePhotoFile(file)
    if (err) {
      setFormError(err)
      return
    }
    setFormError('')
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!canEdit || saving) return
    setFormError('')

    const titleMr = form.title_mr.trim()
    const titleEn = form.title_en.trim() || titleMr
    if (!titleMr) {
      setFormError('Event title (Marathi) is required.')
      return
    }
    if (!form.event_date) {
      setFormError('Event date is required.')
      return
    }

    setSaving(true)
    try {
      let coverPath = form.cover_image || null
      if (imageFile) {
        const path = buildStoragePath('events', imageFile.name)
        await uploadFileWithProgress({ bucket: STORAGE_BUCKETS.photos, path, file: imageFile })
        coverPath = path
      }

      const payload = {
        title_mr: titleMr,
        title_en: titleEn,
        description_mr: form.description_mr.trim(),
        description_en: form.description_en.trim(),
        event_date: form.event_date,
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        category: form.category || 'Other',
        location: form.location.trim() || null,
        cover_image: coverPath,
        event_status: form.event_status || 'upcoming',
        status: form.event_status === 'cancelled' ? 'archived' : 'published',
      }

      if (editing) {
        const { error } = await supabase.from('events').update(payload).eq('id', editing.id)
        if (error) throw error
        notify?.('success', 'Event updated successfully.')
      } else {
        const { error } = await supabase.from('events').insert([payload])
        if (error) throw error
        notify?.('success', 'Event added to the school calendar.')
      }

      setModalOpen(false)
      await onRefresh?.()
    } catch (err) {
      setFormError(err.message || 'Failed to save event.')
    } finally {
      setSaving(false)
    }
  }

  const handleCancelEvent = async (ev) => {
    if (!canEdit) return
    try {
      const { error } = await supabase
        .from('events')
        .update({ event_status: 'cancelled', status: 'archived' })
        .eq('id', ev.id)
      if (error) throw error
      notify?.('info', 'Event marked as cancelled.')
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to cancel event.')
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || !isAdmin) return
    setDeleting(true)
    try {
      const { error } = await supabase.from('events').delete().eq('id', deleteTarget.id)
      if (error) throw error
      notify?.('success', 'Event deleted permanently.')
      setDeleteTarget(null)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to delete event.')
    } finally {
      setDeleting(false)
    }
  }

  // Calendar calculation
  const calendarCells = useMemo(() => {
    const year = calMonth.getFullYear()
    const month = calMonth.getMonth()
    const firstDay = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < firstDay; i += 1) {
      cells.push({ date: null, key: `empty-${i}` })
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const dayEvents = events.filter((ev) => ev.event_date === iso)
      cells.push({ day: d, date: iso, events: dayEvents, key: iso })
    }
    return cells
  }, [calMonth, events])

  const todayIso = new Date().toISOString().slice(0, 10)

  return (
    <section className="cms-card">
      <div className="cms-card-header">
        <div>
          <h2>School Event Calendar</h2>
          <p className="cms-card-subtitle">
            Schedule upcoming programs, sports days, celebrations, and manage completed events
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div className="cms-segmented">
            <button
              type="button"
              className={viewMode === 'list' ? 'active' : ''}
              onClick={() => setViewMode('list')}
            >
              <List size={14} /> List
            </button>
            <button
              type="button"
              className={viewMode === 'calendar' ? 'active' : ''}
              onClick={() => setViewMode('calendar')}
            >
              <CalendarIcon size={14} /> Calendar
            </button>
          </div>
          {canEdit && (
            <button type="button" className="cms-btn cms-btn-primary" onClick={openCreate}>
              <Plus size={16} /> Add Event
            </button>
          )}
        </div>
      </div>

      {viewMode === 'list' ? (
        <>
          <div className="cms-tabs">
            {[
              ['all', `All (${events.length})`],
              ['upcoming', `Upcoming (${events.filter((e) => getEffectiveStatus(e) === 'upcoming').length})`],
              ['completed', `Completed (${events.filter((e) => getEffectiveStatus(e) === 'completed').length})`],
              ['cancelled', `Cancelled (${events.filter((e) => getEffectiveStatus(e) === 'cancelled').length})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`cms-tab ${tabFilter === id ? 'active' : ''}`}
                onClick={() => setTabFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="cms-toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Search events..." />
            <select
              className="cms-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="All">All Categories</option>
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="date"
              className="cms-input"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by date"
            />
            {dateFilter && (
              <button
                type="button"
                className="cms-btn cms-btn-secondary cms-btn-sm"
                onClick={() => setDateFilter('')}
              >
                Clear Date
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={CalendarIcon}
              title="No events found"
              description="Add a school event to populate the calendar and activities page."
            />
          ) : (
            <div className="cms-table-wrap">
              <table className="cms-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Date & Time</th>
                    <th>Category</th>
                    <th>Venue</th>
                    <th>Status</th>
                    {canEdit && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          {ev.cover_image && coverMap.get(ev.cover_image) && (
                            <img
                              src={coverMap.get(ev.cover_image)}
                              alt=""
                              style={{ width: 48, height: 34, objectFit: 'cover', borderRadius: 5 }}
                            />
                          )}
                          <div>
                            <div style={{ fontWeight: 600, color: '#0c2340' }}>{ev.title_mr || ev.title_en}</div>
                            {ev.title_en && ev.title_en !== ev.title_mr && (
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{ev.title_en}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div>{formatDate(ev.event_date)}</div>
                        {(ev.start_time || ev.end_time) && (
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            <Clock size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                            {ev.start_time || ''}{ev.end_time ? ` - ${ev.end_time}` : ''}
                          </div>
                        )}
                      </td>
                      <td>{ev.category || 'Other'}</td>
                      <td>
                        {ev.location ? (
                          <span><MapPin size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />{ev.location}</span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                      <td><StatusBadge status={getEffectiveStatus(ev)} /></td>
                      {canEdit && (
                        <td>
                          <div className="cms-row-actions">
                            <button type="button" className="cms-icon-btn" title="Edit event" onClick={() => openEdit(ev)}>
                              <Edit3 size={15} />
                            </button>
                            {getEffectiveStatus(ev) !== 'cancelled' && (
                              <button
                                type="button"
                                className="cms-icon-btn"
                                title="Cancel event"
                                onClick={() => handleCancelEvent(ev)}
                              >
                                <Ban size={15} />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                className="cms-icon-btn danger"
                                title="Delete event"
                                onClick={() => setDeleteTarget(ev)}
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
        </>
      ) : (
        <div>
          <div className="cms-calendar-header">
            <button
              type="button"
              className="cms-btn cms-btn-secondary cms-btn-sm"
              onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
            >
              <ChevronLeft size={16} /> Prev
            </button>
            <strong style={{ color: '#0c2340', fontSize: '1rem' }}>
              {calMonth.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
            </strong>
            <button
              type="button"
              className="cms-btn cms-btn-secondary cms-btn-sm"
              onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
            >
              Next <ChevronRight size={16} />
            </button>
          </div>
          <div className="cms-calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="cms-cal-day-name">{d}</div>
            ))}
            {calendarCells.map((cell) => (
              <div
                key={cell.key}
                className={`cms-cal-cell ${cell.date ? '' : 'outside'} ${cell.date === todayIso ? 'today' : ''}`}
              >
                {cell.day && <span className="cms-cal-date">{cell.day}</span>}
                {cell.events?.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className={`cms-cal-event ${getEffectiveStatus(ev)}`}
                    onClick={() => canEdit && openEdit(ev)}
                    title={ev.title_en || ev.title_mr}
                  >
                    {ev.title_en || ev.title_mr}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit School Event' : 'Add School Event'}
        subtitle="Manage school programs and activities"
        size="lg"
        onClose={() => !saving && setModalOpen(false)}
      >
        <form className="cms-form" onSubmit={handleSave}>
          {formError && <div className="cms-alert cms-alert-error">{formError}</div>}

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Event Title (Marathi) <span className="cms-required">*</span></label>
              <input
                className="cms-input"
                value={form.title_mr}
                onChange={(e) => setForm({ ...form, title_mr: e.target.value })}
                required
              />
            </div>
            <div className="cms-field">
              <label>Event Title (English) — Optional</label>
              <input
                className="cms-input"
                value={form.title_en}
                onChange={(e) => setForm({ ...form, title_en: e.target.value })}
              />
            </div>
          </div>

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Description (Marathi)</label>
              <textarea
                className="cms-textarea"
                value={form.description_mr}
                onChange={(e) => setForm({ ...form, description_mr: e.target.value })}
              />
            </div>
            <div className="cms-field">
              <label>Description (English) — Optional</label>
              <textarea
                className="cms-textarea"
                value={form.description_en}
                onChange={(e) => setForm({ ...form, description_en: e.target.value })}
              />
            </div>
          </div>

          <div className="cms-form-row-3">
            <div className="cms-field">
              <label>Event Date <span className="cms-required">*</span></label>
              <input
                type="date"
                className="cms-input"
                value={form.event_date}
                onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                required
              />
            </div>
            <div className="cms-field">
              <label>Start Time — Optional</label>
              <input
                type="time"
                className="cms-input"
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
              />
            </div>
            <div className="cms-field">
              <label>End Time — Optional</label>
              <input
                type="time"
                className="cms-input"
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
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
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="cms-field">
              <label>Status</label>
              <select
                className="cms-select"
                value={form.event_status}
                onChange={(e) => setForm({ ...form, event_status: e.target.value })}
              >
                <option value="upcoming">Upcoming</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="cms-field">
              <label>Venue / Location</label>
              <input
                className="cms-input"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. School Ground"
              />
            </div>
          </div>

          <div className="cms-field">
            <label>Event Image — Optional</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Choose Image
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImagePick} hidden />
              </label>
              {imagePreview && (
                <div style={{ position: 'relative', display: 'inline-block' }}>
                  <img
                    src={imagePreview}
                    alt="Event preview"
                    style={{ width: 88, height: 58, objectFit: 'cover', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setImageFile(null)
                      setImagePreview('')
                      setForm({ ...form, cover_image: '' })
                    }}
                    style={{
                      position: 'absolute',
                      top: -6,
                      right: -6,
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      border: 0,
                      background: '#dc2626',
                      color: '#fff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                    aria-label="Remove event image"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="cms-modal-footer">
            <button type="button" className="cms-btn cms-btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Update Event' : 'Save Event'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Event"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title_en || deleteTarget?.title_mr}"?`}
        confirmLabel="Delete Event"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  )
}

export default EventsTab
