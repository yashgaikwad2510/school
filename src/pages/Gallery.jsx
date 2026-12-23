import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  Building2,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  Home as HomeIcon,
  Image as ImageIcon,
  Link as LinkIcon,
  MessageCircle,
  Phone,
  Play,
  Users,
  X,
} from 'lucide-react'
import { allEvents } from '../data/events'
import { useLanguage } from '../context/LanguageContext'
import { usePublishedGalleryMedia, pickLocalized } from '../lib/cms'
import { bundledVideos } from '../lib/bundledMedia'
import { extractYouTubeId, getYouTubeThumbnail, getYouTubeEmbedUrl } from '../lib/storage'
import NoticeBoardSidebar from '../components/NoticeBoardSidebar'

const categoryKeys = {
  'इतर': 'activity.category.school',
  'राष्ट्रीय दिन': 'activity.category.national',
  'क्रीडा': 'activity.category.sports',
  'स्पर्धा': 'activity.category.competition',
  'शैक्षणिक': 'video.category.educational',
  'सांस्कृतिक': 'video.category.cultural',
}
const eventTitleKeys = {
  'स्वातंत्र्य दिन': 'activity.title.independence',
  'वाचन कट्टा': 'activity.title.reading',
  Rakhi: 'activity.title.rakhi',
  'राखी': 'activity.title.rakhi',
  'आरोग्य तपासणी': 'activity.title.health',
  'पाठ्यपुस्तक व गणवेश वाटप कार्यक्रम': 'activity.title.uniform',
  'शिक्षक दिन': 'activity.title.teacherDay',
  'सेवा संकल्प अभियाना अंतर्गत चित्रकला स्पर्धा': 'activity.title.artCompetition',
}

const getCategory = (event, t) => {
  if (event.source === 'supabase') return event.category || t('activity.category.school')
  return t(categoryKeys[event.category] || 'activity.category.school')
}
const getEventTitle = (event, t, language) => {
  if (event.source === 'supabase') return pickLocalized(event, 'title', language, 'Album')
  return t(eventTitleKeys[event.id] || 'activity.title.generic', { title: event.title })
}

const createBundledVideos = (t) =>
  bundledVideos.map((v) => ({
    id: v.id,
    title: eventTitleKeys[v.title] ? t(eventTitleKeys[v.title]) : v.title || t('video.defaultTitle'),
    date: t('common.dateUnavailable'),
    category: t('activity.category.school'),
    videoUrl: v.videoUrl,
    mediaType: 'video',
  }))

const Sidebar = ({ right = false, t }) => {
  if (!right) {
    const items = [
      [HomeIcon, t('common.home'), '/'],
      [Users, t('sidebar.academicLeadership'), '/teachers'],
      [Building2, t('nav.facilities'), '/facilities'],
      [Users, t('nav.teachers'), '/teachers'],
      [CalendarDays, t('nav.activities'), '/activities'],
      [ImageIcon, t('nav.gallery'), '/gallery', true],
      [Phone, t('nav.contact'), '/contact'],
      [LinkIcon, t('sidebar.importantLinks'), '/contact'],
      [Building2, t('sidebar.governmentSchemes'), '/history'],
      [FileText, t('sidebar.admission'), '/contact'],
      [Bell, t('sidebar.noticeBoard'), '/#notices'],
      [HelpCircle, t('sidebar.faq'), '/contact'],
    ]
    return (
      <aside className="left-sidebar">
        <div className="gallery-sidebar">
          <div className="gallery-sidebar-header">
            <HomeIcon size={19} />
            {t('sidebar.quickAccess')}
          </div>
          {items.map(([Icon, text, to, active]) => (
            <Link key={text} to={to} className={`gallery-sidebar-item${active ? ' active' : ''}`}>
              <span>
                <Icon size={15} />
                {text}
              </span>
              <ChevronRight size={13} />
            </Link>
          ))}
        </div>
      </aside>
    )
  }

  const links = [
    [t('sidebar.circulars'), '/#notices'],
    [t('sidebar.admissionProcess'), '/contact'],
    [t('sidebar.curriculum'), '/students'],
    [t('sidebar.calendar'), '/activities'],
    [t('sidebar.photoCollection'), '/gallery'],
    [t('sidebar.documents'), '/contact'],
  ]
  return (
    <aside className="right-sidebar">
      <div className="gallery-sidebar">
        <div className="gallery-sidebar-header">
          <LinkIcon size={19} />
          {t('sidebar.importantLinks')}
        </div>
        {links.map(([text, to]) => (
          <Link key={text} to={to} className="gallery-sidebar-item">
            <span>
              <ChevronRight size={13} />
              {text}
            </span>
          </Link>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        <NoticeBoardSidebar />
      </div>
    </aside>
  )
}

const VideoCard = ({ video, onOpen }) => (
  <article className="gallery-video-card" onClick={() => onOpen(video)}>
    <div className="gallery-video-image">
      {video.thumbnail ? (
        <img src={video.thumbnail} alt={video.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <video src={video.videoUrl} preload="metadata" muted aria-label={video.title} />
      )}
      <span className="gallery-play">
        <Play size={21} fill="currentColor" />
      </span>
    </div>
    <div className="gallery-video-copy">
      <span className="gallery-badge">{video.mediaType === 'youtube' ? 'YouTube' : video.category}</span>
      <h3>{video.title}</h3>
      <p>{video.date}</p>
    </div>
  </article>
)

const Gallery = () => {
  const { t, language } = useLanguage()
  const { albums: liveAlbums, standalonePhotos, videos: liveVideos } = usePublishedGalleryMedia()
  const [activeCategory, setActiveCategory] = useState('__ALL__')
  const [lightbox, setLightbox] = useState(null)
  const [video, setVideo] = useState(null)

  const combinedAlbums = useMemo(() => {
    const validLive = liveAlbums.filter((a) => a.cover || a.images.length > 0)
    return [...validLive, ...allEvents]
  }, [liveAlbums])

  const videoData = useMemo(() => {
    const handledBundledNames = new Set()
    const mappedLive = liveVideos.map((v) => {
      for (const tag of v.tags || []) {
        if (typeof tag === 'string' && tag.startsWith('bundled:')) {
          handledBundledNames.add(tag.slice('bundled:'.length))
        }
      }
      const isYT = v.media_type === 'youtube'
      const ytId = isYT ? extractYouTubeId(v.file_url) : null
      return {
        id: v.id,
        title: pickLocalized(v, 'title', language, t('video.defaultTitle')),
        description: pickLocalized(v, 'description', language, ''),
        date: v.created_at
          ? new Date(v.created_at).toLocaleDateString(language === 'en' ? 'en-IN' : 'mr-IN', { year: 'numeric', month: 'short', day: 'numeric' })
          : t('common.dateUnavailable'),
        category: v.category || t('activity.category.school'),
        mediaType: isYT ? 'youtube' : 'video',
        videoUrl: v.resolvedVideoUrl,
        ytId,
        thumbnail: v.thumbnail_url || (isYT ? getYouTubeThumbnail(ytId) : ''),
      }
    })
    const remainingBundled = createBundledVideos(t).filter((_, idx) => {
      const src = bundledVideos[idx]
      return !src || !handledBundledNames.has(src.fileName)
    })
    return [...mappedLive, ...remainingBundled]
  }, [liveVideos, t, language])

  const categories = useMemo(() => {
    const set = new Set()
    combinedAlbums.forEach((ev) => set.add(getCategory(ev, t)))
    return ['__ALL__', ...Array.from(set)]
  }, [combinedAlbums, t])

  const filtered =
    activeCategory === '__ALL__'
      ? combinedAlbums
      : combinedAlbums.filter((ev) => getCategory(ev, t) === activeCategory)

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setLightbox(null)
        setVideo(null)
      }
      if (!lightbox) return
      if (event.key === 'ArrowRight') {
        setLightbox((current) => ({ ...current, index: (current.index + 1) % current.images.length }))
      }
      if (event.key === 'ArrowLeft') {
        setLightbox((current) => ({ ...current, index: (current.index - 1 + current.images.length) % current.images.length }))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  return (
    <div className="gallery-redesign">
      <style>{`
        .gallery-redesign{background:#f0f4f8;padding:20px 0 40px}.gallery-sidebar{background:#fff;border:1px solid #8ab8d0;border-radius:2px;overflow:hidden}.gallery-sidebar-header{display:flex;align-items:center;gap:9px;padding:11px 14px;background:#0c1a9c;border-bottom:2px solid #ffb833;color:#fff;font-weight:700;font-size:1rem}.gallery-sidebar-item{display:flex;align-items:center;justify-content:space-between;gap:7px;padding:9px 13px;border-bottom:1px solid #e1e8ed;color:#081272;font-size:.83rem}.gallery-sidebar-item span{display:flex;align-items:center;gap:8px}.gallery-sidebar-item:hover,.gallery-sidebar-item.active{background:#ffefbc}.gallery-notice-board{margin-top:0}.gallery-notice-item{padding:9px 11px;border-bottom:1px solid #e1e8ed;color:#303b4b;font-size:.75rem;line-height:1.45}.gallery-notice-date{display:block;color:#d9381e;font-weight:700}.gallery-center{display:flex;flex-direction:column;gap:14px;min-width:0}.gallery-breadcrumb{display:flex;align-items:center;gap:6px;color:#526176;font-size:.82rem}.gallery-breadcrumb a{display:flex;align-items:center;gap:5px;color:#1235b5;font-weight:600}.gallery-header{position:relative;display:flex;align-items:center;gap:12px;padding:13px 17px 17px;background:#0c1a9c;border-radius:3px;color:#fff}.gallery-header:after{content:'';position:absolute;left:57px;bottom:7px;width:33px;height:3px;background:#ffb000}.gallery-header h1{margin:0;color:#fff;font-size:clamp(1.35rem,2.5vw,1.8rem)}.gallery-header p{margin:2px 0 0;color:#e7efff;font-size:.82rem}.gallery-intro{display:flex;align-items:center;gap:13px;padding:13px 15px;background:#e6f5fc;border:1px solid #b5dff2;border-radius:4px;color:#26384d;font-size:.87rem}.gallery-intro svg{flex:0 0 auto;color:#1235b5}.gallery-filters{display:flex;justify-content:center;flex-wrap:wrap;gap:7px;padding:1px 0 3px}.gallery-filter{flex:0 0 auto;padding:6px 12px;border:1px solid #b9dff1;border-radius:20px;background:#fff;color:#1235b5;font:inherit;font-size:.76rem;cursor:pointer}.gallery-filter.active,.gallery-filter:hover{background:#0c1a9c;border-color:#0c1a9c;color:#fff}.gallery-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.gallery-card{overflow:hidden;border:1px solid #b9dff1;border-radius:10px;background:#fff;box-shadow:0 2px 7px rgba(16,42,114,.06);cursor:pointer;transition:box-shadow .2s,transform .2s}.gallery-card:hover{transform:translateY(-2px);box-shadow:0 5px 13px rgba(16,42,114,.12)}.gallery-cover{position:relative;height:148px;overflow:hidden;background:#dbeef6}.gallery-cover img{width:100%;height:100%;display:block;object-fit:cover;transition:transform .3s}.gallery-card:hover .gallery-cover img{transform:scale(1.03)}.gallery-counter{position:absolute;right:7px;bottom:7px;display:flex;align-items:center;gap:3px;padding:3px 6px;border-radius:3px;background:rgba(8,18,54,.78);color:#fff;font-size:.7rem}.gallery-card-copy{padding:10px 11px}.gallery-badge{display:inline-block;padding:3px 7px;border-radius:4px;background:#ffefbc;color:#6b4c00;font-size:.68rem;font-weight:700}.gallery-card-copy h2{margin:7px 0 4px;color:#102a72;font-size:.97rem;line-height:1.3}.gallery-card-copy p{margin:0;color:#526176;font-size:.74rem}.gallery-empty{padding:25px;text-align:center;background:#fff;border:1px solid #b9dff1;color:#526176}.gallery-section-title{display:flex;align-items:end;justify-content:space-between;gap:10px;padding:9px 13px;border-bottom:2px solid #ffb000;background:#e6f5fc}.gallery-section-title h2{margin:0;color:#102a72;font-size:1.14rem}.gallery-section-title p{margin:0;color:#526176;font-size:.78rem}.gallery-video-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}.gallery-video-card{padding:0;overflow:hidden;border:1px solid #b9dff1;border-radius:9px;background:#fff;text-align:left;cursor:pointer;box-shadow:0 2px 7px rgba(16,42,114,.06)}.gallery-video-image{position:relative;height:145px;background:#dbeef6}.gallery-video-image video{width:100%;height:100%;display:block;object-fit:cover}.gallery-play{position:absolute;top:50%;left:50%;display:grid;place-items:center;width:45px;height:45px;transform:translate(-50%,-50%);border:2px solid #fff;border-radius:50%;background:#0c1a9c;color:#fff;pointer-events:none}.gallery-video-copy{padding:10px 11px}.gallery-video-copy h3{margin:6px 0 3px;color:#102a72;font-size:.92rem}.gallery-video-copy p{margin:0;color:#526176;font-size:.73rem}.gallery-modal-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:18px;background:rgba(8,18,54,.76)}.gallery-modal{position:relative;width:min(850px,100%);max-height:92vh;overflow:auto;border:1px solid #b9dff1;border-radius:8px;background:#fff}.gallery-close{position:absolute;top:9px;right:9px;z-index:2;display:grid;place-items:center;width:34px;height:34px;border:0;border-radius:50%;background:#0c1a9c;color:#fff;cursor:pointer}.gallery-modal-image{width:100%;max-height:72vh;display:block;object-fit:contain;background:#07143a}.gallery-modal-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px}.gallery-modal-footer h2{margin:0;color:#102a72;font-size:1.05rem}.gallery-modal-footer p{margin:3px 0 0;color:#526176;font-size:.75rem}.gallery-nav{position:absolute;top:50%;display:grid;place-items:center;width:38px;height:38px;transform:translateY(-50%);border:0;border-radius:50%;background:#0c1a9c;color:#fff;cursor:pointer}.gallery-nav.prev{left:10px}.gallery-nav.next{right:10px}.gallery-video-modal{padding:26px;text-align:center}.gallery-video-modal h2{color:#102a72}.gallery-video-modal p{color:#526176}.gallery-video-modal video{width:100%;max-height:65vh}.gallery-related-count{color:#1235b5;font-weight:700}@media(max-width:1000px){.gallery-grid,.gallery-video-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:680px){.gallery-redesign{padding-top:10px}.gallery-grid,.gallery-video-grid{grid-template-columns:1fr}.gallery-header{align-items:flex-start}.gallery-header p{padding-left:39px}.gallery-section-title{align-items:flex-start;flex-direction:column}.gallery-cover{height:190px}.gallery-modal-footer{align-items:flex-start;flex-direction:column}.gallery-nav{width:34px;height:34px}}
      `}</style>
      <div className="page-layout">
        <Sidebar t={t} />
        <main className="gallery-center">
          <div className="gallery-breadcrumb">
            <Link to="/">
              <HomeIcon size={14} />
              {t('common.home')}
            </Link>
            <ChevronRight size={14} />
            <span>{t('gallery.breadcrumb')}</span>
          </div>
          <section className="gallery-header">
            <ImageIcon size={31} />
            <div>
              <h1>{t('gallery.title')}</h1>
              <p>{t('gallery.subtitle')}</p>
            </div>
          </section>
          <div className="gallery-intro">
            <ImageIcon size={27} />
            <p>{t('gallery.intro')}</p>
          </div>
          <div className="gallery-filters" aria-label={t('common.galleryCategories')}>
            {categories.map((category) => (
              <button
                type="button"
                key={category}
                className={`gallery-filter${activeCategory === category ? ' active' : ''}`}
                onClick={() => setActiveCategory(category)}
              >
                {category === '__ALL__' ? t('common.all') : category}
              </button>
            ))}
          </div>

          <section>
            <div className="gallery-section-title">
              <div>
                <h2>{t('gallery.activities')}</h2>
                <p>{t('gallery.activitiesSubtitle')}</p>
              </div>
              <Camera size={21} color="#1235b5" />
            </div>
            <div className="gallery-grid" style={{ marginTop: 10 }}>
              {filtered.map((event) => (
                <article
                  key={event.id}
                  className="gallery-card"
                  onClick={() =>
                    setLightbox({
                      images: event.images.length ? event.images : [event.cover],
                      index: 0,
                      event,
                    })
                  }
                >
                  <div className="gallery-cover">
                    <img src={event.cover} alt={getEventTitle(event, t, language)} loading="lazy" />
                    <span className="gallery-counter">
                      <Camera size={12} />
                      {event.images.length || 1}
                    </span>
                  </div>
                  <div className="gallery-card-copy">
                    <span className="gallery-badge">{getCategory(event, t)}</span>
                    <h2>{getEventTitle(event, t, language)}</h2>
                    <p>
                      <span className="gallery-related-count">
                        {t('activities.photoCount', { count: event.images.length || 1 })}
                      </span>
                    </p>
                  </div>
                </article>
              ))}
            </div>
            {filtered.length === 0 && <div className="gallery-empty">{t('gallery.empty')}</div>}
          </section>

          {standalonePhotos.length > 0 && (
            <section>
              <div className="gallery-section-title">
                <div>
                  <h2>{language === 'en' ? 'School Photographs' : 'नवीन छायाचित्रे'}</h2>
                  <p>{language === 'en' ? 'Recently uploaded photos' : 'नुकतीच अपलोड केलेली छायाचित्रे'}</p>
                </div>
                <Camera size={21} color="#1235b5" />
              </div>
              <div className="gallery-grid" style={{ marginTop: 10 }}>
                {standalonePhotos.map((p, idx) => (
                  <article
                    key={p.id}
                    className="gallery-card"
                    onClick={() =>
                      setLightbox({
                        images: standalonePhotos.map((x) => x.resolvedUrl),
                        index: idx,
                        event: {
                          source: 'supabase',
                          title_mr: p.title_mr,
                          title_en: p.title_en,
                          category: p.category,
                        },
                      })
                    }
                  >
                    <div className="gallery-cover">
                      <img src={p.resolvedUrl} alt={pickLocalized(p, 'title', language)} loading="lazy" />
                    </div>
                    <div className="gallery-card-copy">
                      <span className="gallery-badge">{p.category || t('activity.category.school')}</span>
                      <h2>{pickLocalized(p, 'title', language)}</h2>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="gallery-section-title">
              <div>
                <h2>{t('gallery.videos')}</h2>
                <p>{t('gallery.videosSubtitle')}</p>
              </div>
              <MessageCircle size={21} color="#1235b5" />
            </div>
            {videoData.length > 0 ? (
              <div className="gallery-video-grid">
                {videoData.map((item) => (
                  <VideoCard key={item.id} video={item} onOpen={setVideo} />
                ))}
              </div>
            ) : (
              <div className="gallery-empty" style={{ marginTop: 10 }}>
                {t('gallery.folderHint')}
              </div>
            )}
          </section>
        </main>
        <Sidebar right t={t} />
      </div>

      {lightbox && (
        <div className="gallery-modal-backdrop" role="presentation" onClick={() => setLightbox(null)}>
          <div className="gallery-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="gallery-close" onClick={() => setLightbox(null)} aria-label={t('common.close')}>
              <X size={18} />
            </button>
            <img className="gallery-modal-image" src={lightbox.images[lightbox.index]} alt={getEventTitle(lightbox.event, t, language)} />
            {lightbox.images.length > 1 && (
              <>
                <button
                  type="button"
                  className="gallery-nav prev"
                  onClick={() => setLightbox((current) => ({ ...current, index: (current.index - 1 + current.images.length) % current.images.length }))}
                  aria-label={t('gallery.previousPhoto')}
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  type="button"
                  className="gallery-nav next"
                  onClick={() => setLightbox((current) => ({ ...current, index: (current.index + 1) % current.images.length }))}
                  aria-label={t('gallery.nextPhoto')}
                >
                  <ChevronRight size={22} />
                </button>
              </>
            )}
            <div className="gallery-modal-footer">
              <div>
                <h2>{getEventTitle(lightbox.event, t, language)}</h2>
                <p>{getCategory(lightbox.event, t)}</p>
              </div>
              <p>
                {lightbox.index + 1} / {lightbox.images.length} {t('common.photos')}
              </p>
            </div>
          </div>
        </div>
      )}

      {video && (
        <div className="gallery-modal-backdrop" role="presentation" onClick={() => setVideo(null)}>
          <div className="gallery-modal gallery-video-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="gallery-close" onClick={() => setVideo(null)} aria-label={t('common.close')}>
              <X size={18} />
            </button>
            {video.mediaType === 'youtube' && video.ytId ? (
              <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', borderRadius: 6 }}>
                <iframe
                  src={getYouTubeEmbedUrl(video.ytId)}
                  title={video.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }}
                />
              </div>
            ) : (
              <video controls autoPlay preload="metadata" src={video.videoUrl} />
            )}
            <h2>{video.title}</h2>
            <p>{video.category} · {video.date}</p>
          </div>
        </div>
      )}
    </div>
  )
}

export default Gallery
