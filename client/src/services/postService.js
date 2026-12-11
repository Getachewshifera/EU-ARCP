import api from './api.js'
import { API_BASE_URL } from './apiConfig.js'

function getImageUrl(id) {
  return `${API_BASE_URL}/posts/${encodeURIComponent(id)}/image`
}

const postService = {
  listPublished() {
    return api.get('/posts')
  },

  getAdminImage(id) {
    return api.get(`/posts/admin/${encodeURIComponent(id)}/image`, { responseType: 'blob' })
  },

  getImageUrl,
}

export default postService
