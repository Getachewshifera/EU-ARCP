// Purpose: Maps administrative URLs to their handlers.
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const { dashboard, activityLogs, requestUserPasswordReset } = require('../controllers/adminController');
const contactController = require('../controllers/contactController');
const paymentController = require('../controllers/paymentController');
const { authRateLimit } = require('../middleware/rateLimitMiddleware');

const router = express.Router();
router.use(authMiddleware, adminMiddleware);
router.get('/dashboard', dashboard);
router.get('/payment-settings', paymentController.getAdminSettings);
router.put('/payment-settings', paymentController.updateAdminSettings);
router.get('/activity-logs', activityLogs);
router.post('/users/password-reset', authRateLimit, requestUserPasswordReset);
router.get('/contact-messages', contactController.list);
router.patch('/contact-messages/:id', contactController.update);

module.exports = router;
