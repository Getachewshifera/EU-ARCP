import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import useAuth from '../../hooks/useAuth.js'
import useLanguage from '../../hooks/useLanguage.js'
import useTheme from '../../hooks/useTheme.js'
import LanguageToggle from '../common/LanguageToggle.jsx'
import ThemeToggle from '../common/ThemeToggle.jsx'

function Navbar() {
  const { user, isAuthenticated, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useLanguage()
  const { appearance } = useTheme()
  const [expanded, setExpanded] = useState(false)

  function handleLogout() {
    logout()
    navigate('/')
  }

  function handleSectionNavigation(e, targetId) {
    if (location.pathname === '/') {
      e.preventDefault()
      const element = document.getElementById(targetId)
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' })
      }
      window.history.replaceState(null, '', `/#${targetId}`)
      setExpanded(false)
    } else {
      setExpanded(false)
    }
  }

  function handleHomeClick(e) {
    if (location.pathname === '/' && !location.hash) {
      e.preventDefault()
      window.scrollTo({ top: 0, behavior: 'smooth' })
      setExpanded(false)
    } else {
      setExpanded(false)
    }
  }

  return (
    <nav className="navbar navbar-expand-lg bg-body border-bottom sticky-top site-navbar">
      <div className="container">
        <Link className="navbar-brand d-inline-flex align-items-center gap-2 fw-bold text-primary" to="/">
          <img
            alt={t(`${appearance.brandName || 'EU-ARCP'} logo`)}
            className="navbar-logo"
            src={appearance.logoUrl || '/image.png'}
            style={{ height: '36px', width: 'auto', objectFit: 'contain' }}
          />
          <span>{appearance.brandName || 'EU-ARCP'}</span>
        </Link>
        <button
          aria-controls="site-navigation"
          aria-expanded={expanded}
          aria-label={t('Toggle navigation')}
          className="navbar-toggler"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          <span className="navbar-toggler-icon" />
        </button>
        <div className={`navbar-collapse${expanded ? ' d-block' : ' d-none'} d-lg-flex`} id="site-navigation">
          <div className="navbar-nav ms-auto align-items-lg-center gap-2">
            <Link className="nav-link" onClick={handleHomeClick} to="/">{t('Home')}</Link>
            <Link className="nav-link" onClick={(e) => handleSectionNavigation(e, 'about')} to="/#about">{t('About')}</Link>
            <Link className="nav-link" onClick={(e) => handleSectionNavigation(e, 'features')} to="/#features">{t('Features')}</Link>
            <Link className="nav-link" onClick={(e) => handleSectionNavigation(e, 'how-it-works')} to="/#how-it-works">{t('How It Works')}</Link>
            <Link className="nav-link" onClick={() => setExpanded(false)} to="/contact">{t('Contact')}</Link>
            {isAuthenticated ? (
              <>
                <Link className="nav-link" to={`/${user?.role || 'student'}`}>{t('Dashboard')}</Link>
                <button className="btn btn-outline-secondary btn-sm" onClick={handleLogout} type="button">{t('Sign out')}</button>
              </>
            ) : (
              <>
                <Link className="nav-link" to="/login">{t('Sign in')}</Link>
                <Link className="btn btn-primary btn-sm" to="/register">{t('Create account')}</Link>
              </>
            )}
            <LanguageToggle />
            <ThemeToggle className="ms-lg-2" size="sm" />
          </div>
        </div>
      </div>
    </nav>
  )
}

export default Navbar
