// Purpose: Manages payment settings, verified checkout, and subscription status.
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { CLIENT_ORIGIN } = require('../config/environment');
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

function isValidPrice(value) {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= 0.01
    && value <= 1000000
    && Number.isInteger(value * 100);
}

async function getAdminSettings(_request, response, next) {
  try {
    const settings = await PaymentSettings.findById('global').populate('updatedBy', 'name email').lean();
    return response.json({
      settings: settingsPayload(settings),
      providers: { telebirrConfigured: telebirrService.isConfigured(), cbeAvailable: false },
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
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).populate('updatedBy', 'name email').lean();
    return response.json({
      settings: settingsPayload(settings),
      providers: { telebirrConfigured: telebirrService.isConfigured(), cbeAvailable: false },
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
      providers: { telebirrAvailable: telebirrService.isConfigured(), cbeAvailable: false },
    });
  } catch (error) {
    return next(error);
  }
}

function getRedirectUrl(paymentId, role) {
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

    const amountETB = settings.subscriptionPriceETB ?? DEFAULT_PRICE_ETB;
    const merchantOrderId = `EUARCP${crypto.randomBytes(16).toString('hex')}`;
    const payment = await PaymentTransaction.create({
      user: request.user._id,
      provider: 'telebirr',
      merchantOrderId,
      amountETB,
      status: 'pending',
    });
    let order;
    try {
      order = await telebirrService.createOrder({
        merchantOrderId,
        amountETB,
        title: `EUARCP ${SUBSCRIPTION_DAYS}-day material access`,
        redirectUrl: getRedirectUrl(payment._id, request.user.role),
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
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Subscription.findOne({ payment: payment._id }).lean();
  }
}

async function reconcilePayment(payment) {
  const providerStatus = await telebirrService.queryOrder(payment.merchantOrderId);
  const orderStatus = providerStatus.order_status;
  if (orderStatus === 'PAY_SUCCESS') {
    const amount = Number(providerStatus.total_amount);
    if (providerStatus.trans_currency !== 'ETB'
      || !Number.isFinite(amount)
      || amount !== payment.amountETB
      || providerStatus.merch_order_id !== payment.merchantOrderId) {
      const error = new Error('The verified Telebirr payment does not match the order amount or currency.');
      error.status = 409;
      throw error;
    }
    const paidAt = new Date();
    const updated = await PaymentTransaction.findOneAndUpdate(
      { _id: payment._id, status: { $ne: 'paid' } },
      {
        $set: {
          status: 'paid',
          paymentOrderId: providerStatus.payment_order_id,
          transactionId: providerStatus.trans_id,
          paidAt,
          verifiedAt: paidAt,
        },
      },
      { new: true },
    ).lean();
    const verifiedPayment = updated || await PaymentTransaction.findById(payment._id).lean();
    if (verifiedPayment?.status === 'paid') await grantSubscription(verifiedPayment);
    return verifiedPayment;
  }
  if (['PAY_FAILED', 'ORDER_CLOSED'].includes(orderStatus)) {
    return PaymentTransaction.findOneAndUpdate(
      { _id: payment._id, status: 'pending' },
      { $set: { status: 'failed', verifiedAt: new Date() } },
      { new: true },
    ).lean();
  }
  return PaymentTransaction.findById(payment._id).lean();
}

function paymentPayload(payment) {
  return {
    id: String(payment._id),
    status: payment.status,
    amountETB: payment.amountETB,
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
  if (!telebirrService.isConfigured() || !telebirrService.verifyNotification(request.body)) {
    return response.status(401).json({ message: 'Telebirr notification signature is invalid.' });
  }
  const merchantOrderId = request.body?.merch_order_id;
  if (typeof merchantOrderId !== 'string' || !/^[A-Za-z0-9_]{1,64}$/.test(merchantOrderId)) {
    return response.status(400).json({ message: 'Telebirr notification order id is invalid.' });
  }
  try {
    const payment = await PaymentTransaction.findOne({ merchantOrderId, provider: 'telebirr' });
    if (!payment) return response.status(404).json({ message: 'Payment order was not found.' });
    await reconcilePayment(payment);
    return response.json({ result: 'SUCCESS', code: '0', msg: 'success' });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createCheckout,
  getAdminSettings,
  getPaymentStatus,
  getUserStatus,
  telebirrNotify,
  updateAdminSettings,
};
