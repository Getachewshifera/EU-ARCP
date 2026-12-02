// Purpose: Creates and verifies Telebirr H5 web checkout orders.
const crypto = require('node:crypto');
const {
  TELEBIRR_APP_KEY,
  TELEBIRR_APP_SECRET,
  TELEBIRR_APP_ID,
  TELEBIRR_MERCHANT_CODE,
  TELEBIRR_PRIVATE_KEY_PEM,
  TELEBIRR_PROVIDER_PUBLIC_KEY_PEM,
  TELEBIRR_BASE_URL,
  TELEBIRR_CHECKOUT_BASE_URL,
  TELEBIRR_NOTIFY_URL,
} = require('../config/environment');

const DEFAULT_API_BASE_URL = 'https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway';
const DEFAULT_CHECKOUT_BASE_URL = 'https://developerportal.ethiotelebirr.et:38443/payment/web/paygate?';
const TELEBIRR_HOSTS = new Set(['developerportal.ethiotelebirr.et', 'superapp.ethiomobilemoney.et']);
const SIGNATURE_TYPE = 'SHA256WithRSA';
const SIGNATURE_OPTIONS = {
  padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
  saltLength: 32,
};
const TOKEN_TTL_MS = 50 * 60 * 1000;

let cachedToken = '';
let cachedTokenExpiresAt = 0;

function normalizedPem(value) {
  return String(value || '').replace(/\\n/g, '\n').trim();
}

function isOfficialUrl(value, allowQuery = false) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && TELEBIRR_HOSTS.has(url.hostname)
      && (allowQuery || !url.search);
  } catch {
    return false;
  }
}

function isConfigured() {
  return Boolean(
    TELEBIRR_APP_KEY
      && TELEBIRR_APP_SECRET
      && TELEBIRR_APP_ID
      && TELEBIRR_MERCHANT_CODE
      && normalizedPem(TELEBIRR_PRIVATE_KEY_PEM)
      && normalizedPem(TELEBIRR_PROVIDER_PUBLIC_KEY_PEM)
      && TELEBIRR_NOTIFY_URL
      && isOfficialUrl(TELEBIRR_BASE_URL || DEFAULT_API_BASE_URL)
      && isOfficialUrl(TELEBIRR_CHECKOUT_BASE_URL || DEFAULT_CHECKOUT_BASE_URL, true),
  );
}

function getConfiguration() {
  if (!isConfigured()) {
    const error = new Error('Telebirr is not configured on the server. Add the merchant credentials and public callback URL before enabling payments.');
    error.status = 503;
    throw error;
  }
  return {
    appKey: TELEBIRR_APP_KEY,
    appSecret: TELEBIRR_APP_SECRET,
    appId: TELEBIRR_APP_ID,
    merchantCode: TELEBIRR_MERCHANT_CODE,
    privateKey: normalizedPem(TELEBIRR_PRIVATE_KEY_PEM),
    providerPublicKey: normalizedPem(TELEBIRR_PROVIDER_PUBLIC_KEY_PEM),
    apiBaseUrl: (TELEBIRR_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, ''),
    checkoutBaseUrl: TELEBIRR_CHECKOUT_BASE_URL || DEFAULT_CHECKOUT_BASE_URL,
    notifyUrl: TELEBIRR_NOTIFY_URL,
  };
}

function flattenValues(value, parentKey = '', result = {}) {
  for (const [key, nestedValue] of Object.entries(value || {})) {
    if (key === 'sign' || key === 'sign_type' || nestedValue === undefined || nestedValue === null) continue;
    if (nestedValue && typeof nestedValue === 'object' && !Array.isArray(nestedValue)) {
      flattenValues(nestedValue, parentKey ? `${parentKey}.${key}` : key, result);
    } else {
      result[key] = String(nestedValue);
    }
  }
  return result;
}

function canonicalize(payload) {
  return Object.entries(flattenValues(payload))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

function signPayload(payload, privateKey) {
  return crypto.sign('sha256', Buffer.from(canonicalize(payload)), {
    key: privateKey,
    ...SIGNATURE_OPTIONS,
  }).toString('base64');
}

function verifySignedPayload(payload, providerPublicKey) {
  if (typeof payload?.sign !== 'string' || payload.sign_type !== SIGNATURE_TYPE) return false;
  try {
    return crypto.verify(
      'sha256',
      Buffer.from(canonicalize(payload)),
      { key: providerPublicKey, ...SIGNATURE_OPTIONS },
      Buffer.from(payload.sign, 'base64'),
    );
  } catch {
    return false;
  }
}

function createNonce() {
  return crypto.randomBytes(16).toString('hex');
}

async function postJson(url, body, headers = {}) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    const error = new Error('Unable to connect to the Telebirr payment service.');
    error.status = 502;
    throw error;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    const error = new Error('Telebirr returned an invalid response.');
    error.status = 502;
    throw error;
  }
  if (!response.ok) {
    const error = new Error('Telebirr could not process the payment request.');
    error.status = 502;
    throw error;
  }
  return result;
}

async function getFabricToken(configuration) {
  if (cachedToken && cachedTokenExpiresAt > Date.now()) return cachedToken;
  const result = await postJson(
    `${configuration.apiBaseUrl}/payment/v1/token`,
    { appSecret: configuration.appSecret },
    { 'X-APP-Key': configuration.appKey },
  );
  if (typeof result.token !== 'string' || !result.token.trim()) {
    const error = new Error('Telebirr did not return an authentication token.');
    error.status = 502;
    throw error;
  }
  cachedToken = result.token.trim();
  cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
  return cachedToken;
}

function assertProviderResponse(response, configuration) {
  if (!verifySignedPayload(response, configuration.providerPublicKey)) {
    const error = new Error('Telebirr returned a response with an invalid signature.');
    error.status = 502;
    throw error;
  }
  if (response.result !== 'SUCCESS' || String(response.code) !== '0') {
    const error = new Error('Telebirr rejected the payment request.');
    error.status = 502;
    throw error;
  }
}

function createCheckoutUrl(prepayId, configuration) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const parameters = {
    appid: configuration.appId,
    merch_code: configuration.merchantCode,
    nonce_str: createNonce(),
    prepay_id: prepayId,
    timestamp,
  };
  const signature = signPayload(parameters, configuration.privateKey);
  const query = new URLSearchParams({
    ...parameters,
    sign: signature,
    sign_type: SIGNATURE_TYPE,
    version: '1.0',
    trade_type: 'Checkout',
  });
  return `${configuration.checkoutBaseUrl}${query.toString()}`;
}

async function createOrder({ merchantOrderId, amountETB, title, redirectUrl }) {
  const configuration = getConfiguration();
  const token = await getFabricToken(configuration);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = {
    timestamp,
    nonce_str: createNonce(),
    method: 'payment.preorder',
    version: '1.0',
    biz_content: {
      appid: configuration.appId,
      business_type: 'TransferToOtherOrg',
      merch_code: configuration.merchantCode,
      merch_order_id: merchantOrderId,
      notify_url: configuration.notifyUrl,
      redirect_url: redirectUrl,
      timeout_express: '120m',
      title,
      total_amount: Number(amountETB).toFixed(2),
      trade_type: 'WebCheckout',
      trans_currency: 'ETB',
    },
  };
  const response = await postJson(
    `${configuration.apiBaseUrl}/payment/v1/merchant/preOrder`,
    { ...payload, sign: signPayload(payload, configuration.privateKey), sign_type: SIGNATURE_TYPE },
    { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`, 'X-APP-Key': configuration.appKey },
  );
  assertProviderResponse(response, configuration);
  const prepayId = response.biz_content?.prepay_id;
  if (typeof prepayId !== 'string' || !prepayId || response.biz_content?.merch_order_id !== merchantOrderId) {
    const error = new Error('Telebirr returned incomplete order details.');
    error.status = 502;
    throw error;
  }
  return { prepayId, checkoutUrl: createCheckoutUrl(prepayId, configuration) };
}

async function queryOrder(merchantOrderId) {
  const configuration = getConfiguration();
  const token = await getFabricToken(configuration);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = {
    timestamp,
    nonce_str: createNonce(),
    method: 'payment.queryorder',
    version: '1.0',
    biz_content: {
      appid: configuration.appId,
      merch_code: configuration.merchantCode,
      merch_order_id: merchantOrderId,
    },
  };
  const response = await postJson(
    `${configuration.apiBaseUrl}/payment/v1/merchant/queryOrder`,
    { ...payload, sign: signPayload(payload, configuration.privateKey), sign_type: SIGNATURE_TYPE },
    { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`, 'X-APP-Key': configuration.appKey },
  );
  assertProviderResponse(response, configuration);
  if (response.biz_content?.merch_order_id !== merchantOrderId) {
    const error = new Error('Telebirr returned order details that do not match this payment.');
    error.status = 502;
    throw error;
  }
  return response.biz_content;
}

function verifyNotification(notification) {
  const configuration = getConfiguration();
  return verifySignedPayload(notification, configuration.providerPublicKey);
}

module.exports = {
  createOrder,
  isConfigured,
  queryOrder,
  verifyNotification,
};
