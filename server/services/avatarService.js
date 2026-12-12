// Purpose: Validates and stores profile avatars in private Supabase Storage.
const crypto = require('node:crypto');
const path = require('node:path');
const { getStorageConfig, getSupabaseClient } = require('../config/storage');

const AVATAR_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);
const AVATAR_FILENAME = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.(?:jpe?g|png|webp)$/i;

function isAvatarFilename(filename) {
  return typeof filename === 'string' && AVATAR_FILENAME.test(filename);
}

function validateAvatarFile(file) {
  const extension = path.extname(file?.originalname || '').toLowerCase();
  const mimeType = AVATAR_TYPES.get(extension);
  if (!file || !mimeType || file.mimetype !== mimeType
    || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return { error: 'Upload a valid JPEG, PNG, or WebP profile photo.' };
  }

  const signatureValid = extension === '.jpg' || extension === '.jpeg'
    ? file.buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    : extension === '.png'
      ? file.buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : file.buffer.length >= 12
        && file.buffer.toString('ascii', 0, 4) === 'RIFF'
        && file.buffer.toString('ascii', 8, 12) === 'WEBP';

  return signatureValid
    ? { value: { extension, mimeType } }
    : { error: 'The profile photo signature does not match its file type.' };
}

async function uploadAvatar(file) {
  const validation = validateAvatarFile(file);
  if (validation.error) {
    const error = new Error(validation.error);
    error.status = 400;
    throw error;
  }

  const filename = `${crypto.randomUUID()}${validation.value.extension}`;
  const { bucket } = getStorageConfig();
  const { error: uploadError } = await getSupabaseClient().storage.from(bucket).upload(
    `avatars/${filename}`,
    file.buffer,
    { contentType: validation.value.mimeType, upsert: false },
  );
  if (uploadError) {
    const error = new Error('Unable to store the profile photo.');
    error.status = 502;
    throw error;
  }
  return { filename, mimeType: validation.value.mimeType };
}

async function downloadAvatar(filename) {
  if (!isAvatarFilename(filename)) return null;

  const { bucket } = getStorageConfig();
  const { data, error: downloadError } = await getSupabaseClient()
    .storage.from(bucket).download(`avatars/${filename}`);
  if (downloadError || !data || typeof data.arrayBuffer !== 'function') {
    if (String(downloadError?.statusCode || '') === '404') return null;
    const error = new Error('Unable to retrieve the profile photo.');
    error.status = 502;
    throw error;
  }
  return {
    buffer: Buffer.from(await data.arrayBuffer()),
    mimeType: AVATAR_TYPES.get(path.extname(filename).toLowerCase()),
  };
}

async function removeAvatar(filename) {
  if (!isAvatarFilename(filename)) return;

  const { bucket } = getStorageConfig();
  const { error: removeError } = await getSupabaseClient().storage.from(bucket)
    .remove([`avatars/${filename}`]);
  if (removeError) {
    const error = new Error('Unable to remove the stored profile photo.');
    error.status = 502;
    throw error;
  }
}

module.exports = {
  downloadAvatar,
  isAvatarFilename,
  removeAvatar,
  uploadAvatar,
  validateAvatarFile,
};
