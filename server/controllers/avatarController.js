// Purpose: Serves profile avatars stored in the private shared storage bucket.
const { downloadAvatar, isAvatarFilename } = require('../services/avatarService');

async function getAvatar(request, response, next) {
  const { filename } = request.params;
  if (!isAvatarFilename(filename)) return response.sendStatus(404);

  try {
    const avatar = await downloadAvatar(filename);
    if (!avatar) return response.sendStatus(404);
    response.type(avatar.mimeType);
    response.set('Cache-Control', 'public, max-age=3600');
    return response.send(avatar.buffer);
  } catch (error) {
    return next(error);
  }
}

module.exports = { getAvatar };
