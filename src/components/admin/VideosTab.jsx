import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Video,
  Upload,
  Play,
  Edit3,
  Trash2,
  Link2,
  AlertCircle,
  X,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  Download,
  Image as ImageIcon,
} from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import {
  STORAGE_BUCKETS,
  VIDEO_MAX_BYTES,
  validateVideoFile,
  validatePhotoFile,
  sanitizeFileName,
  buildStoragePath,
  uploadFileWithProgress,
  deleteStorageObject,
  resolveStorageUrls,
  clearSignedUrlCache,
  extractYouTubeId,
  getYouTubeThumbnail,
  getYouTubeEmbedUrl,
  formatBytes,
} from '../../lib/storage'
import {
  Modal,
  ConfirmDialog,
  EmptyState,
  StatusBadge,
  ProgressBar,
  SearchInput,
  formatDate,
} from './AdminUI'
import { bundledVideos } from '../../lib/bundledMedia'

const VIDEO_CATEGORIES = [
  'Cultural',
  'Educational',
  'Sports',
  'National Days',
  'School Activities',
  'Other',
]

function getBundledTagName(tags = []) {
  if (!Array.isArray(tags)) return null
  for (const t of tags) {
    if (typeof t === 'string' && t.startsWith('bundled:')) return t.slice('bundled:'.length)
  }
  return null
}

function isDeletedBundledTombstone(row) {
  return Array.isArray(row?.tags) && row.tags.some((t) => String(t).startsWith('bundled_deleted:'))
}

function getDeletedBundledNames(rows = []) {
  const set = new Set()
  for (const r of rows) {
    if (!Array.isArray(r.tags)) continue
    for (const t of r.tags) {
      if (typeof t === 'string' && t.startsWith('bundled_deleted:')) {
        set.add(t.slice('bundled_deleted:'.length))
      }
    }
  }
  return set
}

const VideosTab = ({
  mediaAssets = [],
  canEdit,
  onRefresh,
  notify,
  autoOpenModal,
  onClearAutoOpen,
}) => {
  const rawVideos = useMemo(
    () => mediaAssets.filter((m) => m.media_type === 'video' || m.media_type === 'youtube'),
    [mediaAssets]
  )

  const deletedBundledNames = useMemo(() => getDeletedBundledNames(rawVideos), [rawVideos])

  const migratedBundledNames = useMemo(() => {
    const set = new Set(deletedBundledNames)
    for (const v of rawVideos) {
      const name = getBundledTagName(v.tags)
      if (name) set.add(name)
    }
    return set
  }, [rawVideos, deletedBundledNames])

  // Active Supabase videos (exclude tombstones)
  const dbVideos = useMemo(
    () => rawVideos.filter((v) => !isDeletedBundledTombstone(v)),
    [rawVideos]
  )

  // Any bundled videos not yet imported or deleted
  const pendingBundledVideos = useMemo(
    () => bundledVideos.filter((bv) => !migratedBundledNames.has(bv.fileName)),
    [migratedBundledNames]
  )

  // Combined unified list so ALL videos (Supabase + unimported bundled) have full controls
  const allVideos = useMemo(() => {
    const fromDb = dbVideos.map((v) => ({ ...v, isBundledVirtual: false }))
    const fromBundled = pendingBundledVideos.map((bv, idx) => ({
      id: bv.id,
      title_mr: bv.title,
      title_en: bv.title,
      description_mr: '',
      description_en: '',
      category: bv.category || 'School Activities',
      media_type: 'video',
      file_url: bv.videoUrl,
      thumbnail_url: '',
      status: 'published',
      display_order: 100 + idx,
      created_at: null,
      file_size: 0,
      tags: [`bundled:${bv.fileName}`],
      isBundledVirtual: true,
      bundledSource: bv,
    }))
    return [...fromDb, ...fromBundled]
  }, [dbVideos, pendingBundledVideos])

  const [urlMap, setUrlMap] = useState(new Map())
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [sortBy, setSortBy] = useState('order') // 'order' | 'newest' | 'oldest'
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'list'

  // Migration state
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState({ label: '', pct: 0 })

  // Add video modal
  const [addOpen, setAddOpen] = useState(false)
  const [sourceType, setSourceType] = useState('upload') // 'upload' | 'youtube'
  const [form, setForm] = useState({
    title_mr: '',
    title_en: '',
    description_mr: '',
    description_en: '',
    category: 'Cultural',
    youtube_url: '',
    status: 'published',
    display_order: 0,
  })
  const [videoFile, setVideoFile] = useState(null)
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('')
  const [addThumbFile, setAddThumbFile] = useState(null)
  const [addThumbPreview, setAddThumbPreview] = useState('')
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [formError, setFormError] = useState('')
  const abortRef = useRef(null)

  // Play / Edit / Delete
  const [playing, setPlaying] = useState(null)
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({
    title_mr: '',
    title_en: '',
    description_mr: '',
    description_en: '',
    category: 'Cultural',
    status: 'published',
    display_order: 0,
    thumbnail_url: '',
  })
  const [editThumbFile, setEditThumbFile] = useState(null)
  const [editThumbPreview, setEditThumbPreview] = useState('')
  const [replaceVideoFile, setReplaceVideoFile] = useState(null)
  const [replaceVideoPreview, setReplaceVideoPreview] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [editProgress, setEditProgress] = useState({ label: '', pct: 0 })
  const [editError, setEditError] = useState('')
  const editAbortRef = useRef(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (autoOpenModal && canEdit) {
      setSourceType('upload')
      setAddOpen(true)
      onClearAutoOpen?.()
    }
  }, [autoOpenModal, canEdit, onClearAutoOpen])

  useEffect(() => {
    let active = true
    const paths = dbVideos
      .filter((v) => v.media_type === 'video' && v.file_url && !/^https?:/i.test(v.file_url))
      .map((v) => v.file_url)
    if (paths.length === 0) return undefined
    resolveStorageUrls(STORAGE_BUCKETS.videos, paths).then((map) => {
      if (active) setUrlMap(map)
    })
    return () => {
      active = false
    }
  }, [dbVideos])

  // Import a single bundled MP4 into school-videos + media_assets (idempotent, never duplicates)
  const importOneBundledVideo = async (bv, orderIndex = 0, onPct) => {
    // Check if already imported in DB (safety against duplicates)
    const tag = `bundled:${bv.fileName}`
    const existing = rawVideos.find((r) => Array.isArray(r.tags) && r.tags.includes(tag))
    if (existing) return existing

    const response = await fetch(bv.videoUrl)
    if (!response.ok) {
      throw new Error(`Could not read bundled video ${bv.fileName} (HTTP ${response.status})`)
    }
    const blob = await response.blob()
    const file = new File([blob], bv.fileName, { type: 'video/mp4' })
    const storagePath = `bundled/${sanitizeFileName(bv.fileName)}`

    // Upload to Supabase Storage (upsert true so re-running never fails with duplicate object)
    await uploadFileWithProgress({
      bucket: STORAGE_BUCKETS.videos,
      path: storagePath,
      file,
      upsert: true,
      onProgress: onPct,
    })

    const { data, error } = await supabase
      .from('media_assets')
      .insert([
        {
          title_mr: bv.title,
          title_en: bv.title,
          description_mr: '',
          description_en: '',
          media_type: 'video',
          storage_bucket: STORAGE_BUCKETS.videos,
          file_url: storagePath,
          category: bv.category || 'School Activities',
          tags: [tag],
          file_size: file.size,
          mime_type: 'video/mp4',
          status: 'published',
          display_order: orderIndex,
        },
      ])
      .select()
      .single()

    if (error) throw error
    return data
  }

  const handleImportAllBundled = async () => {
    if (!canEdit || importing || pendingBundledVideos.length === 0) return
    setImporting(true)
    let done = 0
    try {
      for (let i = 0; i < pendingBundledVideos.length; i += 1) {
        const bv = pendingBundledVideos[i]
        setImportProgress({
          label: `Importing ${i + 1} of ${pendingBundledVideos.length}: ${bv.title}`,
          pct: 0,
        })
        await importOneBundledVideo(bv, dbVideos.length + i + 1, (pct) => {
          setImportProgress({
            label: `Importing ${i + 1} of ${pendingBundledVideos.length}: ${bv.title}`,
            pct,
          })
        })
        done += 1
      }
      await onRefresh?.()
      notify?.('success', `${done} existing video(s) imported into Supabase Storage and ready for full management.`)
    } catch (err) {
      notify?.('error', err.message || 'Failed to import bundled videos.')
      if (done > 0) await onRefresh?.()
    } finally {
      setImporting(false)
      setImportProgress({ label: '', pct: 0 })
    }
  }

  const openAdd = (initialMethod = 'upload') => {
    setSourceType(initialMethod)
    setForm({
      title_mr: '',
      title_en: '',
      description_mr: '',
      description_en: '',
      category: 'Cultural',
      youtube_url: '',
      status: 'published',
      display_order: allVideos.length + 1,
    })
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl)
    if (addThumbPreview) URL.revokeObjectURL(addThumbPreview)
    setVideoFile(null)
    setVideoPreviewUrl('')
    setAddThumbFile(null)
    setAddThumbPreview('')
    setFormError('')
    setProgress(0)
    setAddOpen(true)
  }

  const closeAdd = () => {
    if (uploading) return
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl)
    if (addThumbPreview) URL.revokeObjectURL(addThumbPreview)
    setVideoFile(null)
    setVideoPreviewUrl('')
    setAddThumbFile(null)
    setAddThumbPreview('')
    setFormError('')
    setAddOpen(false)
  }

  const uploadThumbnailImage = async (file) => {
    const err = validatePhotoFile(file)
    if (err) throw new Error(err)
    const path = buildStoragePath('video-thumbnails', file.name)
    const uploaded = await uploadFileWithProgress({
      bucket: STORAGE_BUCKETS.attachments, // public bucket -> instant HTTPS thumbnail URL
      path,
      file,
    })
    return uploaded.publicUrl || path
  }

  const handleSubmitAdd = async (e) => {
    e.preventDefault()
    if (!canEdit || uploading) return
    setFormError('')

    const titleMr = form.title_mr.trim()
    if (!titleMr) {
      setFormError('Video title (Marathi) is required.')
      return
    }
    const titleEn = form.title_en.trim() || titleMr
    setUploading(true)
    setProgress(0)

    try {
      let thumbUrl = ''
      if (addThumbFile) {
        thumbUrl = await uploadThumbnailImage(addThumbFile)
      }

      if (sourceType === 'upload') {
        if (!videoFile) {
          setFormError('Please select a video file (MP4, WEBM, or MOV).')
          setUploading(false)
          return
        }

        const controller = new AbortController()
        abortRef.current = controller
        const storagePath = buildStoragePath('videos', videoFile.name)

        await uploadFileWithProgress({
          bucket: STORAGE_BUCKETS.videos,
          path: storagePath,
          file: videoFile,
          signal: controller.signal,
          onProgress: (pct) => setProgress(pct),
        })

        const { error: dbError } = await supabase.from('media_assets').insert([
          {
            title_mr: titleMr,
            title_en: titleEn,
            description_mr: form.description_mr.trim(),
            description_en: form.description_en.trim(),
            media_type: 'video',
            storage_bucket: STORAGE_BUCKETS.videos,
            file_url: storagePath,
            thumbnail_url: thumbUrl || null,
            category: form.category || 'Cultural',
            file_size: videoFile.size,
            mime_type: videoFile.type || 'video/mp4',
            status: form.status || 'published',
            display_order: Number(form.display_order) || 0,
          },
        ])

        if (dbError) {
          await deleteStorageObject(STORAGE_BUCKETS.videos, storagePath).catch(() => {})
          throw dbError
        }
        notify?.('success', 'Video uploaded to Supabase Storage.')
      } else {
        const videoId = extractYouTubeId(form.youtube_url)
        if (!videoId) {
          setFormError('Please enter a valid YouTube URL.')
          setUploading(false)
          return
        }
        const { error: dbError } = await supabase.from('media_assets').insert([
          {
            title_mr: titleMr,
            title_en: titleEn,
            description_mr: form.description_mr.trim(),
            description_en: form.description_en.trim(),
            media_type: 'youtube',
            storage_bucket: null,
            file_url: form.youtube_url.trim(),
            thumbnail_url: thumbUrl || getYouTubeThumbnail(videoId),
            category: form.category || 'Cultural',
            status: form.status || 'published',
            display_order: Number(form.display_order) || 0,
          },
        ])
        if (dbError) throw dbError
        notify?.('success', 'YouTube video added to the Video Library.')
      }

      closeAdd()
      await onRefresh?.()
    } catch (err) {
      if (err?.name === 'AbortError') setFormError('Upload cancelled.')
      else setFormError(err.message || 'Failed to save video.')
    } finally {
      setUploading(false)
      abortRef.current = null
    }
  }

  const openEdit = (vid) => {
    setEditing(vid)
    setEditForm({
      title_mr: vid.title_mr || '',
      title_en: vid.title_en || '',
      description_mr: vid.description_mr || '',
      description_en: vid.description_en || '',
      category: vid.category || 'Cultural',
      status: vid.status || 'published',
      display_order: Number(vid.display_order) || 0,
      thumbnail_url: vid.thumbnail_url || '',
    })
    if (editThumbPreview) URL.revokeObjectURL(editThumbPreview)
    if (replaceVideoPreview) URL.revokeObjectURL(replaceVideoPreview)
    setEditThumbFile(null)
    setEditThumbPreview('')
    setReplaceVideoFile(null)
    setReplaceVideoPreview('')
    setEditError('')
    setEditProgress({ label: '', pct: 0 })
  }

  const closeEdit = () => {
    if (savingEdit) return
    if (editThumbPreview) URL.revokeObjectURL(editThumbPreview)
    if (replaceVideoPreview) URL.revokeObjectURL(replaceVideoPreview)
    setEditThumbFile(null)
    setEditThumbPreview('')
    setReplaceVideoFile(null)
    setReplaceVideoPreview('')
    setEditError('')
    setEditing(null)
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!editing || !canEdit || savingEdit) return
    setEditError('')
    const titleMr = editForm.title_mr.trim()
    if (!titleMr) {
      setEditError('Marathi title is required.')
      return
    }

    setSavingEdit(true)
    try {
      let targetRow = editing

      // If editing an unmigrated bundled video, import it into Supabase first!
      if (editing.isBundledVirtual) {
        if (replaceVideoFile) {
          // Skip uploading the old file if the user is already replacing it!
          const controller = new AbortController()
          editAbortRef.current = controller
          const newPath = buildStoragePath('videos', replaceVideoFile.name)
          setEditProgress({ label: 'Uploading replacement video...', pct: 0 })
          await uploadFileWithProgress({
            bucket: STORAGE_BUCKETS.videos,
            path: newPath,
            file: replaceVideoFile,
            signal: controller.signal,
            onProgress: (pct) => setEditProgress({ label: 'Uploading replacement video...', pct }),
          })
          let nextThumb = editForm.thumbnail_url || null
          if (editThumbFile) {
            setEditProgress({ label: 'Uploading thumbnail...', pct: 95 })
            nextThumb = await uploadThumbnailImage(editThumbFile)
          }
          const { error: insErr } = await supabase.from('media_assets').insert([
            {
              title_mr: titleMr,
              title_en: editForm.title_en.trim() || titleMr,
              description_mr: editForm.description_mr.trim(),
              description_en: editForm.description_en.trim(),
              media_type: 'video',
              storage_bucket: STORAGE_BUCKETS.videos,
              file_url: newPath,
              thumbnail_url: nextThumb,
              category: editForm.category,
              tags: [`bundled:${editing.bundledSource.fileName}`],
              file_size: replaceVideoFile.size,
              mime_type: replaceVideoFile.type || 'video/mp4',
              status: editForm.status,
              display_order: Number(editForm.display_order) || 0,
            },
          ])
          if (insErr) {
            await deleteStorageObject(STORAGE_BUCKETS.videos, newPath).catch(() => {})
            throw insErr
          }
          notify?.('success', 'Video replaced and saved to Supabase.')
          setEditing(null)
          await onRefresh?.()
          return
        }

        setEditProgress({ label: 'Migrating bundled video to Supabase Storage...', pct: 0 })
        targetRow = await importOneBundledVideo(
          editing.bundledSource,
          Number(editForm.display_order) || 0,
          (pct) => setEditProgress({ label: 'Migrating bundled video to Supabase Storage...', pct })
        )
      }

      // Handle optional thumbnail upload
      let nextThumb = editForm.thumbnail_url || null
      if (editThumbFile) {
        setEditProgress({ label: 'Uploading thumbnail...', pct: 50 })
        nextThumb = await uploadThumbnailImage(editThumbFile)
      }

      // Handle optional video file replacement
      const updates = {
        title_mr: titleMr,
        title_en: editForm.title_en.trim() || titleMr,
        description_mr: editForm.description_mr.trim(),
        description_en: editForm.description_en.trim(),
        category: editForm.category,
        status: editForm.status,
        display_order: Number(editForm.display_order) || 0,
        thumbnail_url: nextThumb,
      }

      let oldPathToDelete = null
      if (replaceVideoFile && targetRow.media_type === 'video') {
        const controller = new AbortController()
        editAbortRef.current = controller
        const newPath = buildStoragePath('videos', replaceVideoFile.name)
        setEditProgress({ label: 'Uploading replacement video...', pct: 0 })
        await uploadFileWithProgress({
          bucket: STORAGE_BUCKETS.videos,
          path: newPath,
          file: replaceVideoFile,
          signal: controller.signal,
          onProgress: (pct) => setEditProgress({ label: 'Uploading replacement video...', pct }),
        })
        oldPathToDelete = targetRow.file_url
        updates.file_url = newPath
        updates.storage_bucket = STORAGE_BUCKETS.videos
        updates.file_size = replaceVideoFile.size
        updates.mime_type = replaceVideoFile.type || 'video/mp4'
      }

      const { error: updError } = await supabase
        .from('media_assets')
        .update(updates)
        .eq('id', targetRow.id)
      if (updError) throw updError

      if (oldPathToDelete && !/^https?:/i.test(oldPathToDelete)) {
        await deleteStorageObject(targetRow.storage_bucket || STORAGE_BUCKETS.videos, oldPathToDelete).catch(() => {})
        clearSignedUrlCache(oldPathToDelete)
      }

      notify?.('success', 'Video details saved to Supabase.')
      closeEdit()
      await onRefresh?.()
    } catch (err) {
      if (err?.name === 'AbortError') setEditError('Upload cancelled.')
      else setEditError(err.message || 'Failed to save video changes.')
    } finally {
      setSavingEdit(false)
      setEditProgress({ label: '', pct: 0 })
      editAbortRef.current = null
    }
  }

  const handleTogglePublish = async (vid) => {
    if (!canEdit) return
    const nextStatus = vid.status === 'published' ? 'draft' : 'published'
    try {
      if (vid.isBundledVirtual) {
        setImporting(true)
        const imported = await importOneBundledVideo(vid.bundledSource, Number(vid.display_order) || 0)
        await supabase.from('media_assets').update({ status: nextStatus }).eq('id', imported.id)
      } else {
        const { error } = await supabase
          .from('media_assets')
          .update({ status: nextStatus })
          .eq('id', vid.id)
        if (error) throw error
      }
      notify?.('success', `Video ${nextStatus === 'published' ? 'published' : 'unpublished (set to Draft)'}.`)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to update publication status.')
    } finally {
      setImporting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canEdit) return
    setDeleting(true)
    try {
      const bundledName = getBundledTagName(deleteTarget.tags)

      if (deleteTarget.isBundledVirtual && bundledName) {
        // Record tombstone so it disappears from both Admin and public site cleanly
        const { error } = await supabase.from('media_assets').insert([
          {
            title_mr: deleteTarget.title_mr || bundledName,
            title_en: deleteTarget.title_en || bundledName,
            media_type: 'video',
            storage_bucket: null,
            file_url: `deleted://${bundledName}`,
            category: deleteTarget.category || 'School Activities',
            tags: [`bundled_deleted:${bundledName}`],
            status: 'archived',
          },
        ])
        if (error) throw error
      } else {
        // Delete actual file from Storage first
        if (
          deleteTarget.media_type === 'video' &&
          deleteTarget.file_url &&
          !/^(https?:|deleted:)/i.test(deleteTarget.file_url)
        ) {
          const bucket = deleteTarget.storage_bucket || STORAGE_BUCKETS.videos
          await deleteStorageObject(bucket, deleteTarget.file_url)
          clearSignedUrlCache(deleteTarget.file_url)
        }

        if (bundledName) {
          // Keep tombstone so the local bundled asset does not reappear
          const { error } = await supabase
            .from('media_assets')
            .update({
              file_url: `deleted://${bundledName}`,
              storage_bucket: null,
              thumbnail_url: null,
              status: 'archived',
              tags: [`bundled_deleted:${bundledName}`],
            })
            .eq('id', deleteTarget.id)
          if (error) throw error
        } else {
          const { error } = await supabase.from('media_assets').delete().eq('id', deleteTarget.id)
          if (error) throw error
        }
      }

      notify?.('success', 'Video permanently deleted from the library.')
      setDeleteTarget(null)
      await onRefresh?.()
    } catch (err) {
      notify?.('error', err.message || 'Failed to delete video.')
    } finally {
      setDeleting(false)
    }
  }

  const youtubeIdPreview = useMemo(() => extractYouTubeId(form.youtube_url), [form.youtube_url])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = allVideos.filter((v) => {
      if (categoryFilter !== 'All' && (v.category || 'Other') !== categoryFilter) return false
      if (statusFilter !== 'All' && v.status !== statusFilter) return false
      if (q) {
        const hay = `${v.title_mr || ''} ${v.title_en || ''} ${v.description_mr || ''} ${v.description_en || ''} ${v.category || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    list.sort((a, b) => {
      if (sortBy === 'order') {
        const diff = (Number(a.display_order) || 0) - (Number(b.display_order) || 0)
        if (diff !== 0) return diff
      }
      const ta = new Date(a.created_at || 0).getTime()
      const tb = new Date(b.created_at || 0).getTime()
      return sortBy === 'oldest' ? ta - tb : tb - ta
    })
    return list
  }, [allVideos, search, categoryFilter, statusFilter, sortBy])

  const getPlayableUrl = (vid) => {
    if (vid.isBundledVirtual) return vid.file_url
    if (vid.media_type === 'youtube') return vid.file_url
    return urlMap.get(vid.file_url) || ''
  }

  const getThumbUrl = (vid) => {
    if (vid.thumbnail_url) return vid.thumbnail_url
    if (vid.media_type === 'youtube') {
      const id = extractYouTubeId(vid.file_url)
      return getYouTubeThumbnail(id)
    }
    return ''
  }

  return (
    <section className="cms-card">
      <div className="cms-card-header">
        <div>
          <h2>Video Library</h2>
          <p className="cms-card-subtitle">
            Full management for all school videos ({allVideos.length} total
            {pendingBundledVideos.length > 0 ? ` · ${pendingBundledVideos.length} ready to import to Supabase` : ''})
          </p>
        </div>
        {canEdit && (
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
            {pendingBundledVideos.length > 0 && (
              <button
                type="button"
                className="cms-btn cms-btn-secondary"
                onClick={handleImportAllBundled}
                disabled={importing}
              >
                <Download size={15} /> {importing ? 'Importing...' : `Import Existing Videos (${pendingBundledVideos.length})`}
              </button>
            )}
            <button type="button" className="cms-btn cms-btn-secondary" onClick={() => openAdd('youtube')}>
              <Link2 size={16} /> Add YouTube
            </button>
            <button type="button" className="cms-btn cms-btn-primary" onClick={() => openAdd('upload')}>
              <Upload size={16} /> Upload Video
            </button>
          </div>
        )}
      </div>

      {importing && importProgress.label && (
        <div style={{ marginBottom: '1rem' }}>
          <ProgressBar value={importProgress.pct} label={importProgress.label} />
        </div>
      )}

      <div className="cms-toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder="Search videos by title..." />
        <select className="cms-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="All">All Categories</option>
          {VIDEO_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select className="cms-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="All">All Statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <select className="cms-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="order">Display Order</option>
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
        <div className="cms-segmented">
          <button type="button" className={viewMode === 'grid' ? 'active' : ''} onClick={() => setViewMode('grid')} title="Grid view">
            <LayoutGrid size={14} />
          </button>
          <button type="button" className={viewMode === 'list' ? 'active' : ''} onClick={() => setViewMode('list')} title="List view">
            <List size={14} />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Video}
          title="No videos found"
          description="Try adjusting your filters, upload a new video file, or add a YouTube URL."
          action={
            canEdit && (
              <button type="button" className="cms-btn cms-btn-primary" onClick={() => openAdd('upload')}>
                <Upload size={16} /> Upload Video
              </button>
            )
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="cms-media-grid">
          {filtered.map((vid) => {
            const isYT = vid.media_type === 'youtube'
            const ytId = isYT ? extractYouTubeId(vid.file_url) : null
            const thumb = getThumbUrl(vid)
            const resolvedSrc = getPlayableUrl(vid)

            return (
              <article key={vid.id} className="cms-media-card">
                <div className="cms-media-thumb" onClick={() => setPlaying({ ...vid, resolvedSrc, ytId })}>
                  {thumb ? (
                    <img src={thumb} alt={vid.title_mr || vid.title_en} loading="lazy" />
                  ) : resolvedSrc ? (
                    <video src={resolvedSrc} preload="metadata" muted />
                  ) : (
                    <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#64748b' }}>
                      <Video size={28} />
                    </div>
                  )}
                  <span className="cms-media-overlay-badge">
                    {isYT ? 'YouTube' : vid.isBundledVirtual ? 'Existing MP4' : 'MP4 / Video'}
                  </span>
                  <div className="cms-media-play-badge">
                    <span className="cms-media-play-circle">
                      <Play size={18} fill="currentColor" />
                    </span>
                  </div>
                </div>
                <div className="cms-media-body">
                  <h4 className="cms-media-title" title={vid.title_mr || vid.title_en}>
                    {vid.title_mr || vid.title_en}
                  </h4>
                  <div className="cms-media-meta">
                    <span>{vid.category || 'Other'} · Order #{vid.display_order ?? 0}</span>
                    <StatusBadge status={vid.status} />
                  </div>
                  <div className="cms-media-footer">
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {!isYT && vid.file_size ? formatBytes(vid.file_size) : vid.created_at ? formatDate(vid.created_at) : 'Bundled'}
                    </span>
                    <div className="cms-row-actions">
                      <button
                        type="button"
                        className="cms-icon-btn"
                        title="Play video"
                        onClick={() => setPlaying({ ...vid, resolvedSrc, ytId })}
                      >
                        <Play size={14} />
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="cms-icon-btn"
                            title={vid.status === 'published' ? 'Unpublish (move to Draft)' : 'Publish video'}
                            onClick={() => handleTogglePublish(vid)}
                          >
                            {vid.status === 'published' ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                          <button
                            type="button"
                            className="cms-icon-btn"
                            title="Edit video"
                            onClick={() => openEdit(vid)}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="cms-icon-btn danger"
                            title="Delete video"
                            onClick={() => setDeleteTarget(vid)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="cms-table-wrap">
          <table className="cms-table">
            <thead>
              <tr>
                <th>Video</th>
                <th>Type</th>
                <th>Category</th>
                <th>Order</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((vid) => {
                const isYT = vid.media_type === 'youtube'
                const ytId = isYT ? extractYouTubeId(vid.file_url) : null
                const thumb = getThumbUrl(vid)
                const resolvedSrc = getPlayableUrl(vid)
                return (
                  <tr key={vid.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        {thumb ? (
                          <img src={thumb} alt="" style={{ width: 56, height: 36, objectFit: 'cover', borderRadius: 5 }} />
                        ) : (
                          <div style={{ width: 56, height: 36, borderRadius: 5, background: '#e2e8f0', display: 'grid', placeItems: 'center' }}>
                            <Video size={16} color="#64748b" />
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600, color: '#0c2340' }}>{vid.title_mr || vid.title_en}</div>
                          {vid.title_en && vid.title_en !== vid.title_mr && (
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{vid.title_en}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{isYT ? 'YouTube' : vid.isBundledVirtual ? 'Existing MP4' : 'Uploaded Video'}</td>
                    <td>{vid.category || 'Other'}</td>
                    <td>#{vid.display_order ?? 0}</td>
                    <td><StatusBadge status={vid.status} /></td>
                    <td>
                      <div className="cms-row-actions">
                        <button type="button" className="cms-icon-btn" title="Play" onClick={() => setPlaying({ ...vid, resolvedSrc, ytId })}>
                          <Play size={14} />
                        </button>
                        {canEdit && (
                          <>
                            <button type="button" className="cms-icon-btn" title={vid.status === 'published' ? 'Unpublish' : 'Publish'} onClick={() => handleTogglePublish(vid)}>
                              {vid.status === 'published' ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                            <button type="button" className="cms-icon-btn" title="Edit" onClick={() => openEdit(vid)}>
                              <Edit3 size={14} />
                            </button>
                            <button type="button" className="cms-icon-btn danger" title="Delete" onClick={() => setDeleteTarget(vid)}>
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Upload Video Modal */}
      <Modal
        open={addOpen}
        title="Add New Video"
        subtitle="Upload a video file directly to Supabase Storage or embed a YouTube video"
        size="lg"
        onClose={closeAdd}
      >
        <form className="cms-form" onSubmit={handleSubmitAdd}>
          <div className="cms-segmented" style={{ alignSelf: 'flex-start' }}>
            <button type="button" className={sourceType === 'upload' ? 'active' : ''} onClick={() => { setSourceType('upload'); setFormError('') }} disabled={uploading}>
              <Upload size={14} /> Upload Video File
            </button>
            <button type="button" className={sourceType === 'youtube' ? 'active' : ''} onClick={() => { setSourceType('youtube'); setFormError('') }} disabled={uploading}>
              <Link2 size={14} /> YouTube URL
            </button>
          </div>

          {formError && (
            <div className="cms-alert cms-alert-error"><AlertCircle size={16} /><span>{formError}</span></div>
          )}

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Title (Marathi) <span className="cms-required">*</span></label>
              <input className="cms-input" value={form.title_mr} onChange={(e) => setForm({ ...form, title_mr: e.target.value })} disabled={uploading} required />
            </div>
            <div className="cms-field">
              <label>Title (English)</label>
              <input className="cms-input" value={form.title_en} onChange={(e) => setForm({ ...form, title_en: e.target.value })} disabled={uploading} />
            </div>
          </div>

          <div className="cms-form-row">
            <div className="cms-field">
              <label>Description (Marathi)</label>
              <textarea className="cms-textarea" value={form.description_mr} onChange={(e) => setForm({ ...form, description_mr: e.target.value })} disabled={uploading} />
            </div>
            <div className="cms-field">
              <label>Description (English)</label>
              <textarea className="cms-textarea" value={form.description_en} onChange={(e) => setForm({ ...form, description_en: e.target.value })} disabled={uploading} />
            </div>
          </div>

          <div className="cms-form-row-3">
            <div className="cms-field">
              <label>Category</label>
              <select className="cms-select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} disabled={uploading}>
                {VIDEO_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="cms-field">
              <label>Status</label>
              <select className="cms-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} disabled={uploading}>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="cms-field">
              <label>Display Order</label>
              <input type="number" className="cms-input" value={form.display_order} onChange={(e) => setForm({ ...form, display_order: e.target.value })} disabled={uploading} />
            </div>
          </div>

          {sourceType === 'upload' ? (
            <div className="cms-field">
              <label>Video File <span className="cms-required">*</span></label>
              {!videoFile ? (
                <div className="cms-dropzone">
                  <Upload size={28} />
                  <p>Click or drop a video file here</p>
                  <span>MP4, WEBM, or MOV — max {formatBytes(VIDEO_MAX_BYTES)}</span>
                  <input
                    type="file"
                    accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (!file) return
                      const err = validateVideoFile(file)
                      if (err) { setFormError(err); return }
                      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl)
                      setFormError('')
                      setVideoFile(file)
                      setVideoPreviewUrl(URL.createObjectURL(file))
                    }}
                    disabled={uploading}
                  />
                </div>
              ) : (
                <div className="cms-form" style={{ gap: '0.6rem' }}>
                  <video src={videoPreviewUrl} controls style={{ width: '100%', maxHeight: 220, borderRadius: 8, background: '#0f172a' }} />
                  <div className="cms-queue-item">
                    <div className="cms-queue-info">
                      <div className="cms-queue-name">{videoFile.name}</div>
                      <div className="cms-queue-size">{formatBytes(videoFile.size)}</div>
                    </div>
                    <button type="button" className="cms-btn cms-btn-danger-outline cms-btn-sm" onClick={() => { URL.revokeObjectURL(videoPreviewUrl); setVideoFile(null); setVideoPreviewUrl('') }} disabled={uploading}>
                      <X size={13} /> Remove
                    </button>
                  </div>
                </div>
              )}
              {uploading && <ProgressBar value={progress} label="Uploading video to Supabase Storage" />}
            </div>
          ) : (
            <div className="cms-field">
              <label>YouTube URL <span className="cms-required">*</span></label>
              <input type="url" className="cms-input" value={form.youtube_url} onChange={(e) => setForm({ ...form, youtube_url: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." required />
              {youtubeIdPreview ? (
                <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                  <img src={getYouTubeThumbnail(youtubeIdPreview)} alt="YouTube thumbnail" style={{ width: 120, height: 68, objectFit: 'cover', borderRadius: 6 }} />
                  <span style={{ fontSize: '0.8rem', color: '#15803d', fontWeight: 600 }}>Valid YouTube video detected (ID: {youtubeIdPreview})</span>
                </div>
              ) : form.youtube_url.trim() ? (
                <span className="cms-field-hint" style={{ color: '#dc2626' }}>Invalid YouTube URL format.</span>
              ) : null}
            </div>
          )}

          <div className="cms-field">
            <label>Custom Thumbnail — Optional</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer' }}>
                <ImageIcon size={14} /> Upload Thumbnail
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    const err = validatePhotoFile(file)
                    if (err) { setFormError(err); return }
                    if (addThumbPreview) URL.revokeObjectURL(addThumbPreview)
                    setAddThumbFile(file)
                    setAddThumbPreview(URL.createObjectURL(file))
                  }}
                />
              </label>
              {addThumbPreview && (
                <div style={{ position: 'relative' }}>
                  <img src={addThumbPreview} alt="Thumbnail preview" style={{ width: 96, height: 58, objectFit: 'cover', borderRadius: 6 }} />
                  <button type="button" onClick={() => { URL.revokeObjectURL(addThumbPreview); setAddThumbFile(null); setAddThumbPreview('') }} style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', border: 0, background: '#dc2626', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <X size={12} />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="cms-modal-footer">
            {uploading && sourceType === 'upload' ? (
              <button type="button" className="cms-btn cms-btn-danger-outline" onClick={() => abortRef.current?.abort()}>Cancel Upload</button>
            ) : (
              <button type="button" className="cms-btn cms-btn-secondary" onClick={closeAdd}>Cancel</button>
            )}
            <button type="submit" className="cms-btn cms-btn-primary" disabled={uploading}>
              {uploading ? 'Saving...' : sourceType === 'upload' ? 'Upload Video' : 'Add YouTube Video'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Complete Edit Video Modal */}
      <Modal
        open={Boolean(editing)}
        title="Edit Video"
        subtitle={editing?.isBundledVirtual ? 'Saving will automatically import this existing video into Supabase Storage for permanent management.' : 'Update video metadata, thumbnail, display order, or replace the video file.'}
        size="lg"
        onClose={closeEdit}
      >
        {editing && (
          <form className="cms-form" onSubmit={handleSaveEdit}>
            {editError && (
              <div className="cms-alert cms-alert-error"><AlertCircle size={16} /><span>{editError}</span></div>
            )}

            {/* Live Video Preview */}
            {(() => {
              const src = replaceVideoPreview || getPlayableUrl(editing)
              const ytId = editing.media_type === 'youtube' ? extractYouTubeId(editing.file_url) : null
              if (ytId) {
                return (
                  <div style={{ position: 'relative', paddingBottom: '48%', height: 0, overflow: 'hidden', borderRadius: 8 }}>
                    <iframe src={getYouTubeEmbedUrl(ytId)} title={editing.title_mr} allowFullScreen style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }} />
                  </div>
                )
              }
              return src ? (
                <video src={src} controls style={{ width: '100%', maxHeight: 220, borderRadius: 8, background: '#0f172a' }} />
              ) : null
            })()}

            <div className="cms-form-row">
              <div className="cms-field">
                <label>Title (Marathi) <span className="cms-required">*</span></label>
                <input className="cms-input" value={editForm.title_mr} onChange={(e) => setEditForm({ ...editForm, title_mr: e.target.value })} disabled={savingEdit} required />
              </div>
              <div className="cms-field">
                <label>Title (English)</label>
                <input className="cms-input" value={editForm.title_en} onChange={(e) => setEditForm({ ...editForm, title_en: e.target.value })} disabled={savingEdit} />
              </div>
            </div>

            <div className="cms-form-row">
              <div className="cms-field">
                <label>Description (Marathi)</label>
                <textarea className="cms-textarea" value={editForm.description_mr} onChange={(e) => setEditForm({ ...editForm, description_mr: e.target.value })} disabled={savingEdit} />
              </div>
              <div className="cms-field">
                <label>Description (English)</label>
                <textarea className="cms-textarea" value={editForm.description_en} onChange={(e) => setEditForm({ ...editForm, description_en: e.target.value })} disabled={savingEdit} />
              </div>
            </div>

            <div className="cms-form-row-3">
              <div className="cms-field">
                <label>Category</label>
                <select className="cms-select" value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value })} disabled={savingEdit}>
                  {VIDEO_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="cms-field">
                <label>Publication Status</label>
                <select className="cms-select" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })} disabled={savingEdit}>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div className="cms-field">
                <label>Display Order</label>
                <input type="number" className="cms-input" value={editForm.display_order} onChange={(e) => setEditForm({ ...editForm, display_order: e.target.value })} disabled={savingEdit} />
              </div>
            </div>

            <div className="cms-form-row">
              <div className="cms-field">
                <label>Thumbnail Image</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer' }}>
                    <ImageIcon size={14} /> Upload Thumbnail
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      disabled={savingEdit}
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (!file) return
                        const err = validatePhotoFile(file)
                        if (err) { setEditError(err); return }
                        if (editThumbPreview) URL.revokeObjectURL(editThumbPreview)
                        setEditThumbFile(file)
                        setEditThumbPreview(URL.createObjectURL(file))
                      }}
                    />
                  </label>
                  {(editThumbPreview || editForm.thumbnail_url) && (
                    <div style={{ position: 'relative' }}>
                      <img src={editThumbPreview || editForm.thumbnail_url} alt="Thumbnail" style={{ width: 96, height: 58, objectFit: 'cover', borderRadius: 6, border: '1px solid #cbd5e1' }} />
                      <button
                        type="button"
                        onClick={() => {
                          if (editThumbPreview) URL.revokeObjectURL(editThumbPreview)
                          setEditThumbFile(null)
                          setEditThumbPreview('')
                          setEditForm({ ...editForm, thumbnail_url: '' })
                        }}
                        style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', border: 0, background: '#dc2626', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                        aria-label="Remove thumbnail"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {editing.media_type === 'video' && (
                <div className="cms-field">
                  <label>Replace Video File — Optional</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={14} /> Choose New Video
                      <input
                        type="file"
                        accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
                        hidden
                        disabled={savingEdit}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (!file) return
                          const err = validateVideoFile(file)
                          if (err) { setEditError(err); return }
                          if (replaceVideoPreview) URL.revokeObjectURL(replaceVideoPreview)
                          setEditError('')
                          setReplaceVideoFile(file)
                          setReplaceVideoPreview(URL.createObjectURL(file))
                        }}
                      />
                    </label>
                    {replaceVideoFile && (
                      <span className="cms-badge cms-badge-info">
                        {replaceVideoFile.name} ({formatBytes(replaceVideoFile.size)})
                        <button type="button" onClick={() => { URL.revokeObjectURL(replaceVideoPreview); setReplaceVideoFile(null); setReplaceVideoPreview('') }} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, display: 'inline-flex' }}>
                          <X size={12} />
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {savingEdit && editProgress.label && (
              <ProgressBar value={editProgress.pct} label={editProgress.label} />
            )}

            <div className="cms-modal-footer">
              {savingEdit && editAbortRef.current ? (
                <button type="button" className="cms-btn cms-btn-danger-outline" onClick={() => editAbortRef.current?.abort()}>Cancel Upload</button>
              ) : (
                <button type="button" className="cms-btn cms-btn-secondary" onClick={closeEdit} disabled={savingEdit}>Cancel</button>
              )}
              <button type="submit" className="cms-btn cms-btn-primary" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Play Video Modal */}
      <Modal
        open={Boolean(playing)}
        title={playing?.title_mr || playing?.title_en || 'Video Player'}
        subtitle={playing ? `${playing.category || 'Other'}${playing.created_at ? ` · ${formatDate(playing.created_at)}` : ''}` : ''}
        size="lg"
        onClose={() => setPlaying(null)}
      >
        {playing?.media_type === 'youtube' && playing?.ytId ? (
          <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', borderRadius: 8 }}>
            <iframe
              src={getYouTubeEmbedUrl(playing.ytId)}
              title={playing.title_en || playing.title_mr}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }}
            />
          </div>
        ) : playing?.resolvedSrc ? (
          <video src={playing.resolvedSrc} controls autoPlay style={{ width: '100%', maxHeight: '65vh', borderRadius: 8, background: '#0f172a' }} />
        ) : (
          <p style={{ color: '#64748b' }}>Video source is unavailable.</p>
        )}
        {(playing?.description_mr || playing?.description_en) && (
          <p style={{ margin: '0.85rem 0 0', fontSize: '0.88rem', color: '#334155' }}>
            {playing.description_en || playing.description_mr}
          </p>
        )}
      </Modal>

      {/* Delete Video Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Video"
        message={
          deleteTarget?.media_type === 'youtube'
            ? `Are you sure you want to remove the YouTube video "${deleteTarget?.title_mr || deleteTarget?.title_en}"?`
            : `Are you sure you want to permanently delete "${deleteTarget?.title_mr || deleteTarget?.title_en}"? It will be removed from Supabase Storage and hidden from the public website.`
        }
        confirmLabel="Delete Video"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  )
}

export default VideosTab
