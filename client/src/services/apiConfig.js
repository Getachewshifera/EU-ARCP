const LOCAL_API_URL = 'http://localhost:5000'
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()

if (import.meta.env.PROD && !configuredApiUrl) {
  throw new Error('VITE_API_URL must be set for production builds.')
}

const apiUrl = new URL(
  configuredApiUrl || LOCAL_API_URL,
  import.meta.env.PROD ? window.location.origin : LOCAL_API_URL,
)

if (!['http:', 'https:'].includes(apiUrl.protocol)
  || apiUrl.username
  || apiUrl.password
  || apiUrl.search
  || apiUrl.hash) {
  throw new Error('VITE_API_URL must be a valid HTTP(S) URL without credentials, query, or hash.')
}

const apiPath = apiUrl.pathname.replace(/\/+$/, '')
const normalizedApiPath = apiPath.endsWith('/api') ? apiPath : `${apiPath}/api`

export const API_BASE_URL = `${apiUrl.origin}${normalizedApiPath}`
export const API_ORIGIN = apiUrl.origin
