import { useEffect, useState } from 'react'
import { resolveProfilePhotoUrl } from '../../services/avatarService.js'

function ProfileAvatar({
  userId,
  profilePhoto,
  alt = '',
  className = '',
  style,
  width,
  height,
  loading = 'lazy',
  fallback = null,
}) {
  const [url, setUrl] = useState('')
  const [urlKey, setUrlKey] = useState('')
  const [retryKey, setRetryKey] = useState('')
  const [failedKey, setFailedKey] = useState('')
  const photoKey = userId && profilePhoto ? `${String(userId)}:${String(profilePhoto)}` : ''

  useEffect(() => {
    let active = true
    if (!photoKey) return () => { active = false }

    resolveProfilePhotoUrl(userId, profilePhoto, { forceRefresh: retryKey === photoKey })
      .then((signedUrl) => {
        if (active) {
          setUrl(signedUrl)
          setUrlKey(photoKey)
          setFailedKey((current) => (current === photoKey ? '' : current))
        }
      })
      .catch(() => {
        if (active) {
          setUrlKey(photoKey)
          setFailedKey(photoKey)
        }
      })

    return () => { active = false }
  }, [photoKey, profilePhoto, retryKey, userId])

  if (!photoKey || !url || urlKey !== photoKey || failedKey === photoKey) return fallback

  return (
    <img
      alt={alt}
      className={className}
      height={height}
      loading={loading}
      onError={() => {
        if (retryKey !== photoKey) setRetryKey(photoKey)
        else setFailedKey(photoKey)
      }}
      src={url}
      style={style}
      width={width}
    />
  )
}

export default ProfileAvatar
