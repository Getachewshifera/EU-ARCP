// Purpose: Shared page footer.
import { Link } from 'react-router-dom'
import useLanguage from '../../hooks/useLanguage.js'
import useTheme from '../../hooks/useTheme.js'

const currentYear = new Date().getFullYear()

function Footer() {
  const { t } = useLanguage()
  const { appearance } = useTheme()

  return (
    <footer className="site-footer border-top bg-body py-4 mt-auto">
      <div className="container d-flex flex-wrap align-items-center justify-content-between gap-2">
        <span className="small text-secondary">© {currentYear} {appearance.brandName || 'EU-ARCP'} · {t(appearance.footerText || 'Academic Resource Collaboration Platform')}</span>
        <Link className="small text-decoration-none" to="/materials">{t('Browse resources')}</Link>
      </div>
    </footer>
  )
}

export default Footer
