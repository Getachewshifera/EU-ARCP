// Purpose: Issues authenticated, short-lived URLs for private profile photos.
const mongoose = require('mongoose');
const User = require('../models/User');
const {
  getSignedAvatarUrl,
  removeAvatar,
  removeLegacyAvatarFile,
} = require('../services/avatarService');

async function getUserAvatarUrl(request, response, next) {
  const { id } = request.params;
  if (!mongoose.isValidObjectId(id)) {
    return response.status(400).json({ message: 'User id is invalid.' });
  }

  try {
    const user = await User.findById(id).select('profilePhoto');
    if (!user) return response.status(404).json({ message: 'User was not found.' });
    if (!user.profilePhoto) {
      return response.status(404).json({ message: 'This user has no profile photo.' });
    }

    const previousPhoto = user.profilePhoto;
    const avatar = await getSignedAvatarUrl(previousPhoto, user._id);
    if (avatar.storagePath !== previousPhoto) {
      user.profilePhoto = avatar.storagePath;
      try {
        await user.save();
      } catch (error) {
        if (avatar.migratedFrom) {
          await removeAvatar(avatar.storagePath).catch((cleanupError) => {
            console.error('Unable to remove a migrated profile photo after its database update failed:', cleanupError.message);
          });
        }
        throw error;
      }
      if (avatar.migratedFrom) {
        await removeLegacyAvatarFile(previousPhoto).catch((cleanupError) => {
          console.error('Unable to remove the migrated local profile photo:', cleanupError.message);
        });
      }
    }

    response.set('Cache-Control', 'private, no-store');
    return response.json({ url: avatar.url, expiresAt: avatar.expiresAt });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getUserAvatarUrl };
