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
  const originalDateNow = Date.now;
  let now = Date.now();
  Date.now = () => now;
  const requests = [];
  let tokenRequestCount = 0;
  let omitPrepayId = false;
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, options, body });
    if (url.endsWith('/payment/v1/token')) {
      tokenRequestCount += 1;
      return {
        ok: true,
        json: async () => ({
          token: 'fabric-token',
          effectiveDate: '20221101132422',
          expirationDate: '20221101142422',
        }),
      };
    }

    const response = {
      result: 'SUCCESS',
      code: '0',
      biz_content: {
        ...(omitPrepayId ? {} : { prepay_id: 'prepay-test' }),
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
    assert.equal(requests.length, 0);

    const order = await telebirrService.createOrder({
      merchantOrderId: 'EUARCP-test-order',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    });

    assert.equal(requests[0].url, `${configuration.TELEBIRR_BASE_URL}/payment/v1/token`);
    assert.equal(requests[0].options.method, 'POST');
    assert.equal(requests[0].options.headers['X-APP-Key'], 'test-app-key');
    assert.deepEqual(requests[0].body, { appSecret: 'test-app-secret' });
    assert.equal(tokenRequestCount, 1);
    await telebirrService.createOrder({
      merchantOrderId: 'EUARCP-test-order-2',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    });
    now += 58 * 60 * 1000;
    await telebirrService.createOrder({
      merchantOrderId: 'EUARCP-test-order-3',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    });
    assert.equal(tokenRequestCount, 1);
    now += 60 * 1000;
    await telebirrService.createOrder({
      merchantOrderId: 'EUARCP-test-order-4',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    });
    assert.equal(tokenRequestCount, 2);
    assert.equal(requests.length, 6);
    assert.equal(requests[1].body.biz_content.trade_type, 'Checkout');
    assert.equal(requests[1].body.biz_content.business_type, 'BuyGoods');
    assert.equal(requests[1].body.biz_content.total_amount, '10.00');
    assert.match(requests[1].body.timestamp, /^\d{10}$/);
    assert.match(requests[1].body.nonce_str, /^[a-f0-9]{32}$/);
    assert.equal(requests[1].body.method, 'payment.preorder');
    assert.equal(requests[1].body.version, '1.0');
    assert.deepEqual(requests[1].body.biz_content, {
      appid: 'test-app-id',
      business_type: 'BuyGoods',
      merch_code: 'test-merchant',
      merch_order_id: 'EUARCP-test-order',
      notify_url: 'https://payments.merchant.org/api/payments/telebirr/notify',
      redirect_url: 'https://payments.merchant.org/subscription',
      timeout_express: '120m',
      title: 'Test subscription',
      total_amount: '10.00',
      trade_type: 'Checkout',
      trans_currency: 'ETB',
    });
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

    const notification = {
      appid: 'test-app-id',
      merch_order_id: 'EUARCP-test-order',
      trade_status: 'Completed',
    };
    notification.sign = signPayload(notification, providerKeys.privateKey);
    notification.sign_type = 'SHA256WithRSA';
    assert.equal(telebirrService.verifyNotification(notification), true);
    assert.equal(telebirrService.verifyNotification({ ...notification, trade_status: 'Failed' }), false);

    omitPrepayId = true;
    await assert.rejects(telebirrService.createOrder({
      merchantOrderId: 'EUARCP-order-without-prepay-id',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    }), {
      message: 'Telebirr returned incomplete order details.',
    });
  } finally {
    global.fetch = originalFetch;
    Date.now = originalDateNow;
    restoreEnvironment();
    if (originalServiceModule) require.cache[servicePath] = originalServiceModule;
    else delete require.cache[servicePath];
  }
});

test('provider HTTP failures log stage and safe codes without logging response details', async () => {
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
  const originalConsoleError = console.error;
  const logs = [];
  let failureStage = 'token';
  global.fetch = async (url) => {
    if (url.endsWith('/payment/v1/token')) {
      if (failureStage === 'token') {
        return {
          ok: false,
          status: 403,
          json: async () => ({
            errorCode: '4030101',
            errorMsg: 'Token request rejected.',
            exceptionInfo: 'sensitive-provider-detail',
          }),
        };
      }
      return { ok: true, json: async () => ({ token: 'Bearer test-token' }) };
    }
    return {
      ok: false,
      status: 400,
      json: async () => ({
        errorCode: '49401024995',
        code: '400',
        errorMsg: 'Preorder request rejected.',
        errorSolution: 'Confirm this application is registered for H5 checkout.',
        msg: 'invalid merchant setup',
        message: `appSecret=test-app-secret ${'A'.repeat(40)}`,
        exceptionInfo: 'another-sensitive-detail',
      }),
    };
  };
  console.error = (...args) => logs.push(args);

  try {
    const telebirrService = require('../services/telebirrService');
    const order = {
      merchantOrderId: 'EUARCP-test-order',
      amountETB: 10,
      title: 'Test subscription',
      redirectUrl: 'https://payments.merchant.org/subscription',
    };
    await assert.rejects(telebirrService.createOrder(order), {
      message: 'Telebirr could not process the payment request.',
    });
    failureStage = 'create-order';
    await assert.rejects(telebirrService.createOrder(order), {
      message: 'Telebirr could not process the payment request.',
    });

    assert.deepEqual(logs[0][4], {
      httpStatus: 403,
      requestStage: 'token',
      providerErrorCode: '4030101',
      providerCode: '4030101',
      providerErrorMsg: 'Token request rejected.',
    });
    assert.deepEqual(logs[1][4], {
      httpStatus: 400,
      requestStage: 'create-order',
      providerErrorCode: '49401024995',
      providerCode: '400',
      providerErrorMsg: 'Preorder request rejected.',
      providerErrorSolution: 'Confirm this application is registered for H5 checkout.',
      providerMsg: 'invalid merchant setup',
      providerMessage: '[redacted] [redacted]',
    });
    assert.doesNotMatch(
      JSON.stringify(logs),
      /test-app-secret|sensitive-provider-detail|another-sensitive-detail|A{32}/,
    );
  } finally {
    global.fetch = originalFetch;
    console.error = originalConsoleError;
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
