const assert = require('node:assert/strict');
const test = require('node:test');
const app = require('../server');

test('profile photos are not available through unauthenticated public avatar routes', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const signedUrlResponse = await fetch(`${origin}/api/users/507f1f77bcf86cd799439015/avatar-url`);
    assert.equal(signedUrlResponse.status, 401);
    for (const route of [
      '/avatars/3b241101-e2bb-4255-8caf-4136c566a962.png',
      '/legacy-avatars/1730000000-a1b2c3.png',
    ]) {
      const response = await fetch(`${origin}${route}`);
      assert.equal(response.status, 404);
    }
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
