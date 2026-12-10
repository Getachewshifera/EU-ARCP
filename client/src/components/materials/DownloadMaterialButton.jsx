// Purpose: Opens or downloads an authorized learning resource.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import materialService from '../../services/materialService.js'
import useLanguage from '../../hooks/useLanguage.js'
import useAuth from '../../hooks/useAuth.js'

function getPayload(response) {
  return response?.data?.data ?? response?.data
}

function DownloadMaterialButton({ materialId, fileName }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [paymentRequired, setPaymentRequired] = useState(null)

  function showRequestError(requestError) {
    const data = requestError.response?.data
    if (data?.code === 'PAYMENT_REQUIRED') {
      setPaymentRequired(data)
      setError('')
      return
    }
    setPaymentRequired(null)
    setError(data?.message || requestError.message || 'Unable to access this material.')
  }

  async function openResource() {
    const resourceWindow = window.open('about:blank', '_blank')
    if (!resourceWindow) {
      setError('Allow pop-ups to open this material.')
      return
    }

    resourceWindow.opener = null
    setBusyAction('open')
    setError('')
    let objectUrl = ''
    try {
      const payload = getPayload(await materialService.getOpenUrl(materialId))
      setPaymentRequired(null)
      if (payload?.url) {
        resourceWindow.location.replace(payload.url)
      } else if (payload?.legacy) {
        const fileResponse = await materialService.getLegacyPreview(materialId)
        objectUrl = URL.createObjectURL(fileResponse.data)
        resourceWindow.location.replace(objectUrl)
        const cleanupTimer = window.setInterval(() => {
          if (resourceWindow.closed) {
            URL.revokeObjectURL(objectUrl)
            window.clearInterval(cleanupTimer)
          }
        }, 1000)
      } else {
        throw new Error('The server did not return a resource link.')
      }
    } catch (requestError) {
      resourceWindow.close()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      showRequestError(requestError)
    } finally {
      setBusyAction('')
    }
  }

  async function downloadResource() {
    setBusyAction('download')
    setError('')
    try {
      const payload = getPayload(await materialService.getDownloadUrl(materialId))
      setPaymentRequired(null)
      if (payload?.url) {
        window.location.assign(payload.url)
      } else if (payload?.legacy) {
        const fileResponse = await materialService.getLegacyFile(materialId)
        const objectUrl = URL.createObjectURL(fileResponse.data)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = fileName || 'material'
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      } else {
        throw new Error('The server did not return a temporary download link.')
      }
    } catch (requestError) {
      showRequestError(requestError)
    } finally {
      setBusyAction('')
    }
  }

  return (
    <div className="d-flex flex-wrap align-items-start gap-2">
      <button className="btn btn-outline-primary" type="button" disabled={Boolean(busyAction) || !materialId} onClick={openResource}>
        {t(busyAction === 'open' ? 'Opening…' : 'Open')}
      </button>
      <button className="btn btn-primary" type="button" disabled={Boolean(busyAction) || !materialId} onClick={downloadResource}>
        {t(busyAction === 'download' ? 'Preparing download…' : 'Download')}
      </button>
      {error && <span className="small text-danger w-100" role="alert">{t(error)}</span>}
      {paymentRequired && (
        <div className="alert alert-warning w-100 mb-0" role="status">
          <p className="mb-2">
            {t(paymentRequired.message)}
            {Number.isFinite(Number(paymentRequired.priceETB)) && (
              <> {t('Subscription price')}: {paymentRequired.priceETB} ETB.</>
            )}
          </p>
          {['student', 'lecturer'].includes(user?.role) ? (
            <Link className="btn btn-primary btn-sm" to={`/${user.role}/subscription`}>
              {t('View subscription and pay')}
            </Link>
          ) : (
            <Link className="btn btn-primary btn-sm" to="/login">
              {t('Sign in to subscribe')}
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

export default DownloadMaterialButton
