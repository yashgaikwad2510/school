import { allEvents } from '../data/events'

// Shared bundled video discovery (used by Gallery, Activities, and Admin Video Library)
const bundledVideoFiles = import.meta.glob(
  '../assets/upakrm/videos/*.{mp4,webm,ogg,mov}',
  { eager: true, query: '?url', import: 'default' }
)

const TITLE_ALIASES = {
  swatantra_din: 'स्वातंत्र्य दिन',
  independence_day: 'स्वातंत्र्य दिन',
  reading_corner: 'वाचन कट्टा',
  reading_centre: 'वाचन कट्टा',
  teacher_day: 'शिक्षक दिन',
  rakhi: 'रक्षाबंधन',
  raksha_bandhan: 'रक्षाबंधन',
}

export function formatBundledVideoTitle(path = '') {
  const fileName = decodeURIComponent(path.split('/').pop() || '').replace(/\.[^.]+$/, '')
  const alias = TITLE_ALIASES[fileName.toLowerCase().replace(/[\s-]+/g, '_')]
  if (alias) return alias
  return fileName.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'School Activity Video'
}

export const bundledVideos = Object.entries(bundledVideoFiles)
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([path, url], index) => ({
    id: `bundled-video-${index + 1}`,
    path,
    title: formatBundledVideoTitle(path),
    fileName: decodeURIComponent(path.split('/').pop() || ''),
    videoUrl: url,
    category: 'School Activities',
    mediaType: 'video',
    source: 'bundled',
  }))

export const bundledPhotoAlbums = allEvents.map((ev) => ({
  ...ev,
  source: 'bundled',
}))

export const bundledPhotoCount = allEvents.reduce(
  (sum, ev) => sum + (Array.isArray(ev.images) ? ev.images.length : 0),
  0
)

// Match a Supabase seeded album (e.g. "स्वातंत्र्य दिन" / "Independence Day") to its bundled folder
export function findMatchingBundledAlbum(album) {
  if (!album) return null
  const mr = (album.title_mr || '').trim().toLowerCase()
  const en = (album.title_en || '').trim().toLowerCase()
  return (
    allEvents.find((ev) => {
      const id = (ev.id || '').trim().toLowerCase()
      const title = (ev.title || '').trim().toLowerCase()
      return (
        (mr && (id === mr || title === mr)) ||
        (en.includes('cultural') && id === 'rakhi') ||
        (en.includes('health') && id.includes('आरोग्य')) ||
        (en.includes('fort') && id.includes('किल्ले')) ||
        (en.includes('textbook') && id.includes('पाठ्यपुस्तक')) ||
        (en.includes('reading') && id.includes('वाचन')) ||
        (en.includes('teacher') && id.includes('शिक्षक')) ||
        (en.includes('drawing') && id.includes('चित्रकला')) ||
        (en.includes('independence') && id.includes('स्वातंत्र्य'))
      )
    }) || null
  )
}
