import React, { useState, useEffect, useMemo } from 'react'
import { Outlet, Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useLanguage } from '../context/LanguageContext'
import { useSchoolProfile, pickLocalized, CORRECT_UDISE_NUMBER } from '../lib/cms'
import { MapPin, Phone, Mail, Search, Menu, X, Book, ShieldCheck, Lock } from 'lucide-react'

const SocialIcon = ({ type }) => {
  if (type === 'instagram') {
    return (
      <svg className="footer-social-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" className="footer-social-dot" />
      </svg>
    )
  }

  if (type === 'facebook') {
    return (
      <svg className="footer-social-icon footer-facebook-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M13.5 20v-7h2.4l.4-2.7h-2.8V8.6c0-.8.2-1.4 1.4-1.4h1.5V4.8c-.3 0-.9-.1-1.9-.1-2.6 0-4.3 1.6-4.3 4.4v1.2H7.8V13h2.4v7h3.3Z" />
      </svg>
    )
  }

  return (
    <svg className="footer-social-icon footer-youtube-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 7.2a2.8 2.8 0 0 0-2-2C17.2 4.7 12 4.7 12 4.7s-5.2 0-7 .5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2.5 12 29 29 0 0 0 3 16.8a2.8 2.8 0 0 0 2 2c1.8.5 7 .5 7 .5s5.2 0 7-.5a2.8 2.8 0 0 0 2-2 29 29 0 0 0 .5-4.8 29 29 0 0 0-.5-4.8Z" />
      <path className="footer-youtube-play" d="m10 15.5 5-3.5-5-3.5v7Z" />
    </svg>
  )
}

const Layout = () => {
  const { language, toggleLanguage, t } = useLanguage()
  const { profile } = useSchoolProfile()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const location = useLocation()
  const navigate = useNavigate()

  const schoolName = pickLocalized(profile, 'school_name', language, t('school.name'))
  const schoolShortName = pickLocalized(profile, 'short_name', language, t('school.name.short'))
  const schoolTagline = pickLocalized(profile, 'tagline', language, t('school.tagline'))
  const schoolDepartment = pickLocalized(profile, 'department', language, t('school.department'))
  const schoolLocation = pickLocalized(profile, 'location', language, t('school.location'))
  const schoolAddress = pickLocalized(profile, 'address', language, t('school.address'))
  const schoolPhone = profile?.phone || t('school.phone')
  const schoolEmail = profile?.email || t('school.email')
  const udiseNumber = profile?.udise_number || CORRECT_UDISE_NUMBER
  const logoSrc = profile?.resolvedLogoUrl || '/logo.png'

  // Close mobile menu and handle hash scrolling (e.g. /#notices)
  useEffect(() => {
    setMobileMenuOpen(false)
    if (location.hash) {
      const targetId = location.hash.slice(1)
      window.setTimeout(() => {
        const el = document.getElementById(targetId)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 100)
    }
  }, [location.pathname, location.hash])

  useEffect(() => {
    if (!searchOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen])

  const quickSearchPages = useMemo(
    () => [
      { label: t('nav.home'), path: '/' },
      { label: t('nav.teachers'), path: '/teachers' },
      { label: t('nav.activities'), path: '/activities' },
      { label: t('nav.gallery'), path: '/gallery' },
      { label: t('nav.history'), path: '/history' },
      { label: t('nav.contact'), path: '/contact' },
      { label: t('sidebar.noticeBoard'), path: '/#notices' },
    ],
    [t]
  )

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return quickSearchPages
    return quickSearchPages.filter((p) => p.label.toLowerCase().includes(q))
  }, [quickSearchPages, searchQuery])

  return (
    <div className="app-container">
      {/* Top School Marquee */}
      <div className="marquee-container">
        <div className="marquee-content">
          {Array(8).fill(schoolName).map((text, idx) => (
            <div key={idx} className="marquee-item">
              {text} <Book size={14} className="marquee-icon" />
            </div>
          ))}
        </div>
      </div>

      {/* Utility Bar */}
      <div className="utility-bar">
        <div className="container utility-container">
          <div className="utility-left">
            <span style={{ fontWeight: 600 }}>{schoolDepartment}</span>
            <span className="utility-udise-badge">
              U-DISE: {udiseNumber}
            </span>
          </div>
          <div className="utility-right">
            <span className="utility-item hide-mobile"><MapPin size={14} /> {schoolLocation}</span>
            <a className="utility-item hide-mobile" href={`tel:${schoolPhone}`} style={{ color: 'inherit' }}>
              <Phone size={14} /> {schoolPhone}
            </a>
            <a className="utility-item hide-mobile" href={`mailto:${schoolEmail}`} style={{ color: 'inherit' }}>
              <Mail size={14} /> {schoolEmail}
            </a>
            <div className="lang-switcher-top" role="group" aria-label="Language selector">
              <button
                type="button"
                onClick={() => toggleLanguage('mr')}
                className={`lang-btn ${language === 'mr' ? 'active' : ''}`}
              >
                {t('language.marathi')}
              </button>
              <button
                type="button"
                onClick={() => toggleLanguage('en')}
                className={`lang-btn ${language === 'en' ? 'active' : ''}`}
              >
                {t('language.english')}
              </button>
            </div>
            <Link
              to="/login"
              className="utility-admin-link"
              title={language === 'en' ? 'Admin Login' : 'प्रशासक लॉगिन'}
            >
              <Lock size={12} />
              <span>{language === 'en' ? 'Admin Login' : 'प्रशासक लॉगिन'}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="header">
        <div className="container header-container">
          <Link to="/" className="logo-section">
            <img
              src={logoSrc}
              alt={t('image.schoolLogo')}
              className="school-logo"
              onError={(e) => {
                e.currentTarget.src = '/logo.png'
              }}
            />
            <div>
              <div className="school-name">{schoolName}</div>
              <div className="school-tagline">{schoolTagline}</div>
            </div>
          </Link>

          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={24} color="var(--primary-navy)" /> : <Menu size={24} color="var(--primary-navy)" />}
          </button>

          <nav className={`nav-links ${mobileMenuOpen ? 'open' : ''}`} aria-label="Main navigation">
            <NavLink to="/" end onClick={() => setMobileMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              {t('nav.home')}
            </NavLink>
            <NavLink to="/teachers" onClick={() => setMobileMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              {t('nav.teachers')}
            </NavLink>
            <NavLink to="/activities" onClick={() => setMobileMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              {t('nav.activities')}
            </NavLink>
            <NavLink to="/gallery" onClick={() => setMobileMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              {t('nav.gallery')}
            </NavLink>
            <NavLink to="/history" onClick={() => setMobileMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              {t('nav.history')}
            </NavLink>
            <NavLink to="/contact" onClick={() => setMobileMenuOpen(false)} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              {t('nav.contact')}
            </NavLink>
            <button
              type="button"
              className="header-search-btn"
              onClick={() => setSearchOpen(true)}
              aria-label={language === 'en' ? 'Search pages' : 'पृष्ठ शोधा'}
              title={language === 'en' ? 'Search pages' : 'पृष्ठ शोधा'}
            >
              <Search size={18} />
            </button>
          </nav>
        </div>
      </header>

      {/* Quick Navigation Search Modal */}
      {searchOpen && (
        <div
          className="header-search-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setSearchOpen(false)}
        >
          <div className="header-search-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="header-search-input-row">
              <Search size={18} color="#64748b" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={language === 'en' ? 'Search school pages...' : 'शाळेची पृष्ठे शोधा...'}
              />
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">
                <X size={18} />
              </button>
            </div>
            <div className="header-search-results">
              {filteredPages.map((p) => (
                <button
                  key={p.path}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false)
                    setSearchQuery('')
                    navigate(p.path)
                  }}
                >
                  {p.label}
                </button>
              ))}
              {filteredPages.length === 0 && (
                <p style={{ padding: '0.75rem', margin: 0, color: '#64748b', fontSize: '0.88rem' }}>
                  {language === 'en' ? 'No matching pages found.' : 'कोणतेही पृष्ठ आढळले नाही.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="layout-body">
        <Outlet />
      </div>

      {/* Footer (Visitor Counter completely removed) */}
      <footer className="footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <div className="footer-logo">
                <img
                  src={logoSrc}
                  alt={t('image.schoolLogo')}
                  onError={(e) => {
                    e.currentTarget.src = '/logo.png'
                  }}
                />
                <div>
                  <h3 style={{ color: 'white', fontSize: '1.1rem', margin: 0 }}>{schoolShortName}</h3>
                  <p style={{ fontSize: '0.875rem', color: 'rgba(255,255,255,0.75)', marginTop: '4px' }}>
                    {t('leadership.organizationValue')}
                  </p>
                </div>
              </div>
              <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.9rem', marginTop: '1rem' }}>
                {t('school.footerMission')}
              </p>
              <div className="footer-udise-pill">
                <ShieldCheck size={15} />
                <span>{t('school.udiseLabel')}: <strong>{udiseNumber}</strong></span>
              </div>
            </div>

            <div>
              <h4>{t('school.quickLinks')}</h4>
              <ul className="footer-links">
                <li><Link to="/">{t('nav.home')}</Link></li>
                <li><Link to="/teachers">{t('nav.teachers')}</Link></li>
                <li><Link to="/activities">{t('nav.activities')}</Link></li>
                <li><Link to="/gallery">{t('nav.gallery')}</Link></li>
                <li><Link to="/history">{t('nav.history')}</Link></li>
                <li><Link to="/contact">{t('nav.contact')}</Link></li>
                <li>
                  <Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#ffe08a', fontWeight: 600 }}>
                    <Lock size={13} /> {language === 'en' ? 'Admin Login' : 'प्रशासक लॉगिन'}
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4>{t('school.contact')}</h4>
              <ul className="footer-links" style={{ color: 'rgba(255,255,255,0.85)' }}>
                <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                  <MapPin size={16} style={{ flexShrink: 0, marginTop: 3 }} />
                  <span>{schoolAddress}</span>
                </li>
                <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <Phone size={16} style={{ flexShrink: 0 }} />
                  <a href={`tel:${schoolPhone}`}>{schoolPhone}</a>
                </li>
                <li style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <Mail size={16} style={{ flexShrink: 0 }} />
                  <a href={`mailto:${schoolEmail}`} style={{ wordBreak: 'break-all' }}>{schoolEmail}</a>
                </li>
              </ul>
              <h4 style={{ marginTop: '1.5rem', marginBottom: '0.9rem' }}>{t('school.follow')}</h4>
              <ul className="footer-links footer-social-links">
                <li>
                  <a href="https://www.instagram.com/mnpschoolbhutkarwadi/" target="_blank" rel="noreferrer">
                    <SocialIcon type="instagram" /> {t('social.instagram')}
                  </a>
                </li>
                <li>
                  <a href="https://www.facebook.com/search/pages/?q=MNP%20School%20Bhutkarwadi" target="_blank" rel="noreferrer">
                    <SocialIcon type="facebook" /> {t('social.facebook')}
                  </a>
                </li>
                <li>
                  <a href="https://www.youtube.com/results?search_query=MNP+School+Bhutkarwadi" target="_blank" rel="noreferrer">
                    <SocialIcon type="youtube" /> {t('social.youtube')}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <p>© {new Date().getFullYear()} {schoolName}. {t('school.footerRights')} &nbsp;|&nbsp; U-DISE: {udiseNumber}</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default Layout
