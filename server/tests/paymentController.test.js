const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const paymentId = '507f1f77bcf86cd799439011';
const userId = '507f1f77bcf86cd799439012';
const merchantOrderId = 'EUARCP1234567890';

function query(value) {
  const resolveValue = () => (typeof value === 'function' ? value() : value);
  return {
    populate() { return this; },
    sort() { return this; },
    lean() { return Promise.resolve(resolveValue()); },
    then(resolve, reject) { return Promise.resolve(resolveValue()).then(resolve, reject); },
  };
}

function createHarness(overrides = {}) {
  const payment = overrides.payment || {
    _id: paymentId,
    user: userId,
    provider: 'telebirr',
    merchantOrderId,
    amountETB: 10,
    currency: 'ETB',
    status: 'pending',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const settings = overrides.settings || { paymentsEnabled: true, subscriptionPriceETB: 10 };
  const telebirrService = {
    isConfigured: () => overrides.configured !== false,
    areMerchantCredentialsConfigured: () => true,
    isCallbackConfigured: () => true,
    getConfigurationIssues: () => [],
    verifyNotification: () => overrides.validSignature !== false,
    createOrder: async (order) => {
      if (overrides.createOrderError) throw overrides.createOrderError;
      overrides.createdOrder = order;
      return { prepayId: 'prepay-test', checkoutUrl: 'https://developerportal.ethiotelebirr.et:38443/payment/web/paygate?test=1' };
    },
    queryOrder: async () => {
      overrides.queryCount = (overrides.queryCount || 0) + 1;
      return overrides.providerStatus || {
        order_status: 'PAY_SUCCESS',
        merch_order_id: merchantOrderId,
        total_amount: '10.00',
        trans_currency: 'ETB',
        payment_order_id: 'provider-order',
        trans_id: 'provider-transaction',
      };
    },
  };
  const PaymentSettings = {
    findById: () => query(settings),
    findOneAndUpdate: () => query(settings),
  };
  const PaymentTransaction = {
    create: async (createdPaymentData) => {
      overrides.createdPaymentCount = (overrides.createdPaymentCount || 0) + 1;
      overrides.createdPaymentData = createdPaymentData;
      return { ...payment, ...createdPaymentData };
    },
    findOne: (filter) => query(
      overrides.findPayment
        ? overrides.findPayment(filter)
        : (filter.merchantOrderId === merchantOrderId || filter._id === paymentId ? payment : null),
    ),
    findOneAndUpdate: () => {
      overrides.paymentStatusUpdateCount = (overrides.paymentStatusUpdateCount || 0) + 1;
      return query(overrides.updatedPayment || { ...payment, status: 'paid', paidAt: new Date() });
    },
    findById: () => query(overrides.updatedPayment || payment),
    updateOne: async (filter, update) => {
      overrides.paymentUpdates = [...(overrides.paymentUpdates || []), { filter, update }];
      return { modifiedCount: 1 };
    },
  };
  const Subscription = {
    findOne: () => query(overrides.activeSubscription || null),
    findOneAndUpdate: () => {
      overrides.subscriptionUpsertCount = (overrides.subscriptionUpsertCount || 0) + 1;
      return query({ user: userId, payment: paymentId, expiresAt: new Date('2026-01-06T00:00:00.000Z') });
    },
  };
  const mocks = new Map([
    ['mongoose', { isValidObjectId: (value) => /^[a-f\d]{24}$/i.test(value) }],
    ['../config/environment', {
      CLIENT_ORIGIN: 'https://client.euarcp.org',
      TELEBIRR_APP_ID: 'merchant-app',
      TELEBIRR_ENVIRONMENT: 'sandbox',
      TELEBIRR_MERCHANT_CODE: 'merchant-code',
    }],
    ['../models/PaymentSettings', PaymentSettings],
    ['../models/PaymentTransaction', PaymentTransaction],
    ['../models/Subscription', Subscription],
    ['../services/telebirrService', telebirrService],
  ]);
  const controllerPath = require.resolve('../controllers/paymentController');
  const previousController = require.cache[controllerPath];
  const originalLoad = Module._load;
  delete require.cache[controllerPath];
  Module._load = function loadMockedModule(request, parent, isMain) {
    if (parent?.filename === controllerPath && mocks.has(request)) return mocks.get(request);
    return originalLoad.call(this, request, parent, isMain);
  };
  let controller;
  try {
    controller = require('../controllers/paymentController');
  } finally {
    Module._load = originalLoad;
  }
  return {
    controller,
    get createdOrder() { return overrides.createdOrder; },
    get createdPaymentCount() { return overrides.createdPaymentCount || 0; },
    get createdPaymentData() { return overrides.createdPaymentData; },
    get paymentStatusUpdateCount() { return overrides.paymentStatusUpdateCount || 0; },
    get paymentUpdates() { return overrides.paymentUpdates || []; },
    get queryCount() { return overrides.queryCount; },
    get subscriptionUpsertCount() { return overrides.subscriptionUpsertCount || 0; },
    restore() {
      delete require.cache[controllerPath];
      if (previousController) require.cache[controllerPath] = previousController;
    },
    payment,
    telebirrService,
  };
}

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
  };
}

function notification(overrides = {}) {
  return {
    appid: 'merchant-app',
    notify_time: '1760000000000',
    merch_code: 'merchant-code',
    merch_order_id: merchantOrderId,
    payment_order_id: 'provider-order',
    total_amount: '10.00',
    trans_id: 'provider-transaction',
    trans_currency: 'ETB',
    trade_status: 'Completed',
    trans_end_time: '1760000000000',
    sign: 'test-signature',
    sign_type: 'SHA256WithRSA',
    ...overrides,
  };
}

test('checkout uses the saved subscription price and creates a pending Telebirr order', async () => {
  const harness = createHarness({
    settings: { paymentsEnabled: true, subscriptionPriceETB: 19.99 },
    findPayment: (filter) => (filter.status === 'pending' ? null : null),
  });
  const response = createResponse();
  try {
    await harness.controller.createCheckout({
      body: { provider: 'telebirr', amountETB: 0.01 },
      user: { _id: userId, role: 'student' },
    }, response, (error) => { throw error; });

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.amountETB, 19.99);
    assert.equal(harness.createdOrder.amountETB, 19.99);
    assert.match(harness.createdOrder.redirectUrl, /\/student\/subscription\?/);
    assert.match(harness.createdPaymentData.merchantOrderId, /^EUARCP[a-f0-9]{32}$/);
    assert.ok(harness.createdPaymentData.merchantOrderId.length <= 64);
    assert.equal(harness.createdPaymentData.merchantOrderId, harness.createdOrder.merchantOrderId);
    assert.equal(harness.createdPaymentData.merchantOrderId, response.body.merchantOrderId);
    assert.equal(harness.createdPaymentCount, 1);
  } finally {
    harness.restore();
  }
});

test('checkout refuses to enable payments when Telebirr configuration is incomplete', async () => {
  const harness = createHarness({ configured: false });
  const response = createResponse();
  try {
    await harness.controller.createCheckout({
      body: { provider: 'telebirr' },
      user: { _id: userId, role: 'student' },
    }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 503);
  } finally {
    harness.restore();
  }
});

test('checkout does not create another Telebirr order while one is pending', async () => {
  const harness = createHarness({
    findPayment: (filter) => (filter.status === 'pending' ? {
      _id: paymentId,
      user: userId,
      provider: 'telebirr',
      merchantOrderId,
      amountETB: 10,
      currency: 'ETB',
      status: 'pending',
    } : null),
    providerStatus: { order_status: 'PAYING' },
  });
  const response = createResponse();
  try {
    await harness.controller.createCheckout({
      body: { provider: 'telebirr' },
      user: { _id: userId, role: 'student' },
    }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 409);
    assert.equal(harness.createdPaymentCount, 0);
    assert.equal(harness.queryCount, 1);
  } finally {
    harness.restore();
  }
});

test('a provider preorder failure records the saved payment as failed', async () => {
  const providerError = new Error('Telebirr rejected the preorder.');
  const harness = createHarness({
    createOrderError: providerError,
    findPayment: (filter) => (filter.status === 'pending' ? null : null),
  });
  const response = createResponse();
  let nextError;
  try {
    await harness.controller.createCheckout({
      body: { provider: 'telebirr' },
      user: { _id: userId, role: 'student' },
    }, response, (error) => { nextError = error; });
    assert.equal(nextError, providerError);
    assert.deepEqual(harness.paymentUpdates[0].update, { $set: { status: 'failed' } });
  } finally {
    harness.restore();
  }
});

test('a notification with an invalid signature cannot query or activate a payment', async () => {
  const harness = createHarness({ validSignature: false });
  const response = createResponse();
  try {
    await harness.controller.telebirrNotify({ body: notification() }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 401);
    assert.equal(harness.queryCount || 0, 0);
    assert.equal(harness.paymentStatusUpdateCount, 0);
    assert.equal(harness.subscriptionUpsertCount, 0);
  } finally {
    harness.restore();
  }
});

test('a valid completed callback verifies merchant, amount, and order with Telebirr before activation', async () => {
  const harness = createHarness();
  const response = createResponse();
  try {
    await harness.controller.telebirrNotify({ body: notification() }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.code, '0');
    assert.equal(harness.queryCount, 1);
    assert.equal(harness.paymentStatusUpdateCount, 1);
    assert.equal(harness.subscriptionUpsertCount, 1);
  } finally {
    harness.restore();
  }
});

test('a callback with the wrong amount does not query or activate the payment', async () => {
  const harness = createHarness();
  const response = createResponse();
  try {
    await harness.controller.telebirrNotify({
      body: notification({ total_amount: '11.00' }),
    }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 409);
    assert.equal(harness.queryCount || 0, 0);
    assert.equal(harness.paymentStatusUpdateCount, 0);
    assert.equal(harness.subscriptionUpsertCount, 0);
  } finally {
    harness.restore();
  }
});

test('a callback with the wrong currency does not query or activate the payment', async () => {
  const harness = createHarness();
  const response = createResponse();
  try {
    await harness.controller.telebirrNotify({
      body: notification({ trans_currency: 'USD' }),
    }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 409);
    assert.equal(harness.queryCount || 0, 0);
    assert.equal(harness.paymentStatusUpdateCount, 0);
    assert.equal(harness.subscriptionUpsertCount, 0);
  } finally {
    harness.restore();
  }
});

test('duplicate successful callbacks are acknowledged without querying Telebirr again', async () => {
  const harness = createHarness({
    payment: {
      _id: paymentId,
      user: userId,
      provider: 'telebirr',
      merchantOrderId,
      amountETB: 10,
      currency: 'ETB',
      status: 'paid',
    },
  });
  const response = createResponse();
  try {
    await harness.controller.telebirrNotify({ body: notification() }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.code, '0');
    assert.equal(harness.queryCount || 0, 0);
    assert.equal(harness.paymentStatusUpdateCount, 0);
    assert.equal(harness.subscriptionUpsertCount, 1);
  } finally {
    harness.restore();
  }
});

test('payment status lookup does not reveal orders owned by another user', async () => {
  const harness = createHarness({ findPayment: () => null });
  const response = createResponse();
  try {
    await harness.controller.getTelebirrPaymentStatus({
      params: { orderId: merchantOrderId },
      user: { _id: userId },
    }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 404);
    assert.equal(harness.queryCount || 0, 0);
  } finally {
    harness.restore();
  }
});
