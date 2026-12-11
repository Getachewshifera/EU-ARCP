// Purpose: Stores post images in the configured private Supabase bucket.
const crypto = require('node:crypto');
const path = require('node:path');
const { getStorageConfig, getSupabaseClient } = require('../config/storage');

const IMAGE_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);
const POST_IMAGE_PATH = /^posts\/[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.(?:jpe?g|png|webp)$/i;

function isPostImagePath(storagePath) {
  return typeof storagePath === 'string' && POST_IMAGE_PATH.test(storagePath);
}

function validatePostImage(file) {
  const extension = path.extname(file?.originalname || '').toLowerCase();
  const expectedType = IMAGE_TYPES.get(extension);
  if (!file || !expectedType || file.mimetype !== expectedType
    || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return { error: 'Upload a valid JPEG, PNG, or WebP post image.' };
  }

  const signatureValid = extension === '.jpg' || extension === '.jpeg'
    ? file.buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    : extension === '.png'
      ? file.buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : file.buffer.length >= 12
        && file.buffer.toString('ascii', 0, 4) === 'RIFF'
        && file.buffer.toString('ascii', 8, 12) === 'WEBP';
  return signatureValid
    ? { value: { extension, mimeType: expectedType } }
    : { error: 'The post image signature is invalid.' };
}

async function uploadPostImage(file) {
  const validation = validatePostImage(file);
  if (validation.error) {
    const error = new Error(validation.error);
    error.status = 400;
    throw error;
  }

  const storagePath = `posts/${crypto.randomUUID()}${validation.value.extension}`;
  const { bucket } = getStorageConfig();
  const { error: uploadError } = await getSupabaseClient().storage.from(bucket).upload(storagePath, file.buffer, {
    contentType: validation.value.mimeType,
    upsert: false,
  });
  if (uploadError) {
    const error = new Error('Unable to store the post image.');
    error.status = 502;
    throw error;
  }
  return { storagePath, mimeType: validation.value.mimeType };
}

async function downloadPostImage(storagePath) {
  if (!isPostImagePath(storagePath)) {
    const error = new Error('Stored post image path is invalid.');
    error.status = 500;
    throw error;
  }

  const { bucket } = getStorageConfig();
  const { data, error: downloadError } = await getSupabaseClient().storage.from(bucket).download(storagePath);
  if (downloadError || !data || typeof data.arrayBuffer !== 'function') {
    const isMissing = String(downloadError?.statusCode || '') === '404';
    const error = new Error(isMissing ? 'Post image was not found.' : 'Unable to retrieve the post image.');
    error.status = isMissing ? 404 : 502;
    throw error;
  }
  return Buffer.from(await data.arrayBuffer());
}

async function removePostImage(storagePath) {
  if (!isPostImagePath(storagePath)) {
    const error = new Error('Stored post image path is invalid.');
    error.status = 500;
    throw error;
  }

  const { bucket } = getStorageConfig();
  const { error: removeError } = await getSupabaseClient().storage.from(bucket).remove([storagePath]);
  if (removeError) {
    const error = new Error('Unable to remove the stored post image.');
    error.status = 502;
    throw error;
  }
}

module.exports = {
  downloadPostImage,
  isPostImagePath,
  removePostImage,
  uploadPostImage,
  validatePostImage,
};
