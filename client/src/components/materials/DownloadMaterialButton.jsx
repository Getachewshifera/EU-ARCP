// Purpose: Opens or downloads an authorized learning resource.
import { useState } from 'react'
import materialService from '../../services/materialService.js'
import useLanguage from '../../hooks/useLanguage.js'

function getPayload(response) {
  return response?.data?.data ?? response?.data
}

function DownloadMaterialButton({ materialId, fileName }) {
  const { t } = useLanguage()
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')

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
      setError(requestError.response?.data?.message || requestError.message || 'Unable to open this material.')
    } finally {
      setBusyAction('')
    }
  }

  async function downloadResource() {
    setBusyAction('download')
    setError('')
    try {
      const payload = getPayload(await materialService.getDownloadUrl(materialId))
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
      setError(requestError.response?.data?.message || requestError.message || 'Unable to download this material.')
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
    </div>
  )
}

export default DownloadMaterialButton
