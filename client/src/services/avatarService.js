import api from './api.js'

const signedUrlCache = new Map()
const signedUrlRequests = new Map()
const SIGNED_URL_REFRESH_MARGIN_MS = 30_000
const DEFAULT_SIGNED_URL_TTL_MS = 5 * 60 * 1000

export async function resolveProfilePhotoUrl(userId, profilePhoto, { forceRefresh = false } = {}) {
  if (!userId || !profilePhoto) return ''

  const cacheKey = `${String(userId)}:${String(profilePhoto)}`
  const cached = signedUrlCache.get(cacheKey)
  if (!forceRefresh && cached && cached.expiresAt - Date.now() > SIGNED_URL_REFRESH_MARGIN_MS) {
    return cached.url
  }
  if (!forceRefresh && signedUrlRequests.has(cacheKey)) {
    return signedUrlRequests.get(cacheKey)
  }
  if (forceRefresh) signedUrlCache.delete(cacheKey)

  const request = (async () => {
    const response = await api.get(`/users/${encodeURIComponent(String(userId))}/avatar-url`)
    const payload = response.data?.data ?? response.data ?? {}
    if (typeof payload.url !== 'string' || !payload.url) {
      throw new Error('The profile photo URL was not returned by the server.')
    }
    const parsedExpiry = Date.parse(payload.expiresAt)
    const expiresAt = Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + DEFAULT_SIGNED_URL_TTL_MS
    signedUrlCache.set(cacheKey, { url: payload.url, expiresAt })
    return payload.url
  })()
  if (!forceRefresh) signedUrlRequests.set(cacheKey, request)
  try {
    return await request
  } finally {
    if (signedUrlRequests.get(cacheKey) === request) signedUrlRequests.delete(cacheKey)
  }
}
