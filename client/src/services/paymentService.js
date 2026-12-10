import api from './api.js'

const paymentPath = '/payments'

const paymentService = {
  getStatus() {
    return api.get(`${paymentPath}/status`)
  },
  createCheckout() {
    return api.post(`${paymentPath}/checkout`, { provider: 'telebirr' })
  },
  getPaymentStatus(paymentId) {
    return api.get(`${paymentPath}/${encodeURIComponent(paymentId)}/status`)
  },
  getTelebirrOrderStatus(orderId) {
    return api.get(`${paymentPath}/telebirr/status/${encodeURIComponent(orderId)}`)
  },
}

export default paymentService
