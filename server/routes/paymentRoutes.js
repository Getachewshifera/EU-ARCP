// Purpose: Maps authenticated subscription and Telebirr notification endpoints.
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const controller = require('../controllers/paymentController');

const router = express.Router();
router.post('/telebirr/notify', controller.telebirrNotify);
router.use(authMiddleware);
router.get('/status', controller.getUserStatus);
router.post('/checkout', controller.createCheckout);
router.get('/:paymentId/status', controller.getPaymentStatus);

module.exports = router;
