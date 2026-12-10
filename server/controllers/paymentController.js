// Purpose: Manages payment settings, verified checkout, and subscription status.
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const {
  CLIENT_ORIGIN,
  TELEBIRR_APP_ID,
  TELEBIRR_ENVIRONMENT,
  TELEBIRR_MERCHANT_CODE,
} = require('../config/environment');
const PaymentSettings = require('../models/PaymentSettings');
const PaymentTransaction = require('../models/PaymentTransaction');
const Subscription = require('../models/Subscription');
const telebirrService = require('../services/telebirrService');

const SUBSCRIPTION_DAYS = 5;
const DEFAULT_PRICE_ETB = 10;

function settingsPayload(settings) {
  return {
    paymentsEnabled: settings?.paymentsEnabled === true,
    subscriptionPriceETB: settings?.subscriptionPriceETB ?? DEFAULT_PRICE_ETB,
    subscriptionDurationDays: SUBSCRIPTION_DAYS,
    updatedBy: settings?.updatedBy || null,
    updatedAt: settings?.updatedAt || null,
  };
}

function providerStatus() {
  return {
    telebirrConfigured: telebirrService.isConfigured(),
    telebirrCredentialsConfigured: telebirrService.areMerchantCredentialsConfigured(),
    telebirrCallbackConfigured: telebirrService.isCallbackConfigured(),
    telebirrEnvironment: TELEBIRR_ENVIRONMENT || 'sandbox',
    telebirrConfigurationIssues: telebirrService.getConfigurationIssues(),
    cbeAvailable: false,
  };
}

function amountToMinorUnits(value) {
  const text = String(value);
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function notificationHasRequiredFields(notification) {
  const requiredTextFields = [
    'appid',
    'notify_time',
    'merch_code',
    'merch_order_id',
    'payment_order_id',
    'total_amount',
    'trans_id',
    'trans_currency',
    'trade_status',
    'trans_end_time',
  ];
  return notification && typeof notification === 'object' && !Array.isArray(notification)
    && requiredTextFields.every((field) => typeof notification[field] === 'string' && notification[field].trim())
    && /^\d+$/.test(notification.notify_time)
    && /^\d+$/.test(notification.trans_end_time)
    && /^[A-Za-z0-9_]{1,64}$/.test(notification.merch_order_id);
}

function isValidPrice(value) {
  const amountInCents = amountToMinorUnits(value);
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= 0.01
    && value <= 1000000
    && Number.isInteger(amountInCents)
    && amountInCents >= 1
    && amountInCents <= 100000000;
}

async function getAdminSettings(_request, response, next) {
  try {
    const settings = await PaymentSettings.findById('global').populate('updatedBy', 'name email').lean();
    return response.json({
      settings: settingsPayload(settings),
      providers: providerStatus(),
    });
  } catch (error) {
    return next(error);
  }
}

async function updateAdminSettings(request, response, next) {
  const body = request.body;
  const allowedFields = ['paymentsEnabled', 'subscriptionPriceETB'];
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || !Object.keys(body).length
    || Object.keys(body).some((field) => !allowedFields.includes(field))) {
    return response.status(400).json({ message: 'Payment settings contain unsupported or missing fields.' });
  }
  if (body.paymentsEnabled !== undefined && typeof body.paymentsEnabled !== 'boolean') {
    return response.status(400).json({ message: 'Payment status must be ON or OFF.' });
  }
  if (body.subscriptionPriceETB !== undefined && !isValidPrice(body.subscriptionPriceETB)) {
    return response.status(400).json({ message: 'Subscription price must be between 0.01 and 1,000,000 ETB with at most two decimal places.' });
  }
  if (body.paymentsEnabled === true && !telebirrService.isConfigured()) {
    return response.status(503).json({ message: 'Configure Telebirr merchant credentials and the public callback URL before enabling payments.' });
  }

  const updates = { updatedBy: request.user._id };
  for (const field of allowedFields) {
    if (body[field] !== undefined) updates[field] = body[field];
  }
  try {
    const settings = await PaymentSettings.findOneAndUpdate(
      { _id: 'global' },
      { $set: updates, $setOnInsert: { _id: 'global' } },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
    ).populate('updatedBy', 'name email').lean();
    return response.json({
      settings: settingsPayload(settings),
      providers: providerStatus(),
    });
  } catch (error) {
    return next(error);
  }
}

async function getUserStatus(request, response, next) {
  try {
    const [settings, subscription] = await Promise.all([
      PaymentSettings.findById('global').lean(),
      Subscription.findOne({ user: request.user._id, expiresAt: { $gt: new Date() } })
        .sort({ expiresAt: -1 })
        .lean(),
    ]);
    return response.json({
      ...settingsPayload(settings),
      hasActiveSubscription: Boolean(subscription),
      subscriptionExpiresAt: subscription?.expiresAt || null,
      providers: {
        telebirrAvailable: telebirrService.isConfigured(),
        telebirrCallbackConfigured: telebirrService.isCallbackConfigured(),
        cbeAvailable: false,
      },
    });
  } catch (error) {
    return next(error);
  }
}

function getRedirectUrl(paymentId, merchantOrderId, role) {
  const originValue = CLIENT_ORIGIN.split(',')[0].trim();
  let origin;
  try {
    origin = new URL(originValue).origin;
  } catch {
    const error = new Error('The client redirect URL is not configured.');
    error.status = 503;
    throw error;
  }
  const path = role === 'lecturer' ? '/lecturer/subscription' : '/student/subscription';
  const url = new URL(path, origin);
  url.searchParams.set('paymentId', String(paymentId));
  url.searchParams.set('orderId', merchantOrderId);
  return url.toString();
}

async function createCheckout(request, response, next) {
  const provider = request.body?.provider;
  if (provider === 'cbe') {
    return response.status(503).json({ message: 'CBE Birr checkout is unavailable until its official server-verification integration is configured.' });
  }
  if (provider !== 'telebirr') {
    return response.status(400).json({ message: 'Choose a supported payment provider.' });
  }
  if (!['student', 'lecturer'].includes(request.user.role)) {
    return response.status(403).json({ message: 'Only students and lecturers can purchase a material subscription.' });
  }

  try {
    const settings = await PaymentSettings.findById('global').lean();
    if (settings?.paymentsEnabled !== true) {
      return response.status(409).json({ message: 'Payments are currently turned OFF by the administrator.' });
    }
    if (!telebirrService.isConfigured()) {
      return response.status(503).json({ message: 'Telebirr checkout is not configured. Please contact the administrator.' });
    }
    const activeSubscription = await Subscription.findOne({
      user: request.user._id,
      expiresAt: { $gt: new Date() },
    }).lean();
    if (activeSubscription) {
      return response.status(409).json({
        message: 'You already have an active academic-material subscription.',
        expiresAt: activeSubscription.expiresAt,
      });
    }

    const pendingPayment = await PaymentTransaction.findOne({
      user: request.user._id,
      provider: 'telebirr',
      status: 'pending',
    }).sort({ createdAt: -1 });
    if (pendingPayment) {
      const currentPayment = await reconcilePayment(pendingPayment);
      if (currentPayment?.status === 'pending') {
        return response.status(409).json({
          message: 'A Telebirr payment is already pending. Check its status before starting another payment.',
          paymentId: String(pendingPayment._id),
          merchantOrderId: pendingPayment.merchantOrderId,
        });
      }
      if (currentPayment?.status === 'paid') {
        return response.status(409).json({ message: 'This account already has an active academic-material subscription.' });
      }
    }

    const amountETB = settings.subscriptionPriceETB ?? DEFAULT_PRICE_ETB;
    const merchantOrderId = `EUARCP${crypto.randomBytes(16).toString('hex')}`;
    const payment = await PaymentTransaction.create({
      user: request.user._id,
      provider: 'telebirr',
      merchantOrderId,
      amountETB,
      currency: 'ETB',
      status: 'pending',
    });
    let order;
    try {
      order = await telebirrService.createOrder({
        merchantOrderId,
        amountETB,
        title: `EUARCP ${SUBSCRIPTION_DAYS}-day material access`,
        redirectUrl: getRedirectUrl(payment._id, merchantOrderId, request.user.role),
      });
    } catch (error) {
      await PaymentTransaction.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'failed' } });
      throw error;
    }
    await PaymentTransaction.updateOne(
      { _id: payment._id, status: 'pending' },
      { $set: { prepayId: order.prepayId } },
    );
    return response.status(201).json({
      paymentId: String(payment._id),
      merchantOrderId,
      checkoutUrl: order.checkoutUrl,
      amountETB,
      subscriptionDurationDays: SUBSCRIPTION_DAYS,
    });
  } catch (error) {
    return next(error);
  }
}

async function grantSubscription(payment) {
  const now = payment.paidAt || new Date();
  const expiresAt = new Date(now.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);
  try {
    return await Subscription.findOneAndUpdate(
      { payment: payment._id },
      { $setOnInsert: { user: payment.user, payment: payment._id, startsAt: now, expiresAt } },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Subscription.findOne({ payment: payment._id }).lean();
  }
}

async function reconcilePayment(payment, notification = null) {
  const providerStatus = await telebirrService.queryOrder(payment.merchantOrderId);
  const orderStatus = providerStatus.order_status;
  if (orderStatus === 'PAY_SUCCESS') {
    if (providerStatus.trans_currency !== 'ETB'
      || amountToMinorUnits(providerStatus.total_amount) !== amountToMinorUnits(payment.amountETB)
      || (payment.currency && payment.currency !== 'ETB')
      || providerStatus.merch_order_id !== payment.merchantOrderId
      || typeof providerStatus.payment_order_id !== 'string'
      || !providerStatus.payment_order_id
      || typeof providerStatus.trans_id !== 'string'
      || !providerStatus.trans_id
      || (notification && (
        notification.payment_order_id !== providerStatus.payment_order_id
        || notification.trans_id !== providerStatus.trans_id
      ))) {
      const error = new Error('The verified Telebirr payment does not match the order amount or currency.');
      error.status = 409;
      throw error;
    }
    const paidAt = new Date();
    const updated = await PaymentTransaction.findOneAndUpdate(
      { _id: payment._id, status: 'pending' },
      {
        $set: {
          status: 'paid',
          paymentOrderId: providerStatus.payment_order_id,
          transactionId: providerStatus.trans_id,
          paidAt,
          completedAt: paidAt,
          verifiedAt: paidAt,
        },
      },
      { returnDocument: 'after' },
    ).lean();
    const verifiedPayment = updated || await PaymentTransaction.findById(payment._id).lean();
    if (verifiedPayment?.status === 'paid') await grantSubscription(verifiedPayment);
    return verifiedPayment;
  }
  if (['PAY_FAILED', 'ORDER_CLOSED'].includes(orderStatus)) {
    const updated = await PaymentTransaction.findOneAndUpdate(
      { _id: payment._id, status: 'pending' },
      { $set: { status: orderStatus === 'ORDER_CLOSED' ? 'expired' : 'failed', verifiedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    return updated || PaymentTransaction.findById(payment._id).lean();
  }
  return PaymentTransaction.findById(payment._id).lean();
}

function paymentPayload(payment) {
  return {
    id: String(payment._id),
    merchantOrderId: payment.merchantOrderId,
    status: payment.status,
    amountETB: payment.amountETB,
    currency: payment.currency || 'ETB',
    createdAt: payment.createdAt,
    paidAt: payment.paidAt || null,
  };
}

async function getPaymentStatus(request, response, next) {
  if (!mongoose.isValidObjectId(request.params.paymentId)) {
    return response.status(400).json({ message: 'Payment id is invalid.' });
  }
  try {
    let payment = await PaymentTransaction.findOne({
      _id: request.params.paymentId,
      user: request.user._id,
    });
    if (!payment) return response.status(404).json({ message: 'Payment was not found.' });
    if (payment.status === 'pending') payment = await reconcilePayment(payment);
    if (!payment) return response.status(404).json({ message: 'Payment was not found.' });
    if (payment?.status === 'paid') await grantSubscription(payment);
    const subscription = await Subscription.findOne({ payment: payment._id }).lean();
    return response.json({
      payment: paymentPayload(payment),
      subscriptionExpiresAt: subscription?.expiresAt || null,
    });
  } catch (error) {
    return next(error);
  }
}

async function getTelebirrPaymentStatus(request, response, next) {
  const { orderId } = request.params;
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9_]{1,64}$/.test(orderId)) {
    return response.status(400).json({ message: 'Telebirr order id is invalid.' });
  }
  try {
    let payment = await PaymentTransaction.findOne({
      merchantOrderId: orderId,
      provider: 'telebirr',
      user: request.user._id,
    });
    if (!payment) return response.status(404).json({ message: 'Payment was not found.' });
    if (payment.status === 'pending') payment = await reconcilePayment(payment);
    if (!payment) return response.status(404).json({ message: 'Payment was not found.' });
    if (payment?.status === 'paid') await grantSubscription(payment);
    const subscription = await Subscription.findOne({ payment: payment._id }).lean();
    return response.json({
      payment: paymentPayload(payment),
      subscriptionExpiresAt: subscription?.expiresAt || null,
    });
  } catch (error) {
    return next(error);
  }
}

async function telebirrNotify(request, response, next) {
  if (!telebirrService.isConfigured()) {
    return response.status(503).json({ message: 'Telebirr notification verification is not configured.' });
  }
  if (!telebirrService.verifyNotification(request.body)) {
    return response.status(401).json({ message: 'Telebirr notification signature is invalid.' });
  }
  const notification = request.body;
  if (!notificationHasRequiredFields(notification)) {
    return response.status(400).json({ message: 'Telebirr notification fields are invalid.' });
  }
  if (notification.appid !== TELEBIRR_APP_ID || notification.merch_code !== TELEBIRR_MERCHANT_CODE) {
    return response.status(400).json({ message: 'Telebirr notification merchant details do not match.' });
  }
  try {
    const payment = await PaymentTransaction.findOne({
      merchantOrderId: notification.merch_order_id,
      provider: 'telebirr',
    });
    if (!payment) return response.status(404).json({ message: 'Payment order was not found.' });
    if (payment.status === 'paid') {
      await grantSubscription(payment);
      return response.json({ result: 'SUCCESS', code: '0', msg: 'success' });
    }
    if (payment.status === 'failed' || payment.status === 'expired') {
      return response.json({ result: 'SUCCESS', code: '0', msg: 'success' });
    }
    if (notification.trade_status !== 'Completed') {
      return response.json({ result: 'SUCCESS', code: '0', msg: 'success' });
    }
    if (notification.trans_currency !== 'ETB'
      || amountToMinorUnits(notification.total_amount) !== amountToMinorUnits(payment.amountETB)) {
      return response.status(409).json({ message: 'Telebirr notification amount or currency does not match the order.' });
    }
    await reconcilePayment(payment, notification);
    return response.json({ result: 'SUCCESS', code: '0', msg: 'success' });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createCheckout,
  getAdminSettings,
  getPaymentStatus,
  getTelebirrPaymentStatus,
  getUserStatus,
  telebirrNotify,
  updateAdminSettings,
};
