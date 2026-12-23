import { useState, useEffect } from 'react'
import { supabase, isSupabaseConfigured } from './supabase.client'
import { STORAGE_BUCKETS, resolveStorageUrl, resolveStorageUrls } from './storage'

export const CORRECT_UDISE_NUMBER = '27261501101'

export const DEFAULT_SCHOOL_PROFILE = {
  id: 1,
  school_name_en: 'Shri Chhatrapati Shivaji Maharaj Municipal Primary School, Bhutkarwadi',
  school_name_mr: 'श्री छत्रपती शिवाजी महाराज महानगरपालिका प्राथमिक शाळा, भुतकरवाडी',
  short_name_en: 'Shri Chhatrapati Shivaji Maharaj Municipal Primary School',
  short_name_mr: 'श्री छत्रपती शिवाजी महाराज मनपा प्राथमिक शाळा',
  tagline_en: 'Holistic development of students through quality primary education.',
  tagline_mr: 'गुणवत्तापूर्ण प्राथमिक शिक्षणातून विद्यार्थ्यांचा सर्वांगीण विकास.',
  department_en: 'Ahilyanagar Municipal Corporation | Education Department',
  department_mr: 'अहिल्यानगर महानगरपालिका | शिक्षण विभाग',
  udise_number: CORRECT_UDISE_NUMBER,
  address_en: 'Bhutkarwadi, Taluka Ahilyanagar, District Ahilyanagar',
  address_mr: 'भुतकरवाडी, ता. अहिल्यानगर, जि. अहिल्यानगर',
  location_en: 'Bhutkarwadi, Ahilyanagar',
  location_mr: 'भुतकरवाडी, अहिल्यानगर',
  phone: '8329664751',
  email: 'mnpschoolbhutkarwadi03@gmail.com',
  establishment_year: '1940',
  introduction_en: '',
  introduction_mr: '',
  history_en: '',
  history_mr: '',
  headmaster_name_en: '',
  headmaster_name_mr: '',
  headmaster_designation_en: 'Headmaster',
  headmaster_designation_mr: 'मुख्याध्यापक',
  headmaster_message_en: '',
  headmaster_message_mr: '',
  facilities_en: '',
  facilities_mr: '',
  achievements_en: '',
  achievements_mr: '',
  logo_url: '',
  cover_photos: [],
}

// Helper to pick bilingual field cleanly based on current site language
export function pickLocalized(row, baseField, language = 'mr', fallback = '') {
  if (!row) return fallback
  const mrVal = row[`${baseField}_mr`]
  const enVal = row[`${baseField}_en`]
  if (language === 'en') {
    return (enVal && String(enVal).trim()) || (mrVal && String(mrVal).trim()) || fallback
  }
  return (mrVal && String(mrVal).trim()) || (enVal && String(enVal).trim()) || fallback
}

// Simple shared cache so Layout + Home + Contact don't refetch school_profile redundantly
let cachedProfile = null
let cachedProfilePromise = null
const profileListeners = new Set()

export function invalidateSchoolProfileCache() {
  cachedProfile = null
  cachedProfilePromise = null
}

export function broadcastSchoolProfileUpdate(nextProfile) {
  cachedProfile = nextProfile
  for (const listener of profileListeners) {
    listener(nextProfile)
  }
}

export async function fetchSchoolProfile(force = false) {
  if (!isSupabaseConfigured) return DEFAULT_SCHOOL_PROFILE
  if (!force && cachedProfile) return cachedProfile
  if (!force && cachedProfilePromise) return cachedProfilePromise

  cachedProfilePromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('school_profile')
        .select('*')
        .eq('id', 1)
        .maybeSingle()

      if (error || !data) {
        return DEFAULT_SCHOOL_PROFILE
      }

      const resolvedLogo = data.logo_url
        ? await resolveStorageUrl(STORAGE_BUCKETS.photos, data.logo_url)
        : ''

      const merged = {
        ...DEFAULT_SCHOOL_PROFILE,
        ...data,
        udise_number: data.udise_number || CORRECT_UDISE_NUMBER,
        resolvedLogoUrl: resolvedLogo || '/logo.png',
      }
      cachedProfile = merged
      return merged
    } catch {
      return DEFAULT_SCHOOL_PROFILE
    } finally {
      cachedProfilePromise = null
    }
  })()

  return cachedProfilePromise
}

export function useSchoolProfile() {
  const [profile, setProfile] = useState(() => cachedProfile || DEFAULT_SCHOOL_PROFILE)
  const [loading, setLoading] = useState(!cachedProfile && isSupabaseConfigured)

  useEffect(() => {
    let active = true
    const onUpdate = (next) => {
      if (active) setProfile(next)
    }
    profileListeners.add(onUpdate)

    fetchSchoolProfile().then((data) => {
      if (active) {
        setProfile(data)
        setLoading(false)
      }
    })

    return () => {
      active = false
      profileListeners.delete(onUpdate)
    }
  }, [])

  return { profile, loading }
}

/**
 * Fetch published, non-expired notices from Supabase for the public website.
 */
export function usePublishedNotices() {
  const [notices, setNotices] = useState([])
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }
    let active = true
    ;(async () => {
      try {
        const { data, error: dbError } = await supabase
          .from('notices')
          .select('*')
          .eq('status', 'published')
          .order('publish_date', { ascending: false })

        if (dbError) throw dbError
        const now = Date.now()
        const visible = (data || []).filter((n) => {
          const pub = n.publish_date ? new Date(n.publish_date).getTime() : 0
          const exp = n.expiry_date ? new Date(n.expiry_date).getTime() : null
          return pub <= now && (exp === null || exp > now)
        })

        // Sort Urgent -> Important -> Normal, then newest first
        const priorityRank = { urgent: 0, important: 1, normal: 2 }
        visible.sort((a, b) => {
          const pr = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2)
          if (pr !== 0) return pr
          return new Date(b.publish_date).getTime() - new Date(a.publish_date).getTime()
        })

        if (active) setNotices(visible)
      } catch (err) {
        if (active) setError(err?.message || 'Unable to load notices')
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  return { notices, loading, error }
}

/**
 * Fetch published school events from Supabase (separated into upcoming vs completed).
 */
export function usePublishedEvents() {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }
    let active = true
    ;(async () => {
      try {
        const { data, error } = await supabase
          .from('events')
          .select('*')
          .eq('status', 'published')
          .order('event_date', { ascending: false })

        if (error) throw error
        const rows = data || []
        const coverPaths = rows.map((e) => e.cover_image).filter(Boolean)
        const urlMap = await resolveStorageUrls(STORAGE_BUCKETS.photos, coverPaths)
        const enriched = rows.map((e) => ({
          ...e,
          resolvedCover: e.cover_image ? urlMap.get(e.cover_image) || '' : '',
        }))
        if (active) setEvents(enriched)
      } catch {
        // graceful empty
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const today = new Date().toISOString().slice(0, 10)
  const upcomingEvents = events
    .filter((e) => {
      if (e.event_status === 'cancelled' || e.event_status === 'completed') return false
      if (e.event_status === 'upcoming') return e.event_date >= today
      return e.event_date >= today
    })
    .sort((a, b) => a.event_date.localeCompare(b.event_date))

  const pastEvents = events
    .filter((e) => e.event_status === 'completed' || (e.event_status !== 'cancelled' && e.event_date < today))
    .sort((a, b) => b.event_date.localeCompare(a.event_date))

  return { events, upcomingEvents, pastEvents, loading }
}

/**
 * Fetch published photo albums, gallery photos, and videos (uploaded + YouTube) from Supabase.
 */
export function usePublishedGalleryMedia() {
  const [albums, setAlbums] = useState([])
  const [standalonePhotos, setStandalonePhotos] = useState([])
  const [videos, setVideos] = useState([])
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }
    let active = true
    ;(async () => {
      try {
        const [albumsRes, galleryImgsRes, mediaRes] = await Promise.all([
          supabase
            .from('gallery_albums')
            .select('*')
            .eq('is_published', true)
            .order('created_at', { ascending: false }),
          supabase
            .from('gallery_images')
            .select('*')
            .eq('is_published', true)
            .order('display_order', { ascending: true }),
          supabase
            .from('media_assets')
            .select('*')
            .eq('status', 'published')
            .order('created_at', { ascending: false }),
        ])

        const albumRows = albumsRes.data || []
        const galleryImgRows = galleryImgsRes.data || []
        const mediaRows = mediaRes.data || []

        const imageRows = mediaRows.filter((m) => m.media_type === 'image')
        const videoRows = mediaRows
          .filter(
            (m) =>
              (m.media_type === 'video' || m.media_type === 'youtube') &&
              !(Array.isArray(m.tags) && m.tags.some((t) => String(t).startsWith('bundled_deleted:')))
          )
          .sort((a, b) => {
            const ord = (Number(a.display_order) || 0) - (Number(b.display_order) || 0)
            if (ord !== 0) return ord
            return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
          })

        const photoPaths = [
          ...albumRows.map((a) => a.cover_image).filter(Boolean),
          ...galleryImgRows.map((g) => g.image_url).filter(Boolean),
          ...imageRows.map((m) => m.file_url).filter(Boolean),
        ]
        const videoPaths = videoRows
          .filter((v) => v.media_type === 'video' && v.file_url)
          .map((v) => v.file_url)

        const [photoUrlMap, videoUrlMap] = await Promise.all([
          resolveStorageUrls(STORAGE_BUCKETS.photos, photoPaths),
          resolveStorageUrls(STORAGE_BUCKETS.videos, videoPaths),
        ])

        // Merge album photos from both gallery_images and media_assets
        const enrichedAlbums = albumRows.map((album) => {
          const giUrls = galleryImgRows
            .filter((gi) => gi.album_id === album.id)
            .map((gi) => photoUrlMap.get(gi.image_url))
            .filter(Boolean)
          const maUrls = imageRows
            .filter((m) => m.album_id === album.id)
            .map((m) => photoUrlMap.get(m.file_url))
            .filter(Boolean)
          const combined = [...new Set([...giUrls, ...maUrls])]
          const coverUrl =
            (album.cover_image && photoUrlMap.get(album.cover_image)) ||
            combined[0] ||
            ''
          return {
            ...album,
            images: combined,
            cover: coverUrl,
            source: 'supabase',
          }
        })

        const standalone = imageRows
          .filter((m) => !m.album_id)
          .map((m) => ({
            ...m,
            resolvedUrl: photoUrlMap.get(m.file_url) || '',
          }))
          .filter((m) => m.resolvedUrl)

        const enrichedVideos = videoRows
          .map((v) => ({
            ...v,
            resolvedVideoUrl:
              v.media_type === 'video' ? videoUrlMap.get(v.file_url) || '' : v.file_url,
          }))
          .filter((v) => (v.media_type === 'youtube' ? Boolean(v.file_url) : Boolean(v.resolvedVideoUrl)))

        if (active) {
          setAlbums(enrichedAlbums)
          setStandalonePhotos(standalone)
          setVideos(enrichedVideos)
        }
      } catch {
        // graceful empty
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  return { albums, standalonePhotos, videos, loading }
}
