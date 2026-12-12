const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

function loadAvatarController(avatarService) {
  const controllerPath = require.resolve('../controllers/avatarController');
  const previousController = require.cache[controllerPath];
  const originalLoad = Module._load;
  delete require.cache[controllerPath];
  Module._load = function loadAvatarServiceMock(request, parent, isMain) {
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
    sendStatus(code) {
      this.statusCode = code;
      return this;
    },
    type(value) {
      this.contentType = value;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    send(value) {
      this.body = value;
      return this;
    },
  };
}

test('avatar endpoint serves persistent image bytes with a cacheable image response', async () => {
  const filename = '3b241101-e2bb-4255-8caf-4136c566a962.png';
  const buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const { controller, restore } = loadAvatarController({
    isAvatarFilename: (value) => value === filename,
    downloadAvatar: async () => ({ buffer, mimeType: 'image/png' }),
  });
  try {
    const response = createResponse();
    await controller.getAvatar({ params: { filename } }, response, assert.fail);
    assert.equal(response.contentType, 'image/png');
    assert.equal(response.headers['Cache-Control'], 'public, max-age=3600');
    assert.deepEqual(response.body, buffer);
  } finally {
    restore();
  }
});

test('avatar endpoint rejects paths that are not generated avatar filenames', async () => {
  const { controller, restore } = loadAvatarController({
    isAvatarFilename: () => false,
    async downloadAvatar() {
      assert.fail('invalid filename must not reach storage');
    },
  });
  try {
    const response = createResponse();
    await controller.getAvatar({ params: { filename: '..%2Fprivate.png' } }, response, assert.fail);
    assert.equal(response.statusCode, 404);
  } finally {
    restore();
  }
});
