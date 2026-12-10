import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import useAuth from '../../hooks/useAuth.js'
import useLanguage from '../../hooks/useLanguage.js'
import useTheme from '../../hooks/useTheme.js'
import LanguageToggle from '../common/LanguageToggle.jsx'
import ThemeToggle from '../common/ThemeToggle.jsx'

const navigation = [
  { label: 'Overview', to: '/admin', end: true },
  { label: 'My profile', to: '/admin/profile' },
  { label: 'Change password', to: '/admin/password' },
  { label: 'Users', to: '/admin/users' },
  { label: 'Registration requests', to: '/admin/registrations' },
  { label: 'Universities', to: '/admin/universities' },
  { label: 'Academic structure', to: '/admin/academic' },
  { label: 'Categories', to: '/admin/categories' },
  { label: 'Materials', to: '/admin/materials' },
  { label: 'Groups', to: '/admin/groups' },
  { label: 'Messages', to: '/admin/messages' },
  { label: 'Reports', to: '/admin/reports' },
  { label: 'Posts', to: '/admin/posts' },
  { label: 'Contact messages', to: '/admin/contact-messages' },
  { label: 'Activity logs', to: '/admin/activity' },
  { label: 'System settings', to: '/admin/settings' },
]

function AdminLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useLanguage()
  const { appearance } = useTheme()

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar${mobileNavOpen ? ' is-open' : ''}`}>
        <div className="admin-brand">
          <Link
            className="admin-brand-identity"
            onClick={() => setMobileNavOpen(false)}
            to="/admin"
          >
            <img
              alt=""
              className="admin-brand-mark"
              src={appearance.logoUrl || '/image.png'}
              style={{ objectFit: 'contain', padding: '0.2rem', background: '#fff' }}
            />
            <span>
              <strong>{appearance.brandName || 'EU-ARCP'}</strong>
              <small className="d-block text-secondary">Administration</small>
            </span>
          </Link>
          <button
            aria-controls="admin-navigation"
            aria-expanded={mobileNavOpen}
            aria-label={t(mobileNavOpen ? 'Close admin menu' : 'Open admin menu')}
            className="admin-mobile-menu-toggle"
            onClick={() => setMobileNavOpen((open) => !open)}
            type="button"
          >
            <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
              <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
            </svg>
            <span>{t(mobileNavOpen ? 'Close menu' : 'Menu')}</span>
          </button>
        </div>
        <nav aria-label={t('Admin navigation')} className="nav flex-column admin-nav" id="admin-navigation">
          {navigation.map(({ label, to, end }) => (
            <NavLink
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              end={end}
              key={to}
              onClick={() => setMobileNavOpen(false)}
              to={to}
            >
              {t(label)}
            </NavLink>
          ))}
        </nav>
        <div className="admin-sidebar-footer">
          <button className="btn btn-outline-secondary btn-sm w-100 mt-2" type="button" onClick={handleLogout}>{t('Sign out')}</button>
        </div>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar">
          <span className="admin-topbar-label text-secondary">{t(appearance.headerSubtitle || 'Academic Resource Collaboration Platform')}</span>
          <div className="admin-topbar-controls">
            <LanguageToggle />
            <ThemeToggle size="sm" />
            <Link className="badge text-bg-primary text-decoration-none" to="/admin/profile">{t('Admin')}</Link>
          </div>
        </header>
        <div className="admin-content">
          <div key={location.pathname} className="page-transition-wrapper">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  )
}

export default AdminLayout
