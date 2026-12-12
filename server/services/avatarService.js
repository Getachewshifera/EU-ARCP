// Purpose: Validates and stores profile avatars in private Supabase Storage.
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { avatarDirectory, uploadDirectory } = require('../middleware/uploadMiddleware');
const { getStorageConfig, getSupabaseClient } = require('../config/storage');

const SIGNED_URL_TTL_SECONDS = 10 * 60;
const AVATAR_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);
const AVATAR_FILENAME = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.(?:jpe?g|png|webp)$/i;
const LEGACY_FILENAME = /^(?:[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}|\d+-[a-f\d]+)\.(?:jpe?g|png|webp)$/i;
const USER_AVATAR_PATH = /^avatars\/([a-f\d]{24})\/([a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.(?:jpe?g|png|webp))$/i;
const LEGACY_AVATAR_PATH = /^avatars\/([a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.(?:jpe?g|png|webp))$/i;

function isAvatarFilename(filename) {
  return typeof filename === 'string' && AVATAR_FILENAME.test(filename);
}

function normalizeAvatarPath(value, userId) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/^\/+/, '');
  const userPath = normalized.match(USER_AVATAR_PATH);
  if (userPath) {
    if (userId && userPath[1].toLowerCase() !== String(userId).toLowerCase()) return null;
    return normalized;
  }
  const legacyPath = normalized.match(LEGACY_AVATAR_PATH);
  if (legacyPath) return `avatars/${legacyPath[1]}`;
  if (isAvatarFilename(normalized)) return `avatars/${normalized}`;
  return null;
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

function createAvatarError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function uploadAvatar(file, userId) {
  const validation = validateAvatarFile(file);
  if (validation.error) throw createAvatarError(validation.error, 400, 'INVALID_AVATAR');
  if (!/^[a-f\d]{24}$/i.test(String(userId || ''))) {
    throw createAvatarError('The profile photo owner is invalid.', 400, 'INVALID_AVATAR_OWNER');
  }

  const filename = `${crypto.randomUUID()}${validation.value.extension}`;
  const storagePath = `avatars/${String(userId)}/${filename}`;
  const { bucket } = getStorageConfig();
  const { error: uploadError } = await getSupabaseClient().storage.from(bucket).upload(
    storagePath,
    file.buffer,
    { contentType: validation.value.mimeType, upsert: false },
  );
  if (uploadError) {
    throw createAvatarError('Unable to store the profile photo.', 502, 'AVATAR_UPLOAD_FAILED');
  }
  return { filename, storagePath, mimeType: validation.value.mimeType };
}

async function createSignedUrl(storagePath) {
  const { bucket } = getStorageConfig();
  const { data, error: signingError } = await getSupabaseClient().storage.from(bucket)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
  if (signingError || !data?.signedUrl) {
    const isMissing = String(signingError?.statusCode || signingError?.status || '') === '404'
      || /object.*not found/i.test(signingError?.message || '');
    throw createAvatarError(
      isMissing ? 'The stored profile photo is no longer available.' : 'Unable to retrieve the profile photo.',
      isMissing ? 404 : 502,
      isMissing ? 'AVATAR_OBJECT_NOT_FOUND' : 'AVATAR_SIGNING_FAILED',
    );
  }

  return {
    url: data.signedUrl,
    expiresAt: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
    storagePath,
  };
}

function legacyFilename(value) {
  if (typeof value !== 'string') return '';
  const normalized = value.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const match = normalized.match(/^(?:(?:uploads|avatars)\/)*(?<filename>[^/]+)$/i);
  const filename = match?.groups?.filename || '';
  return LEGACY_FILENAME.test(filename) ? filename : '';
}

async function findLegacyLocalAvatar(value) {
  const filename = legacyFilename(value);
  if (!filename) return null;

  for (const directory of [avatarDirectory, uploadDirectory]) {
    const localPath = path.join(directory, filename);
    try {
      const buffer = await fs.readFile(localPath);
      const file = {
        originalname: filename,
        mimetype: AVATAR_TYPES.get(path.extname(filename).toLowerCase()),
        buffer,
      };
      const validation = validateAvatarFile(file);
      if (validation.error) {
        throw createAvatarError('The legacy profile photo is not a valid image.', 422, 'INVALID_LEGACY_AVATAR');
      }
      return { file, localPath, filename };
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
  }
  return null;
}

async function migrateLegacyAvatar(value, userId) {
  const legacy = await findLegacyLocalAvatar(value);
  if (!legacy) return null;

  const uploaded = await uploadAvatar(legacy.file, userId);
  try {
    return {
      ...(await createSignedUrl(uploaded.storagePath)),
      migratedFrom: legacy.filename,
    };
  } catch (signingError) {
    await removeAvatar(uploaded.storagePath).catch((cleanupError) => {
      console.error('Unable to remove a migrated profile photo after signing failed:', cleanupError.message);
    });
    throw signingError;
  }
}

async function getSignedAvatarUrl(profilePhoto, userId) {
  const storagePath = normalizeAvatarPath(profilePhoto, userId);
  if (!storagePath) {
    const migrated = await migrateLegacyAvatar(profilePhoto, userId);
    if (migrated) return migrated;
    throw createAvatarError('The profile photo reference is invalid.', 404, 'AVATAR_OBJECT_NOT_FOUND');
  }

  try {
    return await createSignedUrl(storagePath);
  } catch (error) {
    if (error.code !== 'AVATAR_OBJECT_NOT_FOUND') throw error;
    const migrated = await migrateLegacyAvatar(profilePhoto, userId);
    if (migrated) return migrated;
    throw error;
  }
}

async function removeAvatar(profilePhoto) {
  const storagePath = normalizeAvatarPath(profilePhoto);
  if (!storagePath) return;

  const { bucket } = getStorageConfig();
  const { error: removeError } = await getSupabaseClient().storage.from(bucket).remove([storagePath]);
  if (removeError) {
    throw createAvatarError('Unable to remove the stored profile photo.', 502, 'AVATAR_REMOVE_FAILED');
  }
}

async function removeLegacyAvatarFile(profilePhoto) {
  const filename = legacyFilename(profilePhoto);
  if (!filename) return;

  for (const directory of [avatarDirectory, uploadDirectory]) {
    try {
      await fs.unlink(path.join(directory, filename));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

module.exports = {
  getSignedAvatarUrl,
  isAvatarFilename,
  normalizeAvatarPath,
  removeAvatar,
  removeLegacyAvatarFile,
  uploadAvatar,
  validateAvatarFile,
};
