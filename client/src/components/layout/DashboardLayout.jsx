// Purpose: Common dashboard page frame containing navigation and page content.
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import useAuth from '../../hooks/useAuth.js'
import userService from '../../services/userService.js'
import useLanguage from '../../hooks/useLanguage.js'
import useTheme from '../../hooks/useTheme.js'
import LanguageToggle from '../common/LanguageToggle.jsx'
import ProfileAvatar from '../common/ProfileAvatar.jsx'
import ThemeToggle from '../common/ThemeToggle.jsx'

const roleNavigation = {
  student: [
    ['Overview', '/student', true],
    ['Browse materials', '/student/materials'],
    ['Subscription', '/student/subscription'],
    ['My materials', '/student/my-materials'],
    ['Upload material', '/student/upload'],
    ['Study groups', '/student/groups'],
    ['Messages', '/student/messages'],
    ['Notifications', '/student/notifications'],
    ['Profile', '/student/profile'],
    ['Change password', '/student/password'],
  ],
  lecturer: [
    ['Overview', '/lecturer', true],
    ['Browse materials', '/lecturer/materials'],
    ['Subscription', '/lecturer/subscription'],
    ['My materials', '/lecturer/my-materials'],
    ['Upload material', '/lecturer/upload'],
    ['My groups', '/lecturer/groups'],
    ['Messages', '/lecturer/messages'],
    ['Notifications', '/lecturer/notifications'],
    ['Profile', '/lecturer/profile'],
    ['Change password', '/lecturer/password'],
  ],
}

function getDisplayName(account) {
  const firstAndMiddleName = [account?.firstName, account?.middleName]
    .filter((name) => typeof name === 'string' && name.trim())
    .map((name) => name.trim())
    .join(' ')

  return firstAndMiddleName || account?.name || account?.email || 'Account'
}

function DashboardLayout({ role }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useLanguage()
  const { appearance } = useTheme()
  const [displayName, setDisplayName] = useState(() => getDisplayName(user))
  const [avatarUser, setAvatarUser] = useState(user)
  const [universityName, setUniversityName] = useState(
    user?.university && typeof user.university === 'object' ? user.university.name || '' : '',
  )
  const [universityLoadError, setUniversityLoadError] = useState(false)
  const links = roleNavigation[role] ?? []

  useEffect(() => {
    let active = true
    userService.getCurrentUser()
      .then((response) => {
        const account = response.data?.user ?? response.data?.data?.user
        const university = account?.university
        if (active && account) {
          setDisplayName(getDisplayName(account))
          setAvatarUser(account)
        }
        if (active && university && typeof university === 'object') {
          setUniversityName(university.name || '')
        } else if (active) {
          setUniversityLoadError(true)
        }
      })
      .catch(() => {
        if (active) setUniversityLoadError(true)
      })
    return () => {
      active = false
    }
  }, [])

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`dashboard-shell dashboard-shell-${role}`}>
      <aside className={`dashboard-sidebar${mobileNavOpen ? ' is-open' : ''}`}>
        <div className="dashboard-brand-row">
          <Link className="dashboard-brand" to={`/${role}`} onClick={() => setMobileNavOpen(false)}>
            <img alt="" src={appearance.logoUrl || '/image.png'} style={{ width: 32, height: 32, objectFit: 'contain' }} />
            <strong>{appearance.brandName || 'EU-ARCP'}</strong>
            <span>{t(role === 'lecturer' ? 'Lecturer' : 'Student')}</span>
          </Link>
          <button
            aria-controls={`${role}-navigation`}
            aria-expanded={mobileNavOpen}
            aria-label={t(mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu')}
            className="dashboard-mobile-menu-toggle"
            onClick={() => setMobileNavOpen((open) => !open)}
            type="button"
          >
            <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
              <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
            </svg>
            <span>{t(mobileNavOpen ? 'Close menu' : 'Menu')}</span>
          </button>
        </div>
        <nav aria-label={`${role} navigation`} className="nav flex-column dashboard-nav" id={`${role}-navigation`}>
          {links.map(([label, to, end]) => (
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
        <div className="dashboard-user">
          {/* Avatar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <ProfileAvatar
              alt={displayName}
              className="rounded-circle"
              height={40}
              profilePhoto={avatarUser?.profilePhoto}
              style={{ border: '2px solid var(--bs-primary,#0d6efd)', flexShrink: 0, objectFit: 'cover' }}
              userId={avatarUser?._id || avatarUser?.id}
              width={40}
              fallback={<div style={{ width: 40, height: 40, borderRadius: '50%', background: 'linear-gradient(135deg,#667eea,#764ba2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                  {displayName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'}
                </div>}
            />
            <div style={{ overflow: 'hidden' }}>
              <strong style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{displayName}</strong>
              <span className="text-secondary small text-capitalize">{t(role === 'lecturer' ? 'Lecturer' : 'Student')}</span>
            </div>
          </div>
          <button className="btn btn-outline-secondary btn-sm mt-1 w-100" onClick={handleLogout} type="button">
            {t('Sign out')}
          </button>
        </div>
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-header">
          <div className="dashboard-header-info">
            <span className="dashboard-header-title fw-semibold d-block">{t(appearance.headerSubtitle || 'Academic Resource Collaboration Platform')}</span>
            <span className="text-secondary small">{universityName || (universityLoadError ? 'University unavailable' : '')}</span>
          </div>
          <div className="dashboard-header-controls">
            <LanguageToggle />
            <ThemeToggle size="sm" />
            <Link className="badge text-bg-primary text-decoration-none" to={`/${role}/profile`}>
              {t(role === 'lecturer' ? 'Lecturer' : 'Student')}
            </Link>
          </div>
        </header>
        <div className="dashboard-content">
          <div key={location.pathname} className="page-transition-wrapper">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  )
}

export default DashboardLayout
