const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
const { test } = require('node:test');

const signatureOptions = {
  padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
  saltLength: 32,
};

function flattenValues(value, result = {}) {
  for (const [key, nestedValue] of Object.entries(value || {})) {
    if (key === 'sign' || key === 'sign_type' || nestedValue == null) continue;
    if (nestedValue && typeof nestedValue === 'object' && !Array.isArray(nestedValue)) {
      flattenValues(nestedValue, result);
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
    ...signatureOptions,
  }).toString('base64');
}

function mockEnvironment(configuration) {
  const environmentPath = require.resolve('../config/environment');
  const environmentModule = new Module(environmentPath, module);
  environmentModule.filename = environmentPath;
  environmentModule.loaded = true;
  environmentModule.exports = configuration;
  const originalEnvironmentModule = require.cache[environmentPath];
  require.cache[environmentPath] = environmentModule;
  return () => {
    if (originalEnvironmentModule) require.cache[environmentPath] = originalEnvironmentModule;
    else delete require.cache[environmentPath];
  };
}

test('environment derives the Telebirr callback URL from the public API URL', () => {
  const environmentPath = require.resolve('../config/environment');
  const originalEnvironmentModule = require.cache[environmentPath];
  const originalPublicApiUrl = process.env.PUBLIC_API_URL;
  const originalNotifyUrl = process.env.TELEBIRR_NOTIFY_URL;
  const originalLoad = Module._load;
  process.env.PUBLIC_API_URL = 'https://payments.merchant.org/';
  delete process.env.TELEBIRR_NOTIFY_URL;
  delete require.cache[environmentPath];
  Module._load = function loadWithoutDotenv(request, parent, isMain) {
    if (parent?.filename === environmentPath && request === 'dotenv') return { config() {} };
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const configuration = require('../config/environment');
    assert.equal(configuration.TELEBIRR_NOTIFY_URL, 'https://payments.merchant.org/api/payments/telebirr/notify');
  } finally {
    Module._load = originalLoad;
    if (originalPublicApiUrl === undefined) delete process.env.PUBLIC_API_URL;
    else process.env.PUBLIC_API_URL = originalPublicApiUrl;
    if (originalNotifyUrl === undefined) delete process.env.TELEBIRR_NOTIFY_URL;
    else process.env.TELEBIRR_NOTIFY_URL = originalNotifyUrl;
    delete require.cache[environmentPath];
    if (originalEnvironmentModule) require.cache[environmentPath] = originalEnvironmentModule;
  }
});

test('createOrder accepts base64 DER keys and creates a signed Checkout order', async () => {
  const merchantKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const providerKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const configuration = {
    TELEBIRR_APP_KEY: 'test-app-key',
    TELEBIRR_APP_SECRET: 'test-app-secret',
    TELEBIRR_APP_ID: 'test-app-id',
    TELEBIRR_MERCHANT_CODE: 'test-merchant',
    TELEBIRR_PRIVATE_KEY_PEM: merchantKeys.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    TELEBIRR_PROVIDER_PUBLIC_KEY_PEM: providerKeys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    TELEBIRR_BASE_URL: 'https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway',
    TELEBIRR_CHECKOUT_BASE_URL: 'https://developerportal.ethiotelebirr.et:38443/payment/web/paygate?',
    TELEBIRR_ENVIRONMENT: 'sandbox',
    TELEBIRR_NOTIFY_URL: 'https://payments.merchant.org/api/payments/telebirr/notify',
  };
  const restoreEnvironment = mockEnvironment(configuration);
  const servicePath = require.resolve('../services/telebirrService');
  const originalServiceModule = require.cache[servicePath];
  delete require.cache[servicePath];

  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, options, body });
    if (url.endsWith('/payment/v1/token')) {
      return { ok: true, json: async () => ({ token: 'fabric-token' }) };
    }

    const response = {
      result: 'SUCCESS',
      code: '0',
      biz_content: {
        prepay_id: 'prepay-test',
        merch_order_id: body.biz_content.merch_order_id,
      },
    };
    return {
      ok: true,
      json: async () => ({
        ...response,
        sign: signPayload(response, providerKeys.privateKey),
        sign_type: 'SHA256WithRSA',
      }),
    };
  };

  try {
    const telebirrService = require('../services/telebirrService');
    assert.equal(telebirrService.isConfigured(), true);

    const order = await telebirrService.createOrder({
      merchantOrderId: 'EUARCP-test-order',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    });

    assert.equal(requests.length, 2);
    assert.equal(requests[1].body.biz_content.trade_type, 'Checkout');
    assert.equal(requests[1].body.biz_content.business_type, 'BuyGoods');
    assert.equal(requests[1].body.biz_content.total_amount, '10.00');
    assert.equal(requests[1].options.headers.Authorization, 'Bearer fabric-token');
    assert.equal(requests[1].body.sign_type, 'SHA256WithRSA');
    assert.equal(
      crypto.verify(
        'sha256',
        Buffer.from(canonicalize(requests[1].body)),
        { key: merchantKeys.publicKey, ...signatureOptions },
        Buffer.from(requests[1].body.sign, 'base64'),
      ),
      true,
    );
    assert.equal(order.prepayId, 'prepay-test');

    const checkout = new URL(order.checkoutUrl);
    assert.equal(checkout.searchParams.get('trade_type'), 'Checkout');
    assert.equal(checkout.searchParams.get('prepay_id'), 'prepay-test');
    assert.equal(checkout.searchParams.get('appid'), 'test-app-id');
  } finally {
    global.fetch = originalFetch;
    restoreEnvironment();
    if (originalServiceModule) require.cache[servicePath] = originalServiceModule;
    else delete require.cache[servicePath];
  }
});

test('isConfigured requires a valid provider public key', () => {
  const merchantKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
    .export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const configuration = {
    TELEBIRR_APP_KEY: 'test-app-key',
    TELEBIRR_APP_SECRET: 'test-app-secret',
    TELEBIRR_APP_ID: 'test-app-id',
    TELEBIRR_MERCHANT_CODE: 'test-merchant',
    TELEBIRR_PRIVATE_KEY_PEM: merchantKey,
    TELEBIRR_PROVIDER_PUBLIC_KEY_PEM: 'invalid-key',
    TELEBIRR_ENVIRONMENT: 'sandbox',
    TELEBIRR_NOTIFY_URL: 'https://payments.merchant.org/api/payments/telebirr/notify',
  };
  const restoreEnvironment = mockEnvironment(configuration);
  const servicePath = require.resolve('../services/telebirrService');
  const originalServiceModule = require.cache[servicePath];
  delete require.cache[servicePath];

  try {
    const telebirrService = require('../services/telebirrService');
    assert.equal(telebirrService.isConfigured(), false);
  } finally {
    restoreEnvironment();
    if (originalServiceModule) require.cache[servicePath] = originalServiceModule;
    else delete require.cache[servicePath];
  }
});
