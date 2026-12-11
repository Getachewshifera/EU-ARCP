const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');

function query(value) {
  return {
    select() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function loadPostController(mocks) {
  const controllerPath = require.resolve('../controllers/postController');
  const previousController = require.cache[controllerPath];
  const originalLoad = Module._load;
  delete require.cache[controllerPath];
  Module._load = function loadMockedModule(request, parent, isMain) {
    if (parent?.filename === controllerPath && mocks.has(request)) return mocks.get(request);
    return originalLoad.call(this, request, parent, isMain);
  };
  let controller;
  try {
    controller = require('../controllers/postController');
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
    body: null,
    headers: {},
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
    set(name, value) { this.headers[name] = value; return this; },
    type(value) { this.contentType = value; return this; },
    send(value) { this.body = value; return this; },
  };
}

test('creating a post stores the persistent image object path', async () => {
  const postId = '507f1f77bcf86cd799439011';
  let createdData;
  const Post = {
    async create(data) {
      createdData = data;
      return { _id: postId, ...data, toObject() { return { _id: postId, ...data }; } };
    },
  };
  const postImageService = {
    uploadPostImage: async () => ({ storagePath: 'posts/123e4567-e89b-42d3-a456-426614174000.png', mimeType: 'image/png' }),
    removePostImage: async () => {},
    isPostImagePath: (value) => typeof value === 'string' && value.startsWith('posts/'),
    downloadPostImage: async () => Buffer.alloc(0),
  };
  const harness = loadPostController(new Map([
    ['mongoose', { isValidObjectId: () => true }],
    ['../models/Post', Post],
    ['../services/postImageService', postImageService],
  ]));
  const response = createResponse();
  try {
    await harness.controller.create({
      body: { title: 'Update', content: 'A new library update.' },
      file: { originalname: 'library.png', mimetype: 'image/png', buffer: Buffer.from('png') },
      user: { _id: '507f1f77bcf86cd799439012' },
    }, response, (error) => { throw error; });

    assert.equal(response.statusCode, 201);
    assert.equal(createdData.imageFile, 'posts/123e4567-e89b-42d3-a456-426614174000.png');
    assert.equal(createdData.imageMimeType, 'image/png');
    assert.equal(response.body.item.imageUrl, `/api/posts/${postId}/image`);
  } finally {
    harness.restore();
  }
});

test('published post images are read from persistent storage and served by the API', async () => {
  const image = Buffer.from('persistent-image-bytes');
  const post = {
    imageFile: 'posts/123e4567-e89b-42d3-a456-426614174000.png',
    imageMimeType: 'image/png',
    status: 'published',
  };
  let downloadedPath = '';
  const Post = { findById: () => query(post) };
  const postImageService = {
    uploadPostImage: async () => ({}),
    removePostImage: async () => {},
    isPostImagePath: (value) => typeof value === 'string' && value.startsWith('posts/'),
    downloadPostImage: async (storagePath) => {
      downloadedPath = storagePath;
      return image;
    },
  };
  const harness = loadPostController(new Map([
    ['mongoose', { isValidObjectId: () => true }],
    ['../models/Post', Post],
    ['../services/postImageService', postImageService],
  ]));
  const response = createResponse();
  try {
    await harness.controller.image({ params: { id: '507f1f77bcf86cd799439011' } }, response, (error) => { throw error; });
    assert.equal(downloadedPath, post.imageFile);
    assert.equal(response.contentType, 'image/png');
    assert.deepEqual(response.body, image);
    assert.equal(response.headers['Cache-Control'], 'public, max-age=0, must-revalidate');
  } finally {
    harness.restore();
  }
});

test('published legacy image filenames are resolved safely inside the uploads directory', async () => {
  const post = { imageFile: 'image.png', imageMimeType: 'image/png', status: 'published' };
  let streamedPath = '';
  const Post = { findById: () => query(post) };
  const postImageService = {
    isPostImagePath: () => false,
    downloadPostImage: async () => { throw new Error('Persistent storage should not be used.'); },
  };
  const fs = {
    createReadStream(filePath) {
      streamedPath = filePath;
      return {
        on() { return this; },
        pipe(response) { return response; },
      };
    },
  };
  const harness = loadPostController(new Map([
    ['fs', fs],
    ['mongoose', { isValidObjectId: () => true }],
    ['../models/Post', Post],
    ['../services/postImageService', postImageService],
  ]));
  const response = createResponse();
  try {
    await harness.controller.image({ params: { id: '507f1f77bcf86cd799439011' } }, response, (error) => { throw error; });
    assert.equal(response.statusCode, 200);
    assert.equal(streamedPath, path.resolve(__dirname, '../uploads/posts/image.png'));
  } finally {
    harness.restore();
  }
});
