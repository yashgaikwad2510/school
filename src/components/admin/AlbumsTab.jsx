import React, { useState, useEffect, useMemo } from 'react'
import { FolderPlus, FolderOpen, Edit3, Trash2, Eye, Upload, X, CheckCircle2 } from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import {
  STORAGE_BUCKETS,
  validatePhotoFile,
  buildStoragePath,
  uploadFileWithProgress,
  deleteStorageObject,
  resolveStorageUrls,
  clearSignedUrlCache,
} from '../../lib/storage'
import { Modal, EmptyState, StatusBadge, formatDate } from './AdminUI'
import { findMatchingBundledAlbum } from '../../lib/bundledMedia'

const ALBUM_CATEGORIES = ['Cultural', 'Sports', 'Academic', 'National Days', 'Celebrations', 'School Activities', 'Other']

const EMPTY_ALBUM = {
  title_mr: '',
  title_en: '',
  description_mr: '',
  description_en: '',
  category: 'Cultural',
  cover_image: '',
  is_published: true,
}

const AlbumsTab = ({
  albums = [],
  galleryImages = [],
  mediaAssets = [],
  canEdit,
  isAdmin,
  onRefresh,
  notify,
  autoOpenModal,
  onClearAutoOpen,
}) => {
  const [urlMap, setUrlMap] = useState(new Map())
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_ALBUM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [manageAlbum, setManageAlbum] = useState(null)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)

  const [previewAlbum, setPreviewAlbum] = useState(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (autoOpenModal && canEdit) {
      openCreate()
      onClearAutoOpen?.()
    }
  }, [autoOpenModal, canEdit, onClearAutoOpen])

  const photosByAlbum = useMemo(() => {
    const map = new Map()
    for (const m of mediaAssets) {
      if (m.media_type === 'image' && m.album_id) {
        const list = map.get(m.album_id) || []
        list.push(m)
        map.set(m.album_id, list)
      }
    }
    for (const g of galleryImages) {
      if (g.album_id) {
        const list = map.get(g.album_id) || []
        list.push({
          id: g.id,
          album_id: g.album_id,
          title_mr: g.caption_mr || 'Legacy Photo',
          file_url: g.image_url,
          storage_bucket: STORAGE_BUCKETS.photos,
          isLegacyGalleryImage: true,
        })
        map.set(g.album_id, list)
      }
    }
    return map
  }, [mediaAssets, galleryImages])

  useEffect(() => {
    let active = true
    const paths = [
      ...albums.map((a) => a.cover_image).filter(Boolean),
      ...mediaAssets.filter((m) => m.media_type === 'image' && m.album_id).map((m) => m.file_url),
    ]
    if (paths.length === 0) return undefined
    resolveStorageUrls(STORAGE_BUCKETS.photos, paths).then((map) => {
      if (active) setUrlMap(map)
    })
    return () => {
      active = false
    }
  }, [albums, mediaAssets])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_ALBUM)
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (album) => {
    setEditing(album)
    setForm({
      title_mr: album.title_mr || '',
      title_en: album.title_en || '',
      description_mr: album.description_mr || '',
      description_en: album.description_en || '',
      category: album.category || 'Cultural',
      cover_image: album.cover_image || '',
      is_published: Boolean(album.is_published),
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!canEdit || saving) return
    setFormError('')
    const titleMr = form.title_mr.trim()
    const titleEn = form.title_en.trim() || titleMr
    if (!titleMr) {
      setFormError('Album title (Marathi) is required.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        title_mr: titleMr,
        title_en: titleEn,
        description_mr: form.description_mr.trim(),
        description_en: form.description_en.trim(),
        category: form.category || 'Other',
        cover_image: form.cover_image || null,
        is_published: Boolean(form.is_published),
      }
      if (editing) {
        const { error } = await supabase.from('gallery_albums').update(payload).eq('id', editing.id)
        if (error) throw error
        notify?.('success', 'Album updated successfully.')
      } else {
        const { error } = await supabase.from('gallery_albums').insert([payload])
        if (error) throw error
        notify?.('success', 'Photo album created.')
      }
      setModalOpen(false)
      await onRefresh?.()
    } catch (err) {
      setFormError(err.message || 'Failed to save album.')
    } finally {
      setSaving(false)
    }
  }

  const handleAddPhotosToAlbum = async (album, fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length || !canEdit) return
    setUploadingPhotos(true)
    let uploaded = 0
    try {
      for (const file of files) {
        const err = validatePhotoFile(file)
        if (err) {
          notify?.('error', err)
          continue
        }
        const path = buildStoragePath(album.id, file.name)
        await uploadFileWithProgress({ bucket: STORAGE_BUCKETS.photos, path, file })
        const title = file.name.replace(/\.[^.]+$/, '')
        const { error: dbError } = await supabase.from('media_assets').insert([
          {
            title_mr: title,
            title_en: title,
            media_type: 'image',
            storage_bucket: STORAGE_BUCKETS.photos,
            file_url: path,
            category: album.category || 'Cultural',
            album_id: album.id,
            file_size: file.size,
            mime_type: file.type || 'image/jpeg',
            status: album.is_published ? 'published' : 'draft',
          },
        ])
        if (dbError) {
          await deleteStorageObject(STORAGE_BUCKETS.photos, path).catch(() => {})
          throw dbError
        }
        // Auto-set cover image if album has none yet
        if (!album.cover_image && uploaded === 0) {
          await supabase.from('gallery_albums').update({ cover_image: path }).eq('id', album.id)
        }
        uploaded += 1
      }
      if (uploaded > 0) {
        notify?.('success', `${uploaded} photo(s) added to album.`)
        await onRefresh?.()
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to upload photos to album.')
    } finally {
      setUploadingPhotos(false)
    }
  }

  const handleRemovePhotoFromAlbum = async (photo) => {
    if (!canEdit) return
    try {
      const { error } = await supabase.from('media_assets').update({ album_id: null }).eq('id', photo.id)
      if (error) throw error
      notify?.('info', 'Photo detached from album and kept in Media Library.')
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to remove photo from album.')
    }
  }

  const handleSetCover = async (album, photoPath) => {
    if (!canEdit) return
    try {
      const { error } = await supabase.from('gallery_albums').update({ cover_image: photoPath }).eq('id', album.id)
      if (error) throw error
      notify?.('success', 'Album cover image updated.')
      setManageAlbum((prev) => (prev ? { ...prev, cover_image: photoPath } : prev))
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to update cover image.')
    }
  }

  const handleDeleteAlbum = async (mode) => {
    // mode: 'keep_photos' | 'delete_photos'
    if (!deleteTarget || !isAdmin) return
    setDeleting(true)
    try {
      const albumPhotos = photosByAlbum.get(deleteTarget.id) || []
      if (mode === 'delete_photos') {
        for (const p of albumPhotos) {
          const bucket = p.storage_bucket || STORAGE_BUCKETS.photos
          if (p.file_url && !/^https?:\/\//i.test(p.file_url)) {
            await deleteStorageObject(bucket, p.file_url)
            clearSignedUrlCache(p.file_url)
          }
          await supabase.from('media_assets').delete().eq('id', p.id)
        }
      } else {
        // Retain photos in media library by detaching album_id
        if (albumPhotos.length > 0) {
          await supabase.from('media_assets').update({ album_id: null }).eq('album_id', deleteTarget.id)
        }
      }

      const { error } = await supabase.from('gallery_albums').delete().eq('id', deleteTarget.id)
      if (error) throw error

      notify?.(
        'success',
        mode === 'delete_photos'
          ? 'Album and all associated photos deleted permanently.'
          : 'Album deleted. Photos were kept safely in the Media Library.'
      )
      setDeleteTarget(null)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to delete album.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="cms-card">
      <div className="cms-card-header">
        <div>
          <h2>Photo Albums</h2>
          <p className="cms-card-subtitle">
            Organize school photographs into published gallery albums ({albums.length} albums)
          </p>
        </div>
        {canEdit && (
          <button type="button" className="cms-btn cms-btn-primary" onClick={openCreate}>
            <FolderPlus size={16} /> Create Photo Album
          </button>
        )}
      </div>

      {albums.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No photo albums created yet"
          description="Create an album to group event photographs for the public gallery."
          action={
            canEdit && (
              <button type="button" className="cms-btn cms-btn-primary" onClick={openCreate}>
                <FolderPlus size={16} /> Create Photo Album
              </button>
            )
          }
        />
      ) : (
        <div className="cms-media-grid">
          {albums.map((album) => {
            const albumPhotos = photosByAlbum.get(album.id) || []
            const bundledMatch = albumPhotos.length === 0 ? findMatchingBundledAlbum(album) : null
            const coverUrl =
              (album.cover_image && urlMap.get(album.cover_image)) ||
              (albumPhotos[0] && urlMap.get(albumPhotos[0].file_url)) ||
              bundledMatch?.cover ||
              ''
            const displayCount = albumPhotos.length || bundledMatch?.images?.length || 0
            return (
              <article key={album.id} className="cms-media-card">
                <div className="cms-media-thumb" onClick={() => setPreviewAlbum(album)}>
                  {coverUrl ? (
                    <img src={coverUrl} alt={album.title_mr || album.title_en} loading="lazy" />
                  ) : (
                    <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#64748b' }}>
                      <FolderOpen size={30} />
                    </div>
                  )}
                  <span className="cms-media-overlay-badge">
                    {displayCount} photos{bundledMatch ? ' (bundled)' : ''}
                  </span>
                </div>
                <div className="cms-media-body">
                  <h4 className="cms-media-title" title={album.title_mr || album.title_en}>
                    {album.title_en || album.title_mr}
                  </h4>
                  <div className="cms-media-meta">
                    <span>{album.category || 'Other'} · {formatDate(album.created_at)}</span>
                    <StatusBadge status={album.is_published ? 'published' : 'draft'} />
                  </div>
                  <div className="cms-media-footer">
                    <button
                      type="button"
                      className="cms-btn cms-btn-secondary cms-btn-sm"
                      onClick={() => setManageAlbum(album)}
                    >
                      Manage Photos
                    </button>
                    <div className="cms-row-actions">
                      <button type="button" className="cms-icon-btn" title="Preview album" onClick={() => setPreviewAlbum(album)}>
                        <Eye size={14} />
                      </button>
                      {canEdit && (
                        <button type="button" className="cms-icon-btn" title="Edit album" onClick={() => openEdit(album)}>
                          <Edit3 size={14} />
                        </button>
                      )}
                      {isAdmin && (
                        <button type="button" className="cms-icon-btn danger" title="Delete album" onClick={() => setDeleteTarget(album)}>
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

      {/* Create / Edit Album Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Photo Album' : 'Create Photo Album'}
        size="md"
        onClose={() => !saving && setModalOpen(false)}
      >
        <form className="cms-form" onSubmit={handleSave}>
          {formError && <div className="cms-alert cms-alert-error">{formError}</div>}
          <div className="cms-field">
            <label>Album Title (Marathi) <span className="cms-required">*</span></label>
            <input
              className="cms-input"
              value={form.title_mr}
              onChange={(e) => setForm({ ...form, title_mr: e.target.value })}
              required
            />
          </div>
          <div className="cms-field">
            <label>Album Title (English) — Optional</label>
            <input
              className="cms-input"
              value={form.title_en}
              onChange={(e) => setForm({ ...form, title_en: e.target.value })}
            />
          </div>
          <div className="cms-field">
            <label>Description</label>
            <textarea
              className="cms-textarea"
              value={form.description_en}
              onChange={(e) => setForm({ ...form, description_en: e.target.value })}
              placeholder="Optional album description..."
            />
          </div>
          <div className="cms-form-row">
            <div className="cms-field">
              <label>Category</label>
              <select
                className="cms-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {ALBUM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="cms-field">
              <label>Visibility Status</label>
              <select
                className="cms-select"
                value={form.is_published ? 'published' : 'draft'}
                onChange={(e) => setForm({ ...form, is_published: e.target.value === 'published' })}
              >
                <option value="published">Published</option>
                <option value="draft">Unpublished (Draft)</option>
              </select>
            </div>
          </div>
          <div className="cms-modal-footer">
            <button type="button" className="cms-btn cms-btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Update Album' : 'Create Album'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manage Album Photos Modal */}
      <Modal
        open={Boolean(manageAlbum)}
        title={manageAlbum ? `Manage Photos: ${manageAlbum.title_en || manageAlbum.title_mr}` : ''}
        subtitle="Upload new photos, choose the cover image, or detach photos back to the Media Library"
        size="lg"
        onClose={() => !uploadingPhotos && setManageAlbum(null)}
      >
        {manageAlbum && (() => {
          const list = photosByAlbum.get(manageAlbum.id) || []
          return (
            <div className="cms-form">
              {canEdit && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.84rem', color: '#64748b' }}>
                    {list.length} photo(s) in this album
                  </span>
                  <label className="cms-btn cms-btn-primary cms-btn-sm" style={{ cursor: 'pointer' }}>
                    <Upload size={14} /> {uploadingPhotos ? 'Uploading...' : 'Add Photos to Album'}
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        handleAddPhotosToAlbum(manageAlbum, e.target.files)
                        e.target.value = ''
                      }}
                      hidden
                      disabled={uploadingPhotos}
                    />
                  </label>
                </div>
              )}
              {list.length === 0 ? (
                <EmptyState icon={FolderOpen} title="No photos in this album" description="Add multiple photos above to populate this album." />
              ) : (
                <div className="cms-album-photo-grid">
                  {list.map((p) => {
                    const isCover = manageAlbum.cover_image === p.file_url
                    return (
                      <div key={p.id} className="cms-album-photo-tile">
                        <img src={urlMap.get(p.file_url) || ''} alt={p.title_mr || 'Photo'} />
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              className="tile-remove"
                              title="Remove photo from album (keeps in Media Library)"
                              onClick={() => handleRemovePhotoFromAlbum(p)}
                            >
                              <X size={13} />
                            </button>
                            <button
                              type="button"
                              className="tile-cover"
                              onClick={() => handleSetCover(manageAlbum, p.file_url)}
                            >
                              {isCover ? (
                                <><CheckCircle2 size={11} style={{ verticalAlign: '-1px', marginRight: 2 }} /> Cover</>
                              ) : (
                                'Set Cover'
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })()}
      </Modal>

      {/* Preview Album Modal */}
      <Modal
        open={Boolean(previewAlbum)}
        title={previewAlbum?.title_en || previewAlbum?.title_mr || 'Album Preview'}
        subtitle={previewAlbum ? `${previewAlbum.category || 'Other'} · ${previewAlbum.is_published ? 'Published' : 'Draft'}` : ''}
        size="lg"
        onClose={() => setPreviewAlbum(null)}
      >
        {previewAlbum && (() => {
          const list = photosByAlbum.get(previewAlbum.id) || []
          const bundledMatch = list.length === 0 ? findMatchingBundledAlbum(previewAlbum) : null
          if (list.length === 0 && bundledMatch) {
            return (
              <div>
                <p style={{ margin: '0 0 0.75rem', fontSize: '0.82rem', color: '#475569' }}>
                  Showing {bundledMatch.images.length} existing bundled photo(s) matching this album.
                </p>
                <div className="cms-media-grid">
                  {bundledMatch.images.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={bundledMatch.title}
                      style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', borderRadius: 8 }}
                    />
                  ))}
                </div>
              </div>
            )
          }
          if (list.length === 0) {
            return <EmptyState icon={FolderOpen} title="No photos in this album yet" />
          }
          return (
            <div className="cms-media-grid">
              {list.map((p) => (
                <img
                  key={p.id}
                  src={urlMap.get(p.file_url) || ''}
                  alt={p.title_mr || 'Photo'}
                  style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', borderRadius: 8 }}
                />
              ))}
            </div>
          )
        })()}
      </Modal>

      {/* Delete Album Modal with 2 Explicit Choices */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Photo Album"
        subtitle={deleteTarget ? `Choose how to handle photos inside "${deleteTarget.title_en || deleteTarget.title_mr}"` : ''}
        size="sm"
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        <div className="cms-form">
          <p style={{ margin: 0, fontSize: '0.88rem', color: '#334155' }}>
            This album contains <strong>{(photosByAlbum.get(deleteTarget?.id) || []).length}</strong> photo(s).
            Please choose one of the options below:
          </p>
          <button
            type="button"
            className="cms-btn cms-btn-secondary"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            disabled={deleting}
            onClick={() => handleDeleteAlbum('keep_photos')}
          >
            1. Delete album only (keep photos in Media Library)
          </button>
          <button
            type="button"
            className="cms-btn cms-btn-danger"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            disabled={deleting}
            onClick={() => handleDeleteAlbum('delete_photos')}
          >
            2. Delete album and all its photos permanently
          </button>
          <div className="cms-modal-footer">
            <button
              type="button"
              className="cms-btn cms-btn-secondary"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    </section>
  )
}

export default AlbumsTab
