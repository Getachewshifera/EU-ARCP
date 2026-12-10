import { useEffect, useState } from 'react'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import adminService from '../../services/adminService.js'
import userService from '../../services/userService.js'
import { getPasswordPolicyError, PASSWORD_HINT, PASSWORD_PATTERN } from '../../utils/passwordPolicy.js'
import useTheme from '../../hooks/useTheme.js'
import useLanguage from '../../hooks/useLanguage.js'
import DEFAULT_APPEARANCE from '../../constants/siteAppearance.js'

const DEFAULT_MAINTENANCE_MESSAGE = 'The platform is temporarily unavailable while scheduled maintenance is in progress. Please try again later.'

const WEBSITE_CONTENT_FIELDS = [
  { name: 'brandName', label: 'Website name', maxLength: 80 },
  { name: 'pageTitle', label: 'Browser page title', maxLength: 160 },
  { name: 'pageDescription', label: 'Browser description', maxLength: 300, rows: 2 },
  { name: 'headerSubtitle', label: 'Header subtitle', maxLength: 120 },
  { name: 'footerText', label: 'Footer text', maxLength: 250 },
  { name: 'heroEyebrow', label: 'Home hero label', maxLength: 100 },
  { name: 'heroTitle', label: 'Home hero heading', maxLength: 300, rows: 3 },
  { name: 'heroDescription', label: 'Home hero body', maxLength: 1200, rows: 3 },
  { name: 'heroImageAlt', label: 'Hero image description (alt text)', maxLength: 160 },
  { name: 'heroCaption', label: 'Hero image caption', maxLength: 250 },
  { name: 'aboutTitle', label: 'About section heading', maxLength: 200 },
  { name: 'aboutContent', label: 'About section body', maxLength: 5000, rows: 8 },
  { name: 'aboutTagline', label: 'About section tagline', maxLength: 200 },
  { name: 'aboutTaglineDescription', label: 'About tagline description', maxLength: 300, rows: 2 },
]

const APPEARANCE_COLOR_FIELDS = [
  { name: 'primaryColor', label: 'Primary system color', defaultColor: '#2563eb' },
  { name: 'backgroundColor', label: 'Page background color', defaultColor: '#f4f7fb' },
  { name: 'headerBackgroundColor', label: 'Header background color', defaultColor: '#ffffff' },
  { name: 'headerTextColor', label: 'Header text color', defaultColor: '#1e293b' },
  { name: 'footerBackgroundColor', label: 'Footer background color', defaultColor: '#ffffff' },
  { name: 'footerTextColor', label: 'Footer text color', defaultColor: '#475569' },
  { name: 'cardBackgroundColor', label: 'Box and card background color', defaultColor: '#ffffff' },
  { name: 'textColor', label: 'Main text color', defaultColor: '#1e293b' },
  { name: 'animationColor', label: 'Animation highlight color', defaultColor: '#2563eb' },
]

function getAppearanceForm(appearance) {
  return {
    ...Object.fromEntries(
      APPEARANCE_COLOR_FIELDS.map(({ name, defaultColor }) => [
        name,
        appearance[name] || DEFAULT_APPEARANCE[name] || defaultColor,
      ]),
    ),
    imageBrightness: appearance.imageBrightness ?? DEFAULT_APPEARANCE.imageBrightness,
    animationsEnabled: appearance.animationsEnabled ?? DEFAULT_APPEARANCE.animationsEnabled,
    transitionDuration: appearance.transitionDuration ?? DEFAULT_APPEARANCE.transitionDuration,
    animationStyle: appearance.animationStyle ?? DEFAULT_APPEARANCE.animationStyle,
  }
}

function AppearanceSettings({ appearance, appearanceError, updateAppearance }) {
  const { t } = useLanguage()
  const [form, setForm] = useState(() => getAppearanceForm(appearance))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setSuccess('')
  }

  async function saveAppearance(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await updateAppearance({
        ...form,
        imageBrightness: Number(form.imageBrightness),
        animationsEnabled: form.animationsEnabled,
        transitionDuration: Number(form.transitionDuration),
      })
      setSuccess('Appearance settings saved and applied across the site.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to save appearance settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card appearance-settings-card mb-4" aria-labelledby="appearance-heading">
      <div className="card-body">
        <div className="mb-4">
          <h2 className="h5 mb-1" id="appearance-heading">{t('Site appearance')}</h2>
          <p className="text-secondary mb-0">{t('Customize site colors, animation style and highlight color, homepage hero-image brightness, and motion settings. Dark mode retains a high-contrast palette. Animation and transition duration ranges from 0 to 1000 ms.')}</p>
        </div>
        {appearanceError && <div className="alert alert-warning" role="status">{appearanceError}</div>}
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {success && <div className="alert alert-success" role="status">{success}</div>}
        <form onSubmit={saveAppearance}>
          <div className="row g-3 align-items-end">
            {APPEARANCE_COLOR_FIELDS.map(({ name, label }) => (
              <div className="col-sm-6 col-lg-3" key={name}>
                <label className="form-label fw-semibold" htmlFor={`site-${name}`}>{t(label)}</label>
                <div className="input-group">
                  <input aria-label={t(label)} className="form-control form-control-color" id={`site-${name}`} name={name} onChange={updateField} type="color" value={form[name]} />
                  <span className="input-group-text">{form[name]}</span>
                </div>
              </div>
            ))}
            <div className="col-12 col-lg-6">
              <label className="form-label fw-semibold" htmlFor="site-image-brightness">
                {t('Home hero image brightness')}: {form.imageBrightness}%
              </label>
              <input
                aria-label={t('Home hero image brightness')}
                className="form-range"
                id="site-image-brightness"
                max="150"
                min="50"
                name="imageBrightness"
                onChange={updateField}
                step="1"
                type="range"
                value={form.imageBrightness}
              />
            </div>
            <div className="col-12 col-lg-6">
              <div className="form-check form-switch">
                <input
                  checked={form.animationsEnabled}
                  className="form-check-input"
                  id="site-animations-enabled"
                  name="animationsEnabled"
                  onChange={(event) => {
                    setForm((current) => ({ ...current, animationsEnabled: event.target.checked }))
                    setSuccess('')
                  }}
                  type="checkbox"
                />
                <label className="form-check-label fw-semibold" htmlFor="site-animations-enabled">
                  {t('Enable site animations and transitions')}
                </label>
              </div>
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label fw-semibold" htmlFor="site-transition-duration">
                {t('Animation and transition duration')}: {form.transitionDuration} ms
              </label>
              <input
                aria-label={t('Animation and transition duration')}
                className="form-range"
                disabled={!form.animationsEnabled}
                id="site-transition-duration"
                max="1000"
                min="0"
                name="transitionDuration"
                onChange={updateField}
                step="25"
                type="range"
                value={form.transitionDuration}
              />
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label fw-semibold" htmlFor="site-animation-style">{t('Animation style')}</label>
              <select
                className="form-select"
                disabled={!form.animationsEnabled}
                id="site-animation-style"
                name="animationStyle"
                onChange={updateField}
                value={form.animationStyle}
              >
                <option value="fade">{t('Fade')}</option>
                <option value="slide">{t('Slide')}</option>
                <option value="scale">{t('Scale')}</option>
              </select>
            </div>
            <div className="col-12 d-flex flex-wrap gap-2">
              <button className="btn btn-primary" disabled={saving} type="submit">{t(saving ? 'Saving…' : 'Save appearance')}</button>
              <button className="btn btn-outline-secondary" onClick={() => { setForm(getAppearanceForm(DEFAULT_APPEARANCE)); setSuccess('') }} type="button">{t('Use defaults')}</button>
            </div>
          </div>
        </form>
        <div
          className="appearance-preview mt-4"
          style={{
            '--preview-primary': form.primaryColor,
            '--preview-background': form.backgroundColor,
            '--preview-header-background': form.headerBackgroundColor,
            '--preview-header-text': form.headerTextColor,
            '--preview-footer-background': form.footerBackgroundColor,
            '--preview-footer-text': form.footerTextColor,
            '--preview-card-background': form.cardBackgroundColor,
            '--preview-text': form.textColor,
            '--preview-image-brightness': `${form.imageBrightness}%`,
          }}
        >
          <span className="badge">{t('Preview')}</span>
          <div className="appearance-preview-header mt-3">{t('Header preview')}</div>
          <div className="appearance-preview-card">
            <h3 className="h5 mb-1">{t('A consistent look across the platform')}</h3>
            <p className="mb-3">{t('The primary color updates links, buttons, and highlights.')}</p>
            <button
              className="btn btn-primary btn-sm site-animation-preview"
              data-animation-style={form.animationStyle}
              data-site-motion={form.animationsEnabled ? 'on' : 'off'}
              style={{
                '--site-animation-color': form.animationColor,
                '--site-animation-color-rgb': form.animationColor.match(/[0-9a-f]{2}/gi)
                  .map((part) => Number.parseInt(part, 16))
                  .join(', '),
              }}
              type="button"
            >
              Example action
            </button>
            <img
              alt={t('Brightness preview')}
              className="appearance-preview-image"
              src={appearance.heroImageUrl || DEFAULT_APPEARANCE.heroImageUrl}
            />
          </div>
          <div className="appearance-preview-footer">{t('Footer preview')}</div>
        </div>
      </div>
    </section>
  )
}

function getWebsiteContent(appearance) {
  return Object.fromEntries(
    [...WEBSITE_CONTENT_FIELDS.map(({ name }) => name), 'logoUrl', 'heroImageUrl']
      .map((field) => [field, appearance[field] ?? DEFAULT_APPEARANCE[field]]),
  )
}

function WebsiteContentSettings({ appearance, appearanceError, updateAppearance, uploadAppearanceImage }) {
  const { t } = useLanguage()
  const [edited, setEdited] = useState({})
  const [saving, setSaving] = useState(false)
  const [uploadingField, setUploadingField] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const form = { ...getWebsiteContent(appearance), ...edited }

  function updateField(event) {
    setEdited((current) => ({ ...current, [event.target.name]: event.target.value }))
    setSuccess('')
  }

  async function saveContent(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await updateAppearance(form)
      setEdited({})
      setSuccess(t('Website content saved and applied across the site.'))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || t('Unable to save website content.'))
    } finally {
      setSaving(false)
    }
  }

  async function uploadImage(field, event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setUploadingField(field)
    setError('')
    setSuccess('')
    try {
      const updatedAppearance = await uploadAppearanceImage(field, file)
      setEdited((current) => ({ ...current, [field]: updatedAppearance[field] }))
      setSuccess(t('Image uploaded and applied. Save any text changes separately.'))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || t('Unable to upload the image.'))
    } finally {
      setUploadingField('')
    }
  }

  return (
    <section className="card mb-4" aria-labelledby="website-content-heading">
      <div className="card-body">
        <div className="mb-4">
          <h2 className="h5 mb-1" id="website-content-heading">{t('Website branding and content')}</h2>
          <p className="text-secondary mb-0">{t('Update the public website name, page title, home page copy, and images. Uploaded images must be JPEG, PNG, or WebP and no larger than 5 MB.')}</p>
        </div>
        {appearanceError && <div className="alert alert-warning" role="status">{appearanceError}</div>}
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {success && <div className="alert alert-success" role="status">{success}</div>}
        <form onSubmit={saveContent}>
          <div className="row g-3">
            {WEBSITE_CONTENT_FIELDS.map(({ name, label, maxLength, rows }) => (
              <div className={rows && rows >= 5 ? 'col-12' : rows ? 'col-12 col-lg-6' : 'col-12 col-md-6'} key={name}>
                <label className="form-label fw-semibold" htmlFor={`website-${name}`}>{t(label)}</label>
                {rows ? (
                  <textarea
                    className="form-control"
                    id={`website-${name}`}
                    maxLength={maxLength}
                    name={name}
                    onChange={updateField}
                    required={['pageDescription', 'heroTitle', 'heroDescription', 'aboutTitle', 'aboutContent'].includes(name)}
                    rows={rows}
                    value={form[name]}
                  />
                ) : (
                  <input
                    className="form-control"
                    id={`website-${name}`}
                    maxLength={maxLength}
                    name={name}
                    onChange={updateField}
                    required={['brandName', 'pageTitle', 'headerSubtitle'].includes(name)}
                    type="text"
                    value={form[name]}
                  />
                )}
              </div>
            ))}

            <div className="col-12 col-lg-6">
              <label className="form-label fw-semibold" htmlFor="website-logo-url">{t('Logo image URL')}</label>
              <input className="form-control" id="website-logo-url" maxLength="2048" name="logoUrl" onChange={updateField} type="text" value={form.logoUrl} />
              <div className="d-flex align-items-center gap-3 mt-2">
                <img alt={t('Website logo preview')} src={form.logoUrl || DEFAULT_APPEARANCE.logoUrl} style={{ width: 64, height: 64, objectFit: 'contain' }} />
                <label className="btn btn-outline-secondary btn-sm mb-0" htmlFor="website-logo-upload">
                  {t(uploadingField === 'logoUrl' ? 'Uploading…' : 'Upload logo')}
                </label>
                <input accept="image/jpeg,image/png,image/webp" className="visually-hidden" disabled={Boolean(uploadingField)} id="website-logo-upload" onChange={(event) => uploadImage('logoUrl', event)} type="file" />
              </div>
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label fw-semibold" htmlFor="website-hero-image-url">{t('Home hero image URL')}</label>
              <input className="form-control" id="website-hero-image-url" maxLength="2048" name="heroImageUrl" onChange={updateField} type="text" value={form.heroImageUrl} />
              <div className="d-flex align-items-center gap-3 mt-2">
                <img alt={t('Home hero image preview')} src={form.heroImageUrl || DEFAULT_APPEARANCE.heroImageUrl} style={{ width: 96, height: 64, objectFit: 'cover', borderRadius: 6 }} />
                <label className="btn btn-outline-secondary btn-sm mb-0" htmlFor="website-hero-upload">
                  {t(uploadingField === 'heroImageUrl' ? 'Uploading…' : 'Upload hero image')}
                </label>
                <input accept="image/jpeg,image/png,image/webp" className="visually-hidden" disabled={Boolean(uploadingField)} id="website-hero-upload" onChange={(event) => uploadImage('heroImageUrl', event)} type="file" />
              </div>
            </div>
          </div>
          <div className="d-flex flex-wrap gap-2 mt-4">
            <button className="btn btn-primary" disabled={saving || Boolean(uploadingField)} type="submit">{t(saving ? 'Saving…' : 'Save website content')}</button>
            <button
              className="btn btn-outline-secondary"
              onClick={() => { setEdited(getWebsiteContent(DEFAULT_APPEARANCE)); setSuccess('') }}
              type="button"
            >
              {t('Use default website content')}
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}

function MaintenanceSettings({ maintenance, maintenanceError, updateMaintenance }) {
  const { t } = useLanguage()
  const [enabled, setEnabled] = useState(maintenance.enabled)
  const [message, setMessage] = useState(maintenance.message || DEFAULT_MAINTENANCE_MESSAGE)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function saveMaintenance(event) {
    event.preventDefault()
    if (enabled && !maintenance.enabled
      && !window.confirm(t('Enable maintenance mode? Non-admin access will be blocked until it is turned off.'))) return

    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await updateMaintenance({ enabled, message })
      setSuccess(t(enabled ? 'Maintenance mode is on. Non-admin users will see the maintenance message.' : 'Maintenance mode is off.'))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to update maintenance mode.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card maintenance-settings-card mb-4" aria-labelledby="maintenance-heading">
      <div className="card-body">
        <div className="mb-4">
          <h2 className="h5 mb-1" id="maintenance-heading">{t('Maintenance mode')}</h2>
          <p className="text-secondary mb-0">{t('Turn off access for non-admin users during scheduled maintenance. Admin access stays available.')}</p>
        </div>
        {maintenanceError && <div className="alert alert-warning" role="status">{maintenanceError}</div>}
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {success && <div className="alert alert-success" role="status">{success}</div>}
        <form onSubmit={saveMaintenance}>
          <div className="form-check form-switch mb-3">
            <input
              checked={enabled}
              className="form-check-input"
              id="maintenance-enabled"
              onChange={(event) => { setEnabled(event.target.checked); setSuccess(''); setError('') }}
              type="checkbox"
            />
            <label className="form-check-label fw-semibold" htmlFor="maintenance-enabled">
              {t(enabled ? 'Maintenance mode is on' : 'Maintenance mode is off')}
            </label>
          </div>
          <label className="form-label fw-semibold" htmlFor="maintenance-message">{t('Message shown to users')}</label>
          <textarea
            className="form-control mb-3"
            id="maintenance-message"
            maxLength="500"
            onChange={(event) => { setMessage(event.target.value); setSuccess(''); setError('') }}
            required
            rows="3"
            value={message}
          />
          <button className="btn btn-primary" disabled={saving} type="submit">
            {t(saving ? 'Saving…' : enabled && !maintenance.enabled ? 'Enable maintenance mode'
              : !enabled && maintenance.enabled ? 'Disable maintenance mode' : 'Save maintenance settings')}
          </button>
        </form>
      </div>
    </section>
  )
}

function AccountSecuritySettings() {
  const { t } = useLanguage()
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')
  const [username, setUsername] = useState('')
  const [resetSending, setResetSending] = useState(false)
  const [resetError, setResetError] = useState('')
  const [resetNotice, setResetNotice] = useState('')
  const [resetCredentials, setResetCredentials] = useState(null)
  const [showTemporaryPassword, setShowTemporaryPassword] = useState(false)
  const [temporaryPasswordCopied, setTemporaryPasswordCopied] = useState(false)

  async function changeOwnPassword(event) {
    event.preventDefault()
    setPasswordError('')
    setPasswordNotice('')
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError(t('The new password and confirmation do not match.'))
      return
    }
    const policyError = getPasswordPolicyError(passwordForm.newPassword)
    if (policyError) {
      setPasswordError(t(policyError))
      return
    }

    setPasswordSaving(true)
    try {
      await userService.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      })
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
      setPasswordNotice(t('Your password has been changed.'))
    } catch (requestError) {
      setPasswordError(t(requestError.response?.data?.message || requestError.message || 'Unable to change your password.'))
    } finally {
      setPasswordSaving(false)
    }
  }

  async function sendUserReset(event) {
    event.preventDefault()
    setResetError('')
    setResetNotice('')
    setResetCredentials(null)
    setShowTemporaryPassword(false)
    setTemporaryPasswordCopied(false)
    setResetSending(true)
    try {
      const response = await adminService.requestUserPasswordReset(username.trim())
      if (typeof response.data?.temporaryPassword !== 'string' || !response.data.temporaryPassword) {
        setResetError(t('The server did not return a temporary password. Please try again.'))
        return
      }
      setResetNotice(t(response.data?.message || 'A temporary password was generated. Give it to the user directly and ask them to change it and remember their new password.'))
      setResetCredentials({
        username: response.data?.username || username.trim(),
        temporaryPassword: response.data.temporaryPassword,
      })
      setUsername('')
    } catch (requestError) {
      setResetError(t(requestError.response?.data?.message || 'Unable to generate a temporary password. Please try again later.'))
    } finally {
      setResetSending(false)
    }
  }

  async function copyTemporaryPassword() {
    try {
      await navigator.clipboard.writeText(resetCredentials.temporaryPassword)
      setTemporaryPasswordCopied(true)
      window.setTimeout(() => setTemporaryPasswordCopied(false), 1500)
    } catch {
      setResetError(t('Unable to copy to clipboard. Please copy the value manually.'))
    }
  }

  return (
    <div className="row g-4 mb-4">
      <div className="col-lg-6">
        <section className="card h-100" aria-labelledby="admin-password-heading">
          <div className="card-body">
            <h2 className="h5 mb-1" id="admin-password-heading">{t('Change your password')}</h2>
            <p className="text-secondary">{t('Verify your current password before choosing a new one.')}</p>
            {passwordError && <div className="alert alert-danger" role="alert">{passwordError}</div>}
            {passwordNotice && <div className="alert alert-success" role="status">{passwordNotice}</div>}
            <form className="vstack gap-3" onSubmit={changeOwnPassword}>
              <PasswordInput
                autoComplete="current-password"
                id="settings-current-password"
                label={t('Current password')}
                onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                required
                value={passwordForm.currentPassword}
              />
              <PasswordInput
                autoComplete="new-password"
                hint={PASSWORD_HINT}
                id="settings-new-password"
                label={t('New password')}
                maxLength={200}
                minLength={8}
                onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                pattern={PASSWORD_PATTERN}
                required
                title={PASSWORD_HINT}
                value={passwordForm.newPassword}
              />
              <PasswordInput
                autoComplete="new-password"
                id="settings-confirm-password"
                label={t('Confirm new password')}
                maxLength={200}
                minLength={8}
                onChange={(event) => setPasswordForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                pattern={PASSWORD_PATTERN}
                required
                title={PASSWORD_HINT}
                value={passwordForm.confirmPassword}
              />
              <div>
                <button className="btn btn-primary" disabled={passwordSaving} type="submit">
                  {t(passwordSaving ? 'Updating…' : 'Update password')}
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
      <div className="col-lg-6">
        <section className="card h-100" aria-labelledby="user-password-reset-heading">
          <div className="card-body">
            <h2 className="h5 mb-1" id="user-password-reset-heading">{t('Reset a user password')}</h2>
            <p className="text-secondary">{t('Enter a username to generate a temporary password. Share it directly with the user; they should sign in, change it immediately, and remember their new password.')}</p>
            {resetError && <div className="alert alert-danger" role="alert">{resetError}</div>}
            {resetNotice && <div className="alert alert-success" role="status">{resetNotice}</div>}
            {resetCredentials?.temporaryPassword && (
              <div className="mb-3">
                <label className="form-label" htmlFor="reset-temporary-password">{t('Temporary password for')} {resetCredentials.username}</label>
                <div className="input-group">
                  <input
                    className="form-control"
                    id="reset-temporary-password"
                    readOnly
                    type={showTemporaryPassword ? 'text' : 'password'}
                    value={resetCredentials.temporaryPassword}
                  />
                  <button className="btn btn-outline-secondary" onClick={() => setShowTemporaryPassword((current) => !current)} type="button">
                    {t(showTemporaryPassword ? 'Hide' : 'Show')}
                  </button>
                  <button className="btn btn-outline-secondary" onClick={copyTemporaryPassword} type="button">
                    {t(temporaryPasswordCopied ? 'Copied' : 'Copy')}
                  </button>
                </div>
              </div>
            )}
            <form className="vstack gap-3" onSubmit={sendUserReset}>
              <div>
                <label className="form-label" htmlFor="reset-user-username">{t('Username')}</label>
                <input
                  autoComplete="off"
                  className="form-control"
                  id="reset-user-username"
                  maxLength="60"
                  onChange={(event) => {
                    setUsername(event.target.value)
                    setResetCredentials(null)
                    setResetNotice('')
                  }}
                  required
                  value={username}
                />
              </div>
              <div>
                <button className="btn btn-outline-primary" disabled={resetSending} type="submit">
                  {t(resetSending ? 'Generating…' : 'Generate temporary password')}
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  )
}

function ChatAvailabilitySettings() {
  const { t } = useLanguage()
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    adminService.getChatSettings()
      .then((response) => {
        if (active) setEnabled(response.data?.enabled !== false)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || t('Unable to load chat settings.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [t])

  async function update(event) {
    const nextEnabled = event.target.checked
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await adminService.updateChatSettings(nextEnabled)
      setEnabled(response.data?.enabled === true)
      setNotice(t(nextEnabled ? 'Chat is enabled for all users.' : 'Chat is disabled for all users.'))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || t('Unable to update chat settings.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card mb-4" aria-labelledby="chat-availability-heading">
      <div className="card-body">
        <h2 className="h5 mb-1" id="chat-availability-heading">{t('Chat availability')}</h2>
        <p className="text-secondary">{t('Disable group and private chat platform-wide when needed.')}</p>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {notice && <div className="alert alert-success" role="status">{notice}</div>}
        <div className="form-check form-switch">
          <input
            checked={enabled}
            className="form-check-input"
            disabled={loading || saving || Boolean(error && loading)}
            id="chat-enabled"
            onChange={update}
            type="checkbox"
          />
          <label className="form-check-label fw-semibold" htmlFor="chat-enabled">
            {t(loading ? 'Loading chat settings…' : enabled ? 'Chat is enabled' : 'Chat is disabled')}
          </label>
        </div>
      </div>
    </section>
  )
}

function PaymentSettings() {
  const { t } = useLanguage()
  const [settings, setSettings] = useState({ paymentsEnabled: false, subscriptionPriceETB: '10' })
  const [telebirrConfigured, setTelebirrConfigured] = useState(false)
  const [telebirrCredentialsConfigured, setTelebirrCredentialsConfigured] = useState(false)
  const [telebirrCallbackConfigured, setTelebirrCallbackConfigured] = useState(false)
  const [telebirrEnvironment, setTelebirrEnvironment] = useState('sandbox')
  const [telebirrConfigurationIssues, setTelebirrConfigurationIssues] = useState([])
  const [loading, setLoading] = useState(true)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    adminService.getPaymentSettings()
      .then((response) => {
        if (!active) return
        const paymentSettings = response.data?.settings
        if (paymentSettings) {
          setSettings({
            paymentsEnabled: paymentSettings.paymentsEnabled === true,
            subscriptionPriceETB: String(paymentSettings.subscriptionPriceETB ?? 10),
          })
        }
        setTelebirrConfigured(response.data?.providers?.telebirrConfigured === true)
        setTelebirrCredentialsConfigured(response.data?.providers?.telebirrCredentialsConfigured === true)
        setTelebirrCallbackConfigured(response.data?.providers?.telebirrCallbackConfigured === true)
        setTelebirrEnvironment(response.data?.providers?.telebirrEnvironment || 'sandbox')
        setTelebirrConfigurationIssues(response.data?.providers?.telebirrConfigurationIssues || [])
        setSettingsLoaded(true)
      })
      .catch((requestError) => {
        if (!active) return
        setError(requestError.response?.status === 401
          ? t('Your admin session has expired. Sign in again to change payment settings.')
          : requestError.response?.data?.message || requestError.message || t('Unable to load payment settings.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [t])

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await adminService.updatePaymentSettings({
        paymentsEnabled: settings.paymentsEnabled,
        subscriptionPriceETB: Number(settings.subscriptionPriceETB),
      })
      const paymentSettings = response.data?.settings
      if (paymentSettings) {
        setSettings({
          paymentsEnabled: paymentSettings.paymentsEnabled === true,
          subscriptionPriceETB: String(paymentSettings.subscriptionPriceETB ?? 10),
        })
      }
      setTelebirrConfigured(response.data?.providers?.telebirrConfigured === true)
      setTelebirrCredentialsConfigured(response.data?.providers?.telebirrCredentialsConfigured === true)
      setTelebirrCallbackConfigured(response.data?.providers?.telebirrCallbackConfigured === true)
      setTelebirrEnvironment(response.data?.providers?.telebirrEnvironment || 'sandbox')
      setTelebirrConfigurationIssues(response.data?.providers?.telebirrConfigurationIssues || [])
      setNotice(t('Payment settings saved.'))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || t('Unable to save payment settings.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card mb-4" aria-labelledby="payment-settings-heading">
      <div className="card-body">
        <h2 className="h5 mb-1" id="payment-settings-heading">{t('Payment settings')}</h2>
        <p className="text-secondary">{t('Control material-subscription payments and set the subscription price.')}</p>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {notice && <div className="alert alert-success" role="status">{notice}</div>}
        {settingsLoaded && !telebirrConfigured && (
          <div className="alert alert-warning" role="status">
            <p className="mb-1">{t('Telebirr is not configured. Add the merchant credentials and public callback URL on the server before enabling payments.')}</p>
            <p className="mb-1">
              {t('Merchant credentials')}: {t(telebirrCredentialsConfigured ? 'Configured' : 'Missing or invalid')}
              {' · '}
              {t('Public HTTPS callback')}: {t(telebirrCallbackConfigured ? 'Configured' : 'Missing or invalid')}
              {' · '}
              {t('Environment')}: {t(telebirrEnvironment)}
            </p>
            {telebirrConfigurationIssues.length > 0 && (
              <ul className="mb-0 ps-3">
                {telebirrConfigurationIssues.map((issue) => <li key={issue}>{t(issue)}</li>)}
              </ul>
            )}
          </div>
        )}
        {settingsLoaded && telebirrConfigured && (
          <div className="small text-secondary mb-3">
            {t('Telebirr credentials and public HTTPS callback are configured.')}
            {' · '}
            {t('Environment')}: {t(telebirrEnvironment)}
          </div>
        )}
        <form className="vstack gap-3" onSubmit={save}>
          <div className="form-check form-switch">
            <input
              checked={settings.paymentsEnabled}
              className="form-check-input"
              disabled={loading || saving || !settingsLoaded || (!telebirrConfigured && !settings.paymentsEnabled)}
              id="payments-enabled"
              onChange={(event) => {
                setSettings((current) => ({ ...current, paymentsEnabled: event.target.checked }))
                setNotice('')
              }}
              type="checkbox"
            />
            <label className="form-check-label fw-semibold" htmlFor="payments-enabled">
              {t(settings.paymentsEnabled ? 'Payments are enabled' : 'Payments are disabled')}
            </label>
          </div>
          <div className="col-12 col-md-6 col-lg-4">
            <label className="form-label fw-semibold" htmlFor="subscription-price-etb">{t('Subscription price (ETB)')}</label>
            <input
              className="form-control"
              disabled={loading || saving || !settingsLoaded}
              id="subscription-price-etb"
              max="1000000"
              min="0.01"
              onChange={(event) => {
                setSettings((current) => ({ ...current, subscriptionPriceETB: event.target.value }))
                setNotice('')
              }}
              required
              step="0.01"
              type="number"
              value={settings.subscriptionPriceETB}
            />
          </div>
          <div>
            <button className="btn btn-primary" disabled={loading || saving || !settingsLoaded} type="submit">
              {t(saving ? 'Saving…' : loading ? 'Loading payment settings…' : settingsLoaded ? 'Save payment settings' : 'Payment settings unavailable')}
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}

function SystemSettings() {
  const { t } = useLanguage()
  const {
    appearance,
    appearanceError,
    updateAppearance,
    uploadAppearanceImage,
    maintenance,
    maintenanceLoading,
    maintenanceError,
    updateMaintenance,
  } = useTheme()

  return (
    <section className="system-settings-page">
      <div className="mb-4">
        <h1 className="h3 mb-1">{t('System settings')}</h1>
        <p className="text-secondary mb-0">{t('Manage the platform appearance and other system values.')}</p>
      </div>
      <AppearanceSettings
        key={[
          ...APPEARANCE_COLOR_FIELDS.map(({ name }) => appearance[name]),
          appearance.imageBrightness,
          appearance.animationsEnabled,
          appearance.transitionDuration,
        ].join('-')}
        appearance={appearance}
        appearanceError={appearanceError}
        updateAppearance={updateAppearance}
      />
      <WebsiteContentSettings
        appearance={appearance}
        appearanceError={appearanceError}
        updateAppearance={updateAppearance}
        uploadAppearanceImage={uploadAppearanceImage}
      />
      {maintenanceLoading ? (
        <div className="card card-body mb-4 text-secondary" role="status">{t('Loading maintenance settings…')}</div>
      ) : (
        <MaintenanceSettings
          maintenance={maintenance}
          maintenanceError={maintenanceError}
          updateMaintenance={updateMaintenance}
        />
      )}
      <PaymentSettings />
      <ChatAvailabilitySettings />
      <AccountSecuritySettings />
    </section>
  )
}

export default SystemSettings
