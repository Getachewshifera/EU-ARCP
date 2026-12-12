const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

function loadAvatarService(storage, directories = {}) {
  const servicePath = require.resolve('../services/avatarService');
  const previousService = require.cache[servicePath];
  const originalLoad = Module._load;
  delete require.cache[servicePath];
  Module._load = function loadStorageMock(request, parent, isMain) {
    if (parent?.filename === servicePath && request === '../config/storage') return storage;
    if (parent?.filename === servicePath && request === '../middleware/uploadMiddleware') return directories;
    return originalLoad.call(this, request, parent, isMain);
  };
  let service;
  try {
    service = require('../services/avatarService');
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
              async createSignedUrl(storagePath, expiresIn) {
                calls.push({ type: 'sign', storagePath, expiresIn });
                if (!objects.has(storagePath)) {
                  return { data: null, error: { statusCode: '404', message: 'Object not found' } };
                }
                return {
                  data: { signedUrl: `https://private.example/${encodeURIComponent(storagePath)}?token=fresh` },
                  error: null,
                };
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

test('profile avatars are validated, stored under their owner, signed, and removable', async () => {
  const storage = createStorageHarness();
  const { service, restore } = loadAvatarService(storage);
  const userId = '507f1f77bcf86cd799439015';
  const file = {
    originalname: 'profile.png',
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
  };
  try {
    assert.deepEqual(service.validateAvatarFile(file), {
      value: { extension: '.png', mimeType: 'image/png' },
    });
    assert.match(service.validateAvatarFile({ ...file, buffer: Buffer.from('not an image') }).error, /signature/);

    const uploaded = await service.uploadAvatar(file, userId);
    assert.match(uploaded.storagePath, new RegExp(`^avatars/${userId}/[a-f\\d-]{36}\\.png$`, 'i'));
    assert.equal(storage.calls[0].storagePath, uploaded.storagePath);
    assert.equal(storage.calls[0].options.contentType, 'image/png');
    assert.equal(storage.calls[0].options.upsert, false);

    const signed = await service.getSignedAvatarUrl(uploaded.storagePath, userId);
    assert.match(signed.url, /^https:\/\/private\.example\//);
    assert.equal(signed.storagePath, uploaded.storagePath);
    assert.equal(storage.calls[1].expiresIn, 600);

    await assert.rejects(
      service.getSignedAvatarUrl(uploaded.storagePath, '507f1f77bcf86cd799439016'),
      { code: 'AVATAR_OBJECT_NOT_FOUND' },
    );
    await service.removeAvatar(uploaded.storagePath);
    assert.equal(storage.objects.has(uploaded.storagePath), false);
  } finally {
    restore();
  }
});

test('filename-only avatar records are normalized to their previous Supabase object path', () => {
  const { service, restore } = loadAvatarService(createStorageHarness());
  try {
    const filename = '3b241101-e2bb-4255-8caf-4136c566a962.png';
    assert.equal(service.normalizeAvatarPath(filename), `avatars/${filename}`);
    assert.equal(service.normalizeAvatarPath(`avatars/${filename}`), `avatars/${filename}`);
    assert.equal(service.normalizeAvatarPath('../private.png'), null);
  } finally {
    restore();
  }
});

test('legacy local avatar files migrate into the user-scoped private bucket path', async (context) => {
  const storage = createStorageHarness();
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'euarcp-avatar-'));
  const avatarDirectory = path.join(temporaryDirectory, 'avatars');
  await fs.mkdir(avatarDirectory);
  const filename = `${crypto.randomUUID()}.png`;
  await fs.writeFile(path.join(avatarDirectory, filename), Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
  ]));
  context.after(async () => fs.rm(temporaryDirectory, { recursive: true, force: true }));

  const { service, restore } = loadAvatarService(storage, {
    avatarDirectory,
    uploadDirectory: temporaryDirectory,
  });
  try {
    const userId = '507f1f77bcf86cd799439015';
    const avatar = await service.getSignedAvatarUrl(`/uploads/${filename}`, userId);
    assert.equal(avatar.migratedFrom, filename);
    assert.match(avatar.storagePath, new RegExp(`^avatars/${userId}/[a-f\\d-]{36}\\.png$`, 'i'));
    assert.equal(storage.objects.has(avatar.storagePath), true);
  } finally {
    restore();
  }
});
