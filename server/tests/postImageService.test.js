const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

function loadPostImageService(storage) {
  const servicePath = require.resolve('../services/postImageService');
  const previousService = require.cache[servicePath];
  const originalLoad = Module._load;
  delete require.cache[servicePath];
  Module._load = function loadStorageMock(request, parent, isMain) {
    if (parent?.filename === servicePath && request === '../config/storage') return storage;
    return originalLoad.call(this, request, parent, isMain);
  };
  let service;
  try {
    service = require('../services/postImageService');
  } finally {
    Module._load = originalLoad;
  }
  return {
    service,
    restore() {
      delete require.cache[servicePath];
      if (previousService) require.cache[servicePath] = previousService;
    },
  };
}

function createStorageHarness() {
  const objects = new Map();
  const calls = [];
  return {
    calls,
    objects,
    getStorageConfig() {
      return { bucket: 'private-assets' };
    },
    getSupabaseClient() {
      return {
        storage: {
          from(bucket) {
            assert.equal(bucket, 'private-assets');
            return {
              async upload(storagePath, buffer, options) {
                calls.push({ type: 'upload', storagePath, options });
                objects.set(storagePath, Buffer.from(buffer));
                return { error: null };
              },
              async download(storagePath) {
                calls.push({ type: 'download', storagePath });
                const buffer = objects.get(storagePath);
                return buffer
                  ? { data: new Blob([buffer]), error: null }
                  : { data: null, error: { statusCode: '404' } };
              },
              async remove(storagePaths) {
                calls.push({ type: 'remove', storagePaths });
                for (const storagePath of storagePaths) objects.delete(storagePath);
                return { error: null };
              },
            };
          },
        },
      };
    },
  };
}

test('post images are validated and persisted in private object storage', async () => {
  const storage = createStorageHarness();
  const { service, restore } = loadPostImageService(storage);
  const file = {
    originalname: 'library.png',
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
  };
  try {
    assert.deepEqual(service.validatePostImage(file), {
      value: { extension: '.png', mimeType: 'image/png' },
    });
    assert.match(service.validatePostImage({ ...file, buffer: Buffer.from('not an image') }).error, /signature/);

    const uploaded = await service.uploadPostImage(file);
    assert.match(uploaded.storagePath, /^posts\/[a-f\d-]{36}\.png$/i);
    assert.equal(uploaded.mimeType, 'image/png');
    assert.equal(storage.calls[0].options.contentType, 'image/png');
    assert.equal(storage.calls[0].options.upsert, false);
    assert.deepEqual(await service.downloadPostImage(uploaded.storagePath), file.buffer);

    await service.removePostImage(uploaded.storagePath);
    await assert.rejects(service.downloadPostImage(uploaded.storagePath), { status: 404 });
  } finally {
    restore();
  }
});
