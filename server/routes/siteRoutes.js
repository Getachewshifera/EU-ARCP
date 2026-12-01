// Purpose: Public site appearance read and admin-only updates.
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const { uploadSiteImage } = require('../middleware/uploadMiddleware');
const controller = require('../controllers/siteController');

const router = express.Router();
router.get('/appearance', controller.getAppearance);
router.put('/appearance', authMiddleware, adminMiddleware, controller.updateAppearance);
router.get('/assets/:filename', controller.getSiteImage);
router.post('/appearance/image', authMiddleware, adminMiddleware, uploadSiteImage.single('image'), controller.uploadAppearanceImage);
router.get('/chat', controller.getChatStatus);
router.put('/chat', authMiddleware, adminMiddleware, controller.updateChatStatus);
router.get('/maintenance', controller.getMaintenance);
router.put('/maintenance', authMiddleware, adminMiddleware, controller.updateMaintenance);

module.exports = router;
