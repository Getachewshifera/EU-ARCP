const assert = require('node:assert/strict');
const test = require('node:test');
const Material = require('../models/Material');
const storage = require('../config/storage');

const originalFindById = Material.findById;
const originalGetStorageConfig = storage.getStorageConfig;
const originalGetSupabaseClient = storage.getSupabaseClient;
const signedUrlCalls = [];
const item = {
  _id: '507f1f77bcf86cd799439014',
  uploader: '507f1f77bcf86cd799439013',
  status: 'approved',
  storagePath: 'universities/507f1f77bcf86cd799439011/departments/507f1f77bcf86cd799439012/users/507f1f77bcf86cd799439013/123e4567-e89b-42d3-a456-426614174000.pdf',
  fileName: 'notes.pdf',
};

storage.getStorageConfig = () => ({ bucket: 'private-materials' });
storage.getSupabaseClient = () => ({
  storage: {
    from(bucket) {
      assert.equal(bucket, 'private-materials');
      return {
        async createSignedUrl(...args) {
          signedUrlCalls.push(args);
          return { data: { signedUrl: `https://storage.example/${signedUrlCalls.length}` }, error: null };
        },
      };
    },
  },
});
Material.findById = () => ({ select: async () => item });

const { download, open } = require('../controllers/materialController');

function createResponse() {
  return {
    headers: {},
    body: null,
    set(name, value) { this.headers[name] = value; return this; },
    json(body) { this.body = body; return this; },
    status(statusCode) { this.statusCode = statusCode; return this; },
  };
}

test('open links are inline while download links force a file download', async () => {
  const request = {
    params: { id: item._id },
    user: { _id: item.uploader, role: 'student' },
  };
  const openResponse = createResponse();
  const downloadResponse = createResponse();

  try {
    await open(request, openResponse, (error) => { throw error; });
    await download(request, downloadResponse, (error) => { throw error; });

    assert.deepEqual(signedUrlCalls[0], [item.storagePath, 60]);
    assert.deepEqual(signedUrlCalls[1], [item.storagePath, 60, { download: item.fileName }]);
    assert.equal(openResponse.body.url, 'https://storage.example/1');
    assert.equal(downloadResponse.body.url, 'https://storage.example/2');
  } finally {
    Material.findById = originalFindById;
    storage.getStorageConfig = originalGetStorageConfig;
    storage.getSupabaseClient = originalGetSupabaseClient;
  }
});
