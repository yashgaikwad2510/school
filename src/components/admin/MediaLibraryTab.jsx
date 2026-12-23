import React, { useState, useEffect, useMemo, useRef } from 'react'
import { Upload, Trash2, Edit3, Eye, X, Image as ImageIcon, AlertCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import {
  STORAGE_BUCKETS,
  validatePhotoFile,
  buildStoragePath,
  uploadFileWithProgress,
  deleteStorageObject,
  resolveStorageUrls,
  clearSignedUrlCache,
  formatBytes,
} from '../../lib/storage'
import {
  Modal,
  ConfirmDialog,
  EmptyState,
  SearchInput,
  ProgressBar,
  StatusBadge,
  formatDate,
} from './AdminUI'
import { bundledPhotoAlbums, bundledPhotoCount } from '../../lib/bundledMedia'

const PHOTO_CATEGORIES = ['Cultural', 'Sports', 'Academic', 'National Days', 'Celebrations', 'Campus', 'Other']

const MediaLibraryTab = ({
  mediaAssets = [],
  galleryImages = [],
  albums = [],
  canEdit,
  isAdmin,
  onRefresh,
  notify,
  autoOpenModal,
  onClearAutoOpen,
}) => {
  const photos = useMemo(() => {
    const maPhotos = mediaAssets.filter((m) => m.media_type === 'image')
    const legacyPhotos = galleryImages.map((g) => ({
      id: g.id,
      title_mr: g.caption_mr || 'Legacy Gallery Photo',
      title_en: g.caption_en || g.caption_mr || 'Legacy Gallery Photo',
      category: 'Cultural',
      album_id: g.album_id,
      file_url: g.image_url,
      storage_bucket: STORAGE_BUCKETS.photos,
      status: g.is_published ? 'published' : 'draft',
      created_at: g.created_at,
      media_type: 'image',
      isLegacyGalleryImage: true,
    }))
    return [...maPhotos, ...legacyPhotos]
  }, [mediaAssets, galleryImages])

  const [urlMap, setUrlMap] = useState(new Map())
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [queue, setQueue] = useState([]) // [{ id, file, preview, name, size }]
  const [uploadMeta, setUploadMeta] = useState({
    title_mr: '',
    title_en: '',
    category: 'Cultural',
    album_id: '',
    status: 'published',
  })
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0, pct: 0, label: '' })
  const [uploadError, setUploadError] = useState('')
  const abortRef = useRef(null)
  const fileInputRef = useRef(null)

  // Edit / preview / delete
  const [previewItem, setPreviewItem] = useState(null)
  const [editItem, setEditItem] = useState(null)
  const [editForm, setEditForm] = useState({ title_mr: '', title_en: '', category: 'Cultural', album_id: '', status: 'published' })
  const [savingEdit, setSavingEdit] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (autoOpenModal && canEdit) {
      openUploadModal()
      onClearAutoOpen?.()
    }
  }, [autoOpenModal, canEdit, onClearAutoOpen])

  useEffect(() => {
    let active = true
    const paths = photos.map((p) => p.file_url).filter(Boolean)
    if (paths.length === 0) return undefined
    resolveStorageUrls(STORAGE_BUCKETS.photos, paths).then((map) => {
      if (active) setUrlMap(map)
    })
    return () => {
      active = false
    }
  }, [photos])

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      queue.forEach((item) => URL.revokeObjectURL(item.preview))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const openUploadModal = () => {
    setUploadError('')
    setUploadProgress({ current: 0, total: 0, pct: 0, label: '' })
    setUploadOpen(true)
  }

  const closeUploadModal = () => {
    if (uploading) return
    queue.forEach((item) => URL.revokeObjectURL(item.preview))
    setQueue([])
    setUploadError('')
    setUploadMeta({ title_mr: '', title_en: '', category: 'Cultural', album_id: '', status: 'published' })
    setUploadOpen(false)
  }

  const addFilesToQueue = (fileList) => {
    const incoming = Array.from(fileList || [])
    if (!incoming.length) return
    const errors = []
    const next = []

    setQueue((prev) => {
      const existingKeys = new Set(prev.map((p) => `${p.file.name}::${p.file.size}::${p.file.lastModified}`))
      for (const file of incoming) {
        const err = validatePhotoFile(file)
        if (err) {
          errors.push(err)
          continue
        }
        const key = `${file.name}::${file.size}::${file.lastModified}`
        if (existingKeys.has(key)) {
          errors.push(`${file.name}: Already selected (duplicate skipped).`)
          continue
        }
        existingKeys.add(key)
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          name: file.name,
          size: file.size,
          preview: URL.createObjectURL(file),
        })
      }
      if (errors.length > 0) setUploadError(errors.join(' '))
      else setUploadError('')
      return [...prev, ...next]
    })
  }

  const removeQueueItem = (id) => {
    setQueue((prev) => {
      const target = prev.find((item) => item.id === id)
      if (target) URL.revokeObjectURL(target.preview)
      return prev.filter((item) => item.id !== id)
    })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const clearQueue = () => {
    queue.forEach((item) => URL.revokeObjectURL(item.preview))
    setQueue([])
    setUploadError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleUploadSubmit = async (e) => {
    e.preventDefault()
    if (!canEdit || uploading) return
    setUploadError('')

    if (queue.length === 0) {
      setUploadError('Please select at least one photo to upload.')
      return
    }

    setUploading(true)
    const controller = new AbortController()
    abortRef.current = controller

    let succeeded = 0
    const failed = []

    try {
      for (let i = 0; i < queue.length; i += 1) {
        if (controller.signal.aborted) break
        const item = queue[i]
        setUploadProgress({
          current: i + 1,
          total: queue.length,
          pct: 0,
          label: `Uploading ${i + 1} of ${queue.length}: ${item.name}`,
        })

        const prefix = uploadMeta.album_id ? uploadMeta.album_id : 'library'
        const storagePath = buildStoragePath(prefix, item.file.name)

        try {
          await uploadFileWithProgress({
            bucket: STORAGE_BUCKETS.photos,
            path: storagePath,
            file: item.file,
            signal: controller.signal,
            onProgress: (pct) => {
              setUploadProgress({
                current: i + 1,
                total: queue.length,
                pct,
                label: `Uploading ${i + 1} of ${queue.length}: ${item.name}`,
              })
            },
          })

          const titleFallback = item.name.replace(/\.[^.]+$/, '')
          const { error: dbError } = await supabase.from('media_assets').insert([
            {
              title_mr: uploadMeta.title_mr.trim() || titleFallback,
              title_en: uploadMeta.title_en.trim() || uploadMeta.title_mr.trim() || titleFallback,
              media_type: 'image',
              storage_bucket: STORAGE_BUCKETS.photos,
              file_url: storagePath,
              category: uploadMeta.category || 'Cultural',
              album_id: uploadMeta.album_id || null,
              file_size: item.file.size,
              mime_type: item.file.type || 'image/jpeg',
              status: uploadMeta.status || 'published',
            },
          ])

          if (dbError) {
            // Roll back storage object so we don't leave orphaned files
            try {
              await deleteStorageObject(STORAGE_BUCKETS.photos, storagePath)
            } catch {
              // ignore cleanup failure
            }
            throw dbError
          }

          succeeded += 1
          // Remove uploaded item from queue immediately so retries won't duplicate it
          setQueue((prev) => {
            URL.revokeObjectURL(item.preview)
            return prev.filter((q) => q.id !== item.id)
          })
        } catch (err) {
          if (err?.name === 'AbortError') break
          failed.push(`${item.name}: ${err.message || 'Upload failed'}`)
        }
      }

      if (succeeded > 0) {
        await onRefresh?.()
      }

      if (failed.length === 0 && succeeded > 0) {
        notify?.('success', `${succeeded} photo(s) uploaded to the Media Library.`)
        setUploadOpen(false)
        setUploadMeta({ title_mr: '', title_en: '', category: 'Cultural', album_id: '', status: 'published' })
      } else if (failed.length > 0) {
        setUploadError(
          `Uploaded ${succeeded} photo(s). ${failed.length} failed: ${failed.join(' | ')}`
        )
      }
    } finally {
      setUploading(false)
      abortRef.current = null
      setUploadProgress({ current: 0, total: 0, pct: 0, label: '' })
    }
  }

  const openEdit = (photo) => {
    setEditItem(photo)
    setEditForm({
      title_mr: photo.title_mr || '',
      title_en: photo.title_en || '',
      category: photo.category || 'Cultural',
      album_id: photo.album_id || '',
      status: photo.status || 'published',
    })
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!editItem || !canEdit) return
    setSavingEdit(true)
    try {
      const { error } = await supabase
        .from('media_assets')
        .update({
          title_mr: editForm.title_mr.trim(),
          title_en: editForm.title_en.trim() || editForm.title_mr.trim(),
          category: editForm.category,
          album_id: editForm.album_id || null,
          status: editForm.status,
        })
        .eq('id', editItem.id)
      if (error) throw error
      notify?.('success', 'Photo details updated.')
      setEditItem(null)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to update photo.')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canEdit) return
    setDeleting(true)
    try {
      const bucket = deleteTarget.storage_bucket || STORAGE_BUCKETS.photos
      // Delete from Storage FIRST so we don't delete DB record if storage deletion fails
      if (deleteTarget.file_url && !/^https?:\/\//i.test(deleteTarget.file_url)) {
        await deleteStorageObject(bucket, deleteTarget.file_url)
        clearSignedUrlCache(deleteTarget.file_url)
      }
      const targetTable = deleteTarget.isLegacyGalleryImage ? 'gallery_images' : 'media_assets'
      const { error: dbError } = await supabase
        .from(targetTable)
        .delete()
        .eq('id', deleteTarget.id)
      if (dbError) throw dbError

      notify?.('success', 'Photo permanently deleted from storage and database.')
      setDeleteTarget(null)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to delete photo.')
    } finally {
      setDeleting(false)
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return photos.filter((p) => {
      if (categoryFilter !== 'All' && (p.category || 'Other') !== categoryFilter) return false
      if (q) {
        const hay = `${p.title_mr || ''} ${p.title_en || ''} ${p.category || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [photos, search, categoryFilter])

  return (
    <section className="cms-card">
      <div className="cms-card-header">
        <div>
          <h2>Media Library</h2>
          <p className="cms-card-subtitle">
            Uploaded photos: {photos.length} · Existing bundled school photos: {bundledPhotoCount}
          </p>
        </div>
        {canEdit && (
          <button type="button" className="cms-btn cms-btn-primary" onClick={openUploadModal}>
            <Upload size={16} /> Upload Photos
          </button>
        )}
      </div>

      <div className="cms-toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder="Search photos..." />
        <select
          className="cms-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="All">All Categories</option>
          {PHOTO_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title="No photos uploaded yet"
          description="Upload school photographs to Supabase Storage so they appear in the gallery."
          action={
            canEdit && (
              <button type="button" className="cms-btn cms-btn-primary" onClick={openUploadModal}>
                <Upload size={16} /> Upload Photos
              </button>
            )
          }
        />
      ) : (
        <div className="cms-media-grid">
          {filtered.map((photo) => {
            const imgUrl = urlMap.get(photo.file_url) || ''
            return (
              <article key={photo.id} className="cms-media-card">
                <div className="cms-media-thumb" onClick={() => setPreviewItem({ ...photo, resolvedUrl: imgUrl })}>
                  {imgUrl ? (
                    <img src={imgUrl} alt={photo.title_mr || photo.title_en || 'Photo'} loading="lazy" />
                  ) : (
                    <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#64748b' }}>
                      <ImageIcon size={28} />
                    </div>
                  )}
                  <span className="cms-media-overlay-badge">{photo.category || 'Other'}</span>
                </div>
                <div className="cms-media-body">
                  <h4 className="cms-media-title" title={photo.title_mr || photo.title_en}>
                    {photo.title_mr || photo.title_en || 'Untitled Photo'}
                  </h4>
                  <div className="cms-media-meta">
                    <span>{formatDate(photo.created_at)}</span>
                    <StatusBadge status={photo.status} />
                  </div>
                  <div className="cms-media-footer">
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {photo.file_size ? formatBytes(photo.file_size) : ''}
                    </span>
                    <div className="cms-row-actions">
                      <button
                        type="button"
                        className="cms-icon-btn"
                        title="Preview photo"
                        onClick={() => setPreviewItem({ ...photo, resolvedUrl: imgUrl })}
                      >
                        <Eye size={14} />
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          className="cms-icon-btn"
                          title="Edit photo"
                          onClick={() => openEdit(photo)}
                        >
                          <Edit3 size={14} />
                        </button>
                      )}
                      {(isAdmin || canEdit) && (
                        <button
                          type="button"
                          className="cms-icon-btn danger"
                          title="Delete photo"
                          onClick={() => setDeleteTarget(photo)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Existing Bundled School Photos (read-only preview) */}
      {bundledPhotoAlbums.length > 0 && (
        <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid #e2e8f0' }}>
          <div style={{ marginBottom: '0.75rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.98rem', color: '#0c2340' }}>
              Existing Bundled School Photos ({bundledPhotoCount})
            </h3>
            <p className="cms-card-subtitle">
              Original activity photos stored in the project repository and shown on the public gallery (read-only).
            </p>
          </div>
          <div className="cms-media-grid">
            {bundledPhotoAlbums.map((ev) => (
              <article key={ev.id} className="cms-media-card">
                <div
                  className="cms-media-thumb"
                  onClick={() =>
                    setPreviewItem({
                      title_mr: ev.title,
                      title_en: ev.title,
                      category: ev.category,
                      resolvedUrl: ev.cover,
                    })
                  }
                >
                  <img src={ev.cover} alt={ev.title} loading="lazy" />
                  <span className="cms-media-overlay-badge">{ev.images.length} photos</span>
                </div>
                <div className="cms-media-body">
                  <h4 className="cms-media-title" title={ev.title}>{ev.title}</h4>
                  <div className="cms-media-meta">
                    <span>{ev.category}</span>
                    <span className="cms-badge cms-badge-info">Bundled</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Upload Photos Modal */}
      <Modal
        open={uploadOpen}
        title="Upload Photos"
        subtitle="Select multiple JPEG, JPG, PNG, or WEBP files (max 10 MB per photo)"
        size="lg"
        onClose={closeUploadModal}
      >
        <form className="cms-form" onSubmit={handleUploadSubmit}>
          {uploadError && (
            <div className="cms-alert cms-alert-error">
              <AlertCircle size={16} />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Photo Title (Marathi)</label>
              <input
                className="cms-input"
                value={uploadMeta.title_mr}
                onChange={(e) => setUploadMeta({ ...uploadMeta, title_mr: e.target.value })}
                placeholder="Optional (defaults to filename)"
                disabled={uploading}
              />
            </div>
            <div className="cms-field">
              <label>Photo Title (English) — Optional</label>
              <input
                className="cms-input"
                value={uploadMeta.title_en}
                onChange={(e) => setUploadMeta({ ...uploadMeta, title_en: e.target.value })}
                placeholder="Optional English title"
                disabled={uploading}
              />
            </div>
          </div>

          <div className="cms-form-row-3">
            <div className="cms-field">
              <label>Category</label>
              <select
                className="cms-select"
                value={uploadMeta.category}
                onChange={(e) => setUploadMeta({ ...uploadMeta, category: e.target.value })}
                disabled={uploading}
              >
                {PHOTO_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="cms-field">
              <label>Assign to Album — Optional</label>
              <select
                className="cms-select"
                value={uploadMeta.album_id}
                onChange={(e) => setUploadMeta({ ...uploadMeta, album_id: e.target.value })}
                disabled={uploading}
              >
                <option value="">No album (Standalone)</option>
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>{a.title_en || a.title_mr}</option>
                ))}
              </select>
            </div>
            <div className="cms-field">
              <label>Status</label>
              <select
                className="cms-select"
                value={uploadMeta.status}
                onChange={(e) => setUploadMeta({ ...uploadMeta, status: e.target.value })}
                disabled={uploading}
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          <div
            className={`cms-dropzone ${dragging ? 'dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              if (!uploading) addFilesToQueue(e.dataTransfer.files)
            }}
          >
            <Upload size={28} />
            <p>Drag and drop photos here, or click to browse</p>
            <span>JPEG, JPG, PNG, WEBP — maximum 10 MB per photo</span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                addFilesToQueue(e.target.files)
                e.target.value = ''
              }}
              disabled={uploading}
            />
          </div>

          {queue.length > 0 && (
            <div className="cms-form" style={{ gap: '0.5rem' }}>
              <div className="cms-queue-header">
                <span>Selected Photos ({queue.length})</span>
                <button
                  type="button"
                  className="cms-btn cms-btn-danger-outline cms-btn-sm"
                  onClick={clearQueue}
                  disabled={uploading}
                >
                  Clear All
                </button>
              </div>
              <div className="cms-upload-queue">
                {queue.map((item) => (
                  <div key={item.id} className="cms-queue-item">
                    <img src={item.preview} alt={item.name} className="cms-queue-thumb" />
                    <div className="cms-queue-info">
                      <div className="cms-queue-name" title={item.name}>{item.name}</div>
                      <div className="cms-queue-size">{formatBytes(item.size)}</div>
                    </div>
                    <button
                      type="button"
                      className="cms-btn cms-btn-danger-outline cms-btn-sm"
                      onClick={() => removeQueueItem(item.id)}
                      disabled={uploading}
                    >
                      <X size={13} /> Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {uploading && (
            <ProgressBar value={uploadProgress.pct} label={uploadProgress.label} />
          )}

          <div className="cms-modal-footer">
            {uploading ? (
              <button
                type="button"
                className="cms-btn cms-btn-danger-outline"
                onClick={() => abortRef.current?.abort()}
              >
                Cancel Upload
              </button>
            ) : (
              <button type="button" className="cms-btn cms-btn-secondary" onClick={closeUploadModal}>
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="cms-btn cms-btn-primary"
              disabled={uploading || queue.length === 0}
            >
              {uploading ? 'Uploading...' : `Upload ${queue.length > 0 ? `(${queue.length})` : 'Photos'}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Photo Modal */}
      <Modal
        open={Boolean(editItem)}
        title="Edit Photo Details"
        size="md"
        onClose={() => !savingEdit && setEditItem(null)}
      >
        <form className="cms-form" onSubmit={handleSaveEdit}>
          <div className="cms-field">
            <label>Title (Marathi)</label>
            <input
              className="cms-input"
              value={editForm.title_mr}
              onChange={(e) => setEditForm({ ...editForm, title_mr: e.target.value })}
              required
            />
          </div>
          <div className="cms-field">
            <label>Title (English)</label>
            <input
              className="cms-input"
              value={editForm.title_en}
              onChange={(e) => setEditForm({ ...editForm, title_en: e.target.value })}
            />
          </div>
          <div className="cms-form-row">
            <div className="cms-field">
              <label>Category</label>
              <select
                className="cms-select"
                value={editForm.category}
                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
              >
                {PHOTO_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="cms-field">
              <label>Album</label>
              <select
                className="cms-select"
                value={editForm.album_id}
                onChange={(e) => setEditForm({ ...editForm, album_id: e.target.value })}
              >
                <option value="">Standalone (No Album)</option>
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>{a.title_en || a.title_mr}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="cms-field">
            <label>Status</label>
            <select
              className="cms-select"
              value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
            >
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="cms-modal-footer">
            <button type="button" className="cms-btn cms-btn-secondary" onClick={() => setEditItem(null)}>Cancel</button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Photo Modal */}
      <Modal
        open={Boolean(previewItem)}
        title={previewItem?.title_mr || previewItem?.title_en || 'Photo Preview'}
        subtitle={previewItem ? `${previewItem.category || 'Other'} · ${formatDate(previewItem.created_at)}` : ''}
        size="lg"
        onClose={() => setPreviewItem(null)}
      >
        {previewItem?.resolvedUrl ? (
          <img
            src={previewItem.resolvedUrl}
            alt={previewItem.title_mr || previewItem.title_en}
            style={{ width: '100%', maxHeight: '68vh', objectFit: 'contain', borderRadius: 8, background: '#0f172a' }}
          />
        ) : (
          <p style={{ color: '#64748b' }}>Unable to load image preview.</p>
        )}
      </Modal>

      {/* Permanent Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Photo"
        message="Are you sure you want to permanently delete this photo?"
        confirmLabel="Delete Permanently"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  )
}

export default MediaLibraryTab
