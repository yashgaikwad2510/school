import { supabase, isSupabaseConfigured } from './supabase.client'

// Centralized storage configuration (keeps frontend validation aligned with Supabase buckets)
export const STORAGE_BUCKETS = {
  photos: 'school-gallery',
  videos: 'school-videos',
  attachments: 'school-public-attachments',
  staff: 'staff-profiles',
  documents: 'school-documents',
}

export const PUBLIC_BUCKETS = new Set([STORAGE_BUCKETS.attachments])

export const PHOTO_MAX_BYTES = 10 * 1024 * 1024 // 10 MB per photo
export const PHOTO_ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
export const PHOTO_ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp']

export const VIDEO_MAX_BYTES = 100 * 1024 * 1024 // 100 MB (matches Supabase bucket limit)
export const VIDEO_ALLOWED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']
export const VIDEO_ALLOWED_EXTS = ['mp4', 'webm', 'mov']

export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024 // 20 MB
export const ATTACHMENT_ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp']
export const ATTACHMENT_ALLOWED_EXTS = ['pdf', 'jpg', 'jpeg', 'png', 'webp']

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1)
  const val = n / Math.pow(1024, i)
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`
}

export function sanitizeFileName(name = 'file') {
  const extMatch = name.match(/\.([a-zA-Z0-9]+)$/)
  const ext = extMatch ? extMatch[1].toLowerCase() : ''
  const base = name
    .replace(/\.[^.]+$/, '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'file'
  return ext ? `${base}.${ext}` : base
}

export function getFileExtension(name = '') {
  const m = name.match(/\.([a-zA-Z0-9]+)$/)
  return m ? m[1].toLowerCase() : ''
}

export function resolveMimeType(file) {
  const raw = (file?.type || '').toLowerCase()
  if (raw === 'image/jpg') return 'image/jpeg'
  if (raw && raw !== 'application/octet-stream') return raw
  const ext = getFileExtension(file?.name || '')
  const map = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    avif: 'image/avif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    pdf: 'application/pdf',
  }
  return map[ext] || 'application/octet-stream'
}

export function validatePhotoFile(file) {
  if (!file) return 'No file selected.'
  const ext = getFileExtension(file.name)
  const validType = PHOTO_ALLOWED_TYPES.includes(file.type) || PHOTO_ALLOWED_EXTS.includes(ext)
  if (!validType) {
    return `${file.name}: Unsupported format. Allowed formats: JPEG, JPG, PNG, WEBP.`
  }
  if (file.size > PHOTO_MAX_BYTES) {
    return `${file.name}: File size (${formatBytes(file.size)}) exceeds the 10 MB limit.`
  }
  return null
}

export function validateVideoFile(file) {
  if (!file) return 'No video file selected.'
  const ext = getFileExtension(file.name)
  const validType = VIDEO_ALLOWED_TYPES.includes(file.type) || VIDEO_ALLOWED_EXTS.includes(ext)
  if (!validType) {
    return `${file.name}: Unsupported format. Allowed formats: MP4, WEBM, MOV.`
  }
  if (file.size > VIDEO_MAX_BYTES) {
    return `${file.name}: File size (${formatBytes(file.size)}) exceeds the ${formatBytes(VIDEO_MAX_BYTES)} limit.`
  }
  return null
}

export function validateAttachmentFile(file) {
  if (!file) return 'No file selected.'
  const ext = getFileExtension(file.name)
  const validType = ATTACHMENT_ALLOWED_TYPES.includes(file.type) || ATTACHMENT_ALLOWED_EXTS.includes(ext)
  if (!validType) {
    return `${file.name}: Unsupported format. Allowed formats: PDF, JPEG, JPG, PNG, WEBP.`
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return `${file.name}: File size (${formatBytes(file.size)}) exceeds the 20 MB limit.`
  }
  return null
}

export function buildStoragePath(prefix, originalName) {
  const safeName = sanitizeFileName(originalName)
  const unique = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return prefix ? `${prefix}/${unique}-${safeName}` : `${unique}-${safeName}`
}

/**
 * Upload a file to Supabase Storage with real upload progress and cancel support.
 * Returns { path, bucket, publicUrl }.
 */
export async function uploadFileWithProgress({
  bucket,
  path,
  file,
  onProgress,
  signal,
  upsert = false,
}) {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData?.session?.access_token

  if (!token) {
    throw new Error('Your session has expired. Please sign in again.')
  }

  const encodedPath = path.split('/').map(encodeURIComponent).join('/')
  const endpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', endpoint, true)
    xhr.setRequestHeader('apikey', anonKey)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('x-upsert', upsert ? 'true' : 'false')
    const contentType = resolveMimeType(file)
    if (contentType) {
      xhr.setRequestHeader('Content-Type', contentType)
    }

    const handleAbort = () => {
      xhr.abort()
    }

    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Upload cancelled', 'AbortError'))
        return
      }
      signal.addEventListener('abort', handleAbort, { once: true })
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100))
        onProgress(pct, event.loaded, event.total)
      }
    }

    xhr.onload = () => {
      if (signal) signal.removeEventListener('abort', handleAbort)
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100, file.size, file.size)
        resolve(xhr.responseText)
      } else {
        let message = `Upload failed (HTTP ${xhr.status})`
        try {
          const parsed = JSON.parse(xhr.responseText)
          message = parsed?.message || parsed?.error || message
        } catch {
          if (xhr.responseText) message = xhr.responseText
        }
        reject(new Error(message))
      }
    }

    xhr.onerror = () => {
      if (signal) signal.removeEventListener('abort', handleAbort)
      reject(new Error('Network error while uploading file to Supabase Storage.'))
    }

    xhr.onabort = () => {
      if (signal) signal.removeEventListener('abort', handleAbort)
      reject(new DOMException('Upload cancelled', 'AbortError'))
    }

    xhr.send(file)
  })

  const publicUrl = PUBLIC_BUCKETS.has(bucket)
    ? supabase.storage.from(bucket).getPublicUrl(path)?.data?.publicUrl || null
    : null

  return { path, bucket, publicUrl }
}

/**
 * Permanently delete an object from Supabase Storage.
 * Throws if storage deletion fails so callers do not orphan files silently.
 */
export async function deleteStorageObject(bucket, path) {
  if (!isSupabaseConfigured || !bucket || !path) return
  if (/^https?:\/\//i.test(path) || path.startsWith('/')) return
  const { error } = await supabase.storage.from(bucket).remove([path])
  if (error) {
    throw new Error(`Storage delete failed: ${error.message}`)
  }
}

// Simple in-memory cache for signed URLs so repeated renders don't re-sign every frame
const signedUrlCache = new Map()
const SIGNED_URL_TTL_SEC = 600 // 10 minutes
const CACHE_BUFFER_MS = 30 * 1000

export function clearSignedUrlCache(path) {
  if (path) {
    for (const key of signedUrlCache.keys()) {
      if (key.endsWith(`::${path}`)) signedUrlCache.delete(key)
    }
  } else {
    signedUrlCache.clear()
  }
}

/**
 * Resolve a single storage key, public URL, or bundled path to a renderable URL.
 */
export async function resolveStorageUrl(bucket, pathOrUrl) {
  if (!pathOrUrl) return ''
  if (/^(https?:|blob:|data:)/i.test(pathOrUrl) || pathOrUrl.startsWith('/')) {
    return pathOrUrl
  }
  if (!isSupabaseConfigured || !bucket) return ''

  if (PUBLIC_BUCKETS.has(bucket)) {
    return supabase.storage.from(bucket).getPublicUrl(pathOrUrl)?.data?.publicUrl || ''
  }

  const cacheKey = `${bucket}::${pathOrUrl}`
  const cached = signedUrlCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now() + CACHE_BUFFER_MS) {
    return cached.url
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(pathOrUrl, SIGNED_URL_TTL_SEC)

  if (error || !data?.signedUrl) {
    return ''
  }

  signedUrlCache.set(cacheKey, {
    url: data.signedUrl,
    expiresAt: Date.now() + SIGNED_URL_TTL_SEC * 1000,
  })
  return data.signedUrl
}

/**
 * Batch-resolve multiple paths in the same bucket to a Map<path, url>.
 */
export async function resolveStorageUrls(bucket, paths = []) {
  const result = new Map()
  const uniqueToSign = []

  for (const p of paths) {
    if (!p) continue
    if (/^(https?:|blob:|data:)/i.test(p) || p.startsWith('/')) {
      result.set(p, p)
      continue
    }
    if (PUBLIC_BUCKETS.has(bucket) && isSupabaseConfigured) {
      result.set(p, supabase.storage.from(bucket).getPublicUrl(p)?.data?.publicUrl || '')
      continue
    }
    const cacheKey = `${bucket}::${p}`
    const cached = signedUrlCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now() + CACHE_BUFFER_MS) {
      result.set(p, cached.url)
    } else if (!uniqueToSign.includes(p)) {
      uniqueToSign.push(p)
    }
  }

  if (isSupabaseConfigured && bucket && uniqueToSign.length > 0) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(uniqueToSign, SIGNED_URL_TTL_SEC)

    if (!error && Array.isArray(data)) {
      const expiresAt = Date.now() + SIGNED_URL_TTL_SEC * 1000
      for (const item of data) {
        if (item?.path && item?.signedUrl) {
          signedUrlCache.set(`${bucket}::${item.path}`, { url: item.signedUrl, expiresAt })
          result.set(item.path, item.signedUrl)
        }
      }
    }
  }

  return result
}

// ─── YouTube URL helpers ───
const YOUTUBE_REGEX =
  /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[?&#].*)?$/i

export function extractYouTubeId(url = '') {
  const trimmed = url.trim()
  if (!trimmed) return null
  const match = trimmed.match(YOUTUBE_REGEX)
  return match ? match[1] : null
}

export function isValidYouTubeUrl(url = '') {
  return Boolean(extractYouTubeId(url))
}

export function getYouTubeThumbnail(videoId) {
  return videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : ''
}

export function getYouTubeEmbedUrl(videoId) {
  return videoId ? `https://www.youtube.com/embed/${videoId}?rel=0` : ''
}
