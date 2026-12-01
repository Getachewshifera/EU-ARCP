// Purpose: Verifies a one-time code during account or password recovery.
import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import AuthPage from '../../components/auth/AuthPage.jsx'
import authService from '../../services/authService.js'
import useLanguage from '../../hooks/useLanguage.js'

function VerifyOTP() {
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const email = searchParams.get('email') || ''
  const username = searchParams.get('username') || ''
  const purpose = searchParams.get('purpose') || 'registration'
  const isPasswordReset = purpose === 'password-reset'
  const identityMissing = isPasswordReset ? !username : !email
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  async function submit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const response = await authService.verifyOtp(isPasswordReset
        ? { username, otp, purpose }
        : { email, otp, purpose })
      const payload = response.data?.data ?? response.data ?? {}
      if (isPasswordReset) {
        const token = payload.resetToken ?? payload.token ?? ''
        navigate(`/reset-password?username=${encodeURIComponent(username)}&token=${encodeURIComponent(token)}`)
      } else {
        navigate(`/registration-status?email=${encodeURIComponent(email)}`)
      }
    } catch (requestError) {
      setError(t(requestError.response?.data?.message || requestError.message || 'Unable to verify this code.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPage description="Enter the verification code sent to your email address." title="Verify your email">
      {location.state?.notice && <div className="alert alert-success" role="status">{t(location.state.notice)}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {identityMissing && (
        <div className="alert alert-warning" role="alert">
          {isPasswordReset
            ? <>{t('A username is required.')} <Link to="/forgot-password">{t('Request a verification code')}</Link>.</>
            : <>{t('An email address is required.')} <Link to="/register">{t('Start registration')}</Link>.</>}
        </div>
      )}
      <form className="vstack gap-3" onSubmit={submit}>
        <div>
          <label className="form-label" htmlFor="verification-code">{t('Verification code')}</label>
          <input autoComplete="one-time-code" className="form-control form-control-lg text-center" id="verification-code" inputMode="numeric" maxLength="6" onChange={(event) => setOtp(event.target.value.trim())} pattern="[0-9]{6}" required value={otp} />
        </div>
        <button className="btn btn-primary" disabled={submitting || identityMissing} type="submit">
          {t(submitting ? 'Verifying…' : 'Verify code')}
        </button>
      </form>
    </AuthPage>
  )
}

export default VerifyOTP
