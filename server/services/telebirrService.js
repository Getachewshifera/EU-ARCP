// Purpose: Creates and verifies Telebirr H5 web checkout orders.
const crypto = require('node:crypto');
const { isIP } = require('node:net');
const { createLogger } = require('../utils/logger');
const {
  TELEBIRR_APP_KEY,
  TELEBIRR_APP_SECRET,
  TELEBIRR_APP_ID,
  TELEBIRR_MERCHANT_CODE,
  TELEBIRR_PRIVATE_KEY_PEM,
  TELEBIRR_PROVIDER_PUBLIC_KEY_PEM,
  TELEBIRR_BASE_URL,
  TELEBIRR_CHECKOUT_BASE_URL,
  TELEBIRR_ENVIRONMENT,
  TELEBIRR_NOTIFY_URL,
} = require('../config/environment');

const logger = createLogger('telebirr');
const API_BASE_URLS = {
  sandbox: 'https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway',
  production: 'https://superapp.ethiomobilemoney.et:38443/apiaccess/payment/gateway',
};
const CHECKOUT_BASE_URLS = {
  sandbox: 'https://developerportal.ethiotelebirr.et:38443/payment/web/paygate?',
  production: '',
};
const TELEBIRR_HOSTS = {
  sandbox: 'developerportal.ethiotelebirr.et',
  production: 'superapp.ethiomobilemoney.et',
};
const CALLBACK_PATH = '/api/payments/telebirr/notify';
const SIGNATURE_TYPE = 'SHA256WithRSA';
const SIGNATURE_OPTIONS = {
  padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
  saltLength: 32,
};
const TOKEN_TTL_MS = 50 * 60 * 1000;
const TOKEN_REFRESH_SKEW_MS = 60 * 1000;

let cachedToken = '';
let cachedTokenExpiresAt = 0;
let tokenRequest = null;

function normalizedPem(value, keyType) {
  const key = String(value || '').replace(/\\n/g, '\n').trim();
  if (!key || key.includes('-----BEGIN')) return key;

  const base64 = key.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return key;
  const label = keyType === 'private' ? 'PRIVATE KEY' : 'PUBLIC KEY';
  const lines = base64.match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----`;
}

function hasValidSigningKeys() {
  try {
    const privateKey = crypto.createPrivateKey(normalizedPem(TELEBIRR_PRIVATE_KEY_PEM, 'private'));
    const providerPublicKey = crypto.createPublicKey(normalizedPem(TELEBIRR_PROVIDER_PUBLIC_KEY_PEM, 'public'));
    return privateKey.asymmetricKeyType === 'rsa'
      && providerPublicKey.asymmetricKeyType === 'rsa';
  } catch {
    return false;
  }
}

function areMerchantCredentialsConfigured() {
  return Boolean(
    TELEBIRR_APP_KEY
      && TELEBIRR_APP_SECRET
      && TELEBIRR_APP_ID
      && TELEBIRR_MERCHANT_CODE
      && hasValidSigningKeys(),
  );
}

function getEnvironment() {
  return TELEBIRR_ENVIRONMENT || 'sandbox';
}

function getApiBaseUrl() {
  return TELEBIRR_BASE_URL || API_BASE_URLS[getEnvironment()] || '';
}

function getCheckoutBaseUrl() {
  return TELEBIRR_CHECKOUT_BASE_URL || CHECKOUT_BASE_URLS[getEnvironment()] || '';
}

function isOfficialUrl(value, routePath) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname === TELEBIRR_HOSTS[getEnvironment()]
      && url.pathname.replace(/\/+$/, '') === routePath
      && !url.username
      && !url.password
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

function isCallbackConfigured() {
  try {
    const url = new URL(TELEBIRR_NOTIFY_URL);
    const hostname = url.hostname.toLowerCase();
    const reservedHostname = hostname === 'example.com'
      || hostname.endsWith('.example.com')
      || hostname.endsWith('.example.net')
      || hostname.endsWith('.example.org')
      || hostname.endsWith('.local')
      || hostname.endsWith('.internal');
    return url.protocol === 'https:'
      && url.pathname === CALLBACK_PATH
      && !url.username
      && !url.password
      && !url.search
      && !url.hash
      && hostname.includes('.')
      && isIP(hostname) === 0
      && !reservedHostname
      && !/\.(?:example|invalid|localhost|test)$/.test(hostname)
      && hostname !== 'localhost';
  } catch {
    return false;
  }
}

function getConfigurationIssues() {
  const issues = [];
  const environment = getEnvironment();
  if (!Object.hasOwn(API_BASE_URLS, environment)) {
    issues.push('TELEBIRR_ENVIRONMENT must be sandbox or production.');
  }
  if (!TELEBIRR_APP_KEY) issues.push('The Telebirr Fabric app key is missing.');
  if (!TELEBIRR_APP_SECRET) issues.push('The Telebirr app secret is missing.');
  if (!TELEBIRR_APP_ID) issues.push('The Telebirr merchant app ID is missing.');
  if (!TELEBIRR_MERCHANT_CODE) issues.push('The Telebirr merchant short code is missing.');
  if (!TELEBIRR_PRIVATE_KEY_PEM) issues.push('The merchant private key is missing.');
  if (!TELEBIRR_PROVIDER_PUBLIC_KEY_PEM) issues.push('The Telebirr provider public key is missing.');
  if (TELEBIRR_PRIVATE_KEY_PEM && TELEBIRR_PROVIDER_PUBLIC_KEY_PEM && !hasValidSigningKeys()) {
    issues.push('The Telebirr signing keys must be valid RSA keys.');
  }
  if (!isCallbackConfigured()) {
    issues.push(`The notification URL must be a public HTTPS URL ending in ${CALLBACK_PATH}.`);
  }
  if (!isOfficialUrl(getApiBaseUrl(), '/apiaccess/payment/gateway')) {
    issues.push(`The Telebirr API URL is invalid for ${environment}.`);
  }
  if (!isOfficialUrl(getCheckoutBaseUrl(), '/payment/web/paygate')) {
    issues.push(`The Telebirr checkout URL is invalid or missing for ${environment}.`);
  }
  return issues;
}

function isConfigured() {
  return getConfigurationIssues().length === 0;
}

function getConfiguration() {
  const issues = getConfigurationIssues();
  if (issues.length) {
    const error = new Error(`Telebirr is not configured: ${issues.join(' ')}`);
    error.status = 503;
    throw error;
  }
  return {
    appKey: TELEBIRR_APP_KEY,
    appSecret: TELEBIRR_APP_SECRET,
    appId: TELEBIRR_APP_ID,
    merchantCode: TELEBIRR_MERCHANT_CODE,
    privateKey: normalizedPem(TELEBIRR_PRIVATE_KEY_PEM, 'private'),
    providerPublicKey: normalizedPem(TELEBIRR_PROVIDER_PUBLIC_KEY_PEM, 'public'),
    apiBaseUrl: getApiBaseUrl().replace(/\/+$/, ''),
    checkoutBaseUrl: getCheckoutBaseUrl(),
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
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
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

function parseTelebirrDate(value) {
  if (typeof value !== 'string' || !/^\d{14}$/.test(value)) return null;
  const parts = [
    Number(value.slice(0, 4)),
    Number(value.slice(4, 6)) - 1,
    Number(value.slice(6, 8)),
    Number(value.slice(8, 10)),
    Number(value.slice(10, 12)),
    Number(value.slice(12, 14)),
  ];
  const timestamp = Date.UTC(...parts);
  const parsed = new Date(timestamp);
  if (parsed.getUTCFullYear() !== parts[0]
    || parsed.getUTCMonth() !== parts[1]
    || parsed.getUTCDate() !== parts[2]
    || parsed.getUTCHours() !== parts[3]
    || parsed.getUTCMinutes() !== parts[4]
    || parsed.getUTCSeconds() !== parts[5]) {
    return null;
  }
  return timestamp;
}

function getTokenTtlMs(result, requestDurationMs) {
  const expiresInSeconds = Number(result.expires_in);
  if (Number.isFinite(expiresInSeconds) && expiresInSeconds > 0) {
    return Math.max(0, expiresInSeconds * 1000 - TOKEN_REFRESH_SKEW_MS - requestDurationMs);
  }

  const effectiveDate = parseTelebirrDate(result.effectiveDate);
  const expirationDate = parseTelebirrDate(result.expirationDate);
  if (effectiveDate !== null && expirationDate > effectiveDate) {
    return Math.max(0, expirationDate - effectiveDate - TOKEN_REFRESH_SKEW_MS - requestDurationMs);
  }
  return Math.max(0, TOKEN_TTL_MS - requestDurationMs);
}

function safeProviderValue(value) {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return /^[A-Za-z0-9._-]{1,64}$/.test(text) ? text : undefined;
}

function safeProviderMessage(value) {
  if (typeof value !== 'string') return undefined;
  const text = value
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/gi, '[redacted key]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(?:app[_ -]?secret|app[_ -]?key|token|authorization|private[_ -]?key|signature|sign)\b\s*[:=]\s*[^\s,;]+/gi, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
    .replace(/\b[A-Za-z0-9+/]{40,}={0,2}\b/g, '[redacted]')
    .replace(/\+?\d[\d ()-]{8,}\d/g, '[redacted number]')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return text || undefined;
}

function providerDiagnosticFields(result) {
  const details = {};
  const providerErrorCode = safeProviderValue(result?.errorCode);
  const providerCode = safeProviderValue(result?.code);
  const code = safeProviderValue(result?.errorCode ?? result?.code);
  const providerResult = safeProviderValue(result?.result);
  if (providerErrorCode) details.providerErrorCode = providerErrorCode;
  if (providerCode) details.providerCode = providerCode;
  else if (code) details.providerCode = code;
  if (providerResult) details.providerResult = providerResult;
  for (const [field, logField] of [
    ['errorMsg', 'providerErrorMsg'],
    ['errorSolution', 'providerErrorSolution'],
    ['msg', 'providerMsg'],
    ['message', 'providerMessage'],
  ]) {
    const message = safeProviderMessage(result?.[field]);
    if (message) details[logField] = message;
  }
  return details;
}

async function postJson(url, body, headers = {}, requestStage = 'request') {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch (cause) {
    const tlsErrorCode = cause?.cause?.code || cause?.code || cause?.name || 'UNKNOWN';
    const gatewayHostname = new URL(url).hostname;
    logger.error('Provider connection failed.', { tlsErrorCode, gatewayHostname, requestStage });
    const error = new Error('Unable to connect to the Telebirr payment service.');
    error.status = 502;
    throw error;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    logger.error('Provider returned a non-JSON response.', {
      httpStatus: response.status,
      requestStage,
    });
    const error = new Error('Telebirr returned an invalid response.');
    error.status = 502;
    throw error;
  }
  if (!response.ok) {
    logger.error('Provider rejected the request.', {
      httpStatus: response.status,
      requestStage,
      ...providerDiagnosticFields(result),
    });
    const error = new Error('Telebirr could not process the payment request.');
    error.status = 502;
    throw error;
  }
  return result;
}

async function getFabricToken(configuration) {
  if (cachedToken && cachedTokenExpiresAt > Date.now()) return cachedToken;
  if (!tokenRequest) {
    tokenRequest = (async () => {
      const requestStartedAt = Date.now();
      const result = await postJson(
        `${configuration.apiBaseUrl}/payment/v1/token`,
        { appSecret: configuration.appSecret },
        { 'X-APP-Key': configuration.appKey },
        'token',
      );
      if (!result || typeof result !== 'object' || typeof result.token !== 'string' || !result.token.trim()) {
        logger.error('Provider returned an invalid token response.', {
          requestStage: 'token',
          ...providerDiagnosticFields(result),
        });
        const error = new Error('Telebirr did not return an authentication token.');
        error.status = 502;
        throw error;
      }
      cachedToken = result.token.trim();
      cachedTokenExpiresAt = Date.now() + getTokenTtlMs(result, Date.now() - requestStartedAt);
      return cachedToken;
    })();
  }
  try {
    return await tokenRequest;
  } finally {
    tokenRequest = null;
  }
}

function assertProviderResponse(response, configuration, requestStage) {
  if (!verifySignedPayload(response, configuration.providerPublicKey)) {
    logger.error('Provider response signature verification failed.', { requestStage });
    const error = new Error('Telebirr returned a response with an invalid signature.');
    error.status = 502;
    throw error;
  }
  if (response.result !== 'SUCCESS' || String(response.code) !== '0') {
    logger.error('Provider rejected the payment operation.', {
      requestStage,
      ...providerDiagnosticFields(response),
    });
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
  if (!Number.isFinite(Number(amountETB)) || Number(amountETB) <= 0) {
    const error = new Error('The Telebirr order amount must be greater than zero.');
    error.status = 400;
    throw error;
  }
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
      business_type: 'BuyGoods',
      merch_code: configuration.merchantCode,
      merch_order_id: merchantOrderId,
      notify_url: configuration.notifyUrl,
      redirect_url: redirectUrl,
      timeout_express: '120m',
      title,
      total_amount: Number(amountETB).toFixed(2),
      trade_type: 'Checkout',
      trans_currency: 'ETB',
    },
  };
  const response = await postJson(
    `${configuration.apiBaseUrl}/payment/v1/merchant/preOrder`,
    { ...payload, sign: signPayload(payload, configuration.privateKey), sign_type: SIGNATURE_TYPE },
    { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`, 'X-APP-Key': configuration.appKey },
    'create-order',
  );
  assertProviderResponse(response, configuration, 'create-order');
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
    'query-order',
  );
  assertProviderResponse(response, configuration, 'query-order');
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
  areMerchantCredentialsConfigured,
  createOrder,
  getConfigurationIssues,
  isCallbackConfigured,
  isConfigured,
  queryOrder,
  verifyNotification,
};
