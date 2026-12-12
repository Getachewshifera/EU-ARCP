const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

function loadAvatarController(User, avatarService) {
  const controllerPath = require.resolve('../controllers/avatarController');
  const previousController = require.cache[controllerPath];
  const originalLoad = Module._load;
  delete require.cache[controllerPath];
  Module._load = function loadDependenciesMock(request, parent, isMain) {
    if (parent?.filename === controllerPath && request === '../models/User') return User;
    if (parent?.filename === controllerPath && request === '../services/avatarService') return avatarService;
    return originalLoad.call(this, request, parent, isMain);
  };
  let controller;
  try {
    controller = require('../controllers/avatarController');
  } finally {
    Module._load = originalLoad;
  }
  return {
    controller,
    restore() {
      delete require.cache[controllerPath];
      if (previousController) require.cache[controllerPath] = previousController;
    },
  };
}

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

test('avatar URL endpoint returns a short-lived URL for the requested stored user photo', async () => {
  const id = '507f1f77bcf86cd799439015';
  const user = {
    _id: id,
    profilePhoto: `avatars/${id}/3b241101-e2bb-4255-8caf-4136c566a962.png`,
    save: async () => {},
  };
  const { controller, restore } = loadAvatarController({
    findById(requestedId) {
      assert.equal(requestedId, id);
      return { select: async () => user };
    },
  }, {
    getSignedAvatarUrl: async (profilePhoto, userId) => {
      assert.equal(profilePhoto, user.profilePhoto);
      assert.equal(userId, id);
      return { url: 'https://private.example/avatar?token=fresh', expiresAt: '2026-03-01T12:10:00.000Z', storagePath: profilePhoto };
    },
    removeAvatar: async () => {},
    removeLegacyAvatarFile: async () => {},
  });
  try {
    const response = createResponse();
    await controller.getUserAvatarUrl({ params: { id } }, response, assert.fail);
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['Cache-Control'], 'private, no-store');
    assert.deepEqual(response.payload, {
      url: 'https://private.example/avatar?token=fresh',
      expiresAt: '2026-03-01T12:10:00.000Z',
    });
  } finally {
    restore();
  }
});

test('avatar URL endpoint persists the new path after migrating a legacy local photo', async () => {
  const id = '507f1f77bcf86cd799439015';
  let saved = false;
  let removed = false;
  const user = {
    _id: id,
    profilePhoto: '/uploads/97f39342-2ff5-4698-885c-83a9d3744e94.png',
    async save() { saved = true; },
  };
  const newPath = `avatars/${id}/3b241101-e2bb-4255-8caf-4136c566a962.png`;
  const { controller, restore } = loadAvatarController({
    findById: () => ({ select: async () => user }),
  }, {
    getSignedAvatarUrl: async () => ({
      url: 'https://private.example/avatar?token=fresh',
      expiresAt: '2026-03-01T12:10:00.000Z',
      storagePath: newPath,
      migratedFrom: '97f39342-2ff5-4698-885c-83a9d3744e94.png',
    }),
    removeAvatar: async () => {},
    removeLegacyAvatarFile: async () => { removed = true; },
  });
  try {
    const response = createResponse();
    await controller.getUserAvatarUrl({ params: { id } }, response, assert.fail);
    assert.equal(saved, true);
    assert.equal(removed, true);
    assert.equal(user.profilePhoto, newPath);
    assert.equal(response.statusCode, 200);
  } finally {
    restore();
  }
});

test('avatar URL endpoint rejects invalid user IDs before querying storage', async () => {
  const { controller, restore } = loadAvatarController({
    findById() {
      assert.fail('invalid IDs must not reach the user model');
    },
  }, {});
  try {
    const response = createResponse();
    await controller.getUserAvatarUrl({ params: { id: '..%2Fprivate' } }, response, assert.fail);
    assert.equal(response.statusCode, 400);
    assert.equal(response.payload.message, 'User id is invalid.');
  } finally {
    restore();
  }
});
