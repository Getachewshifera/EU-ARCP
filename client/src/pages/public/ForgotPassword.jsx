// Purpose: Starts the password recovery process.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthPage from '../../components/auth/AuthPage.jsx'
import authService from '../../services/authService.js'
import useLanguage from '../../hooks/useLanguage.js'

function ForgotPassword() {
  const { t } = useLanguage()
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  async function submit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const response = await authService.forgotPassword({ username: username.trim() })
      const notice = response.data?.message || 'Verification code sent to your registered email address.'
      navigate(`/verify-otp?username=${encodeURIComponent(username.trim())}&purpose=password-reset`, {
        state: { notice },
      })
    } catch (requestError) {
      setError(t(requestError.response?.data?.message || 'Unable to send verification code. Please try again later.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPage description="We’ll send a verification code to your registered email." title="Reset your password">
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <form className="vstack gap-3" onSubmit={submit}>
        <div>
          <label className="form-label" htmlFor="forgot-username">{t('Username')}</label>
          <input autoComplete="username" className="form-control" id="forgot-username" maxLength="60" onChange={(event) => setUsername(event.target.value)} required value={username} />
        </div>
        <button className="btn btn-primary" disabled={submitting} type="submit">
          {t(submitting ? 'Sending code…' : 'Send verification code')}
        </button>
      </form>
    </AuthPage>
  )
}

export default ForgotPassword
