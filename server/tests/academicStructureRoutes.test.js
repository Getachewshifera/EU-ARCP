const assert = require('node:assert/strict');
const test = require('node:test');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const universityRoutes = require('../routes/universityRoutes');

test('academic structure GET and PUT routes require authentication and administrator authorization', () => {
  const routes = universityRoutes.stack
    .map((layer) => layer.route)
    .filter((route) => route?.path === '/:id/academic-structure');

  assert.equal(routes.length, 2);
  const methods = routes.map((route) => Object.keys(route.methods).find((method) => route.methods[method]));
  assert.deepEqual(new Set(methods), new Set(['get', 'put']));
  for (const route of routes) {
    assert.equal(route.stack[0].handle, authMiddleware);
    assert.equal(route.stack[1].handle, adminMiddleware);
  }
});
