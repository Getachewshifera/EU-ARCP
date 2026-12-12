// Purpose: Maps user/profile URLs to their handlers.
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const { uploadAvatar, uploadChatBackground } = require('../middleware/uploadMiddleware');
const { getUserAvatarUrl } = require('../controllers/avatarController');
const {
  listUsers,
  updateUser,
  deleteUser,
  getCurrentUser,
  getCurrentChatAppearance,
  updateCurrentChatAppearance,
  uploadCurrentChatBackground,
  getCurrentChatBackground,
  deleteCurrentChatBackground,
  updateCurrentUser,
  changePassword,
  uploadProfilePhoto,
} = require('../controllers/userController');

const router = express.Router();

router.use(authMiddleware);
router.get('/me', getCurrentUser);
router.get('/me/chat-appearance', getCurrentChatAppearance);
router.patch('/me/chat-appearance', updateCurrentChatAppearance);
router.get('/me/chat-appearance/image', getCurrentChatBackground);
router.post('/me/chat-appearance/image', uploadChatBackground.single('image'), uploadCurrentChatBackground);
router.delete('/me/chat-appearance/image', deleteCurrentChatBackground);
router.patch('/me', updateCurrentUser);
router.patch('/me/password', changePassword);
router.patch('/me/photo', uploadAvatar.single('photo'), uploadProfilePhoto);
router.get('/:id/avatar-url', getUserAvatarUrl);
router.get('/', adminMiddleware, listUsers);
router.patch('/:id', adminMiddleware, updateUser);
router.delete('/:id', adminMiddleware, deleteUser);

module.exports = router;

