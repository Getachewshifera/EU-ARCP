// Purpose: Maps authenticated subscription and Telebirr notification endpoints.
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { paymentRateLimit, telebirrNotifyRateLimit } = require('../middleware/rateLimitMiddleware');
const controller = require('../controllers/paymentController');

const router = express.Router();
router.post('/telebirr/notify', telebirrNotifyRateLimit, controller.telebirrNotify);
router.use(authMiddleware);
router.get('/status', controller.getUserStatus);
router.get('/telebirr/status/:orderId', paymentRateLimit, controller.getTelebirrPaymentStatus);
router.post('/checkout', paymentRateLimit, controller.createCheckout);
router.get('/:paymentId/status', paymentRateLimit, controller.getPaymentStatus);

module.exports = router;
