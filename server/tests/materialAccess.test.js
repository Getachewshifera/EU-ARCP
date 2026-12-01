const assert = require('node:assert/strict');
const test = require('node:test');
const Material = require('../models/Material');
const { canAccessMaterial, list } = require('../controllers/materialController');

test('approved materials are accessible across university and department boundaries', async () => {
  const uploaderId = '507f1f77bcf86cd799439011';
  const otherUser = {
    _id: '507f1f77bcf86cd799439012',
    role: 'student',
    university: '507f1f77bcf86cd799439013',
    department: '507f1f77bcf86cd799439014',
  };

  assert.equal(await canAccessMaterial(otherUser, {
    uploader: uploaderId,
    university: '507f1f77bcf86cd799439015',
    department: '507f1f77bcf86cd799439016',
    category: '507f1f77bcf86cd799439017',
    status: 'approved',
  }), true);
  assert.equal(await canAccessMaterial(otherUser, { uploader: uploaderId, status: 'approved' }), true);
  assert.equal(await canAccessMaterial(otherUser, { uploader: uploaderId, status: 'pending' }), false);
  assert.equal(await canAccessMaterial(otherUser, { uploader: otherUser._id, status: 'pending' }), true);
  assert.equal(await canAccessMaterial(null, { uploader: uploaderId, status: 'approved' }), false);
});

test('authenticated material listings include all approved materials', async () => {
  const originalFind = Material.find;
  let receivedFilter;
  Material.find = (filter) => {
    receivedFilter = filter;
    return {
      populate() { return this; },
      sort() { return this; },
      limit() { return this; },
      async lean() { return []; },
    };
  };

  try {
    const response = {
      statusCode: 200,
      body: null,
      status(statusCode) { this.statusCode = statusCode; return this; },
      json(body) { this.body = body; return this; },
    };
    await list({
      user: {
        _id: '507f1f77bcf86cd799439011',
        role: 'student',
        university: '507f1f77bcf86cd799439012',
        department: '507f1f77bcf86cd799439013',
      },
      query: {},
    }, response, (error) => { throw error; });

    assert.deepEqual(receivedFilter, { status: 'approved' });
    assert.deepEqual(response.body, { items: [] });
  } finally {
    Material.find = originalFind;
  }
});
