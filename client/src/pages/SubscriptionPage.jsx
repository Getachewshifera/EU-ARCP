import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import paymentService from '../services/paymentService.js'
import useLanguage from '../hooks/useLanguage.js'

const MAX_STATUS_CHECKS = 6
const STATUS_CHECK_INTERVAL_MS = 10000

function responseData(response) {
  return response?.data?.data ?? response?.data ?? {}
}

function SubscriptionPage({ role }) {
  const { t } = useLanguage()
  const [searchParams, setSearchParams] = useSearchParams()
  const paymentId = searchParams.get('paymentId') || ''
  const merchantOrderId = searchParams.get('orderId') || ''
  const [overview, setOverview] = useState(null)
  const [payment, setPayment] = useState(null)
  const [loading, setLoading] = useState(true)
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  useEffect(() => {
    let active = true
    paymentService.getStatus()
      .then((response) => {
        if (active) setOverview(responseData(response))
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || t('Unable to load subscription status.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [t])

  useEffect(() => {
    if (!paymentId && !merchantOrderId) return undefined

    let active = true
    let timer
    let checks = 0
    setStatusMessage(t('Verifying your payment with Telebirr.'))

    async function checkStatus() {
      try {
        const response = paymentId
          ? await paymentService.getPaymentStatus(paymentId)
          : await paymentService.getTelebirrOrderStatus(merchantOrderId)
        const payload = responseData(response)
        if (!active) return
        setPayment(payload.payment || null)
        if (payload.payment?.status === 'paid') {
          setStatusMessage(t('Payment verified. Your subscription is active.'))
          setOverview((current) => ({
            ...current,
            hasActiveSubscription: true,
            subscriptionExpiresAt: payload.subscriptionExpiresAt || current?.subscriptionExpiresAt,
          }))
          return
        }
        if (payload.payment?.status === 'failed') {
          setStatusMessage(t('Telebirr could not complete this payment. You can try again.'))
          return
        }
        if (payload.payment?.status === 'expired') {
          setStatusMessage(t('This payment order expired. Start a new checkout to continue.'))
          return
        }
        checks += 1
        if (checks < MAX_STATUS_CHECKS) {
          timer = window.setTimeout(checkStatus, STATUS_CHECK_INTERVAL_MS)
        } else {
          setStatusMessage(t('Payment is still pending verification. Refresh the status later; do not pay again yet.'))
        }
      } catch (requestError) {
        if (active) setStatusMessage(requestError.response?.data?.message || t('Unable to verify payment status right now.'))
      }
    }

    void checkStatus()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [merchantOrderId, paymentId, t])

  async function beginCheckout() {
    setCheckoutLoading(true)
    setError('')
    try {
      const payload = responseData(await paymentService.createCheckout())
      if (typeof payload.checkoutUrl !== 'string' || !payload.checkoutUrl) {
        throw new Error(t('The server did not return a Telebirr checkout URL.'))
      }
      window.location.assign(payload.checkoutUrl)
    } catch (requestError) {
      const data = requestError.response?.data
      if (data?.paymentId || data?.merchantOrderId) {
        const nextParams = new URLSearchParams()
        if (data.paymentId) nextParams.set('paymentId', data.paymentId)
        if (data.merchantOrderId) nextParams.set('orderId', data.merchantOrderId)
        setSearchParams(nextParams)
      }
      setError(data?.message || requestError.message || t('Unable to start Telebirr checkout.'))
    } finally {
      setCheckoutLoading(false)
    }
  }

  const hasActiveSubscription = overview?.hasActiveSubscription === true
  const canPay = overview?.paymentsEnabled === true
    && overview?.providers?.telebirrAvailable === true
    && !hasActiveSubscription

  return (
    <section>
      <header className="mb-4">
        <h1 className="h3">{t('EUARCP Subscription')}</h1>
        <p className="text-secondary mb-0">{t('Get five days of academic material access with Telebirr.')}</p>
      </header>

      {error && <div className="alert alert-danger" role="alert">{t(error)}</div>}
      {statusMessage && <div className="alert alert-info" role="status">{statusMessage}</div>}
      {loading ? (
        <div className="text-secondary" role="status">{t('Loading subscription details…')}</div>
      ) : (
        <article className="card shadow-sm" style={{ maxWidth: '42rem' }}>
          <div className="card-body p-4">
            <h2 className="h5">{t('Five-day material subscription')}</h2>
            <p className="mb-2">
              {t('Subscription price')}: <strong>{overview?.subscriptionPriceETB ?? 10} ETB</strong>
            </p>
            {overview?.hasActiveSubscription ? (
              <div className="alert alert-success mb-0">
                {t('Your subscription is active until')} {' '}
                {overview.subscriptionExpiresAt
                  ? new Date(overview.subscriptionExpiresAt).toLocaleString()
                  : t('the expiry date shown in your account status')}
              </div>
            ) : overview?.paymentsEnabled !== true ? (
              <p className="text-secondary mb-0">{t('Payments are currently disabled by the administrator.')}</p>
            ) : overview?.providers?.telebirrAvailable !== true ? (
              <p className="text-secondary mb-0">{t('Telebirr checkout is not configured. Please contact the administrator.')}</p>
            ) : (
              <button
                className="btn btn-primary"
                disabled={checkoutLoading}
                onClick={beginCheckout}
                type="button"
              >
                {t(checkoutLoading ? 'Connecting to Telebirr…' : 'Pay with Telebirr')}
              </button>
            )}
            {payment && (
              <dl className="row mt-4 mb-0">
                <dt className="col-sm-4">{t('Payment status')}</dt>
                <dd className="col-sm-8 text-capitalize">{t(payment.status)}</dd>
                <dt className="col-sm-4">{t('Amount')}</dt>
                <dd className="col-sm-8">{payment.amountETB} ETB</dd>
              </dl>
            )}
          </div>
        </article>
      )}

      <Link className="btn btn-link mt-3 px-0" to={`/${role}/materials`}>
        {t('Back to materials')}
      </Link>
    </section>
  )
}

export default SubscriptionPage
