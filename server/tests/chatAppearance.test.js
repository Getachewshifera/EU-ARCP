const assert = require('node:assert/strict');
const test = require('node:test');
const { validateChatAppearance } = require('../validators/chatAppearanceValidator');

test('private chat appearance accepts and normalizes colors', () => {
  assert.deepEqual(validateChatAppearance({
    backgroundColor: '#DCE8D3',
    textColor: '#182318',
  }).value, {
    backgroundColor: '#dce8d3',
    textColor: '#182318',
  });
});

test('private chat appearance rejects invalid colors and extra fields', () => {
  assert.match(validateChatAppearance({ textColor: 'red' }).error, /hexadecimal/);
  assert.match(validateChatAppearance({ backgroundImage: '/other-user-image.png' }).error, /background color or text color/);
});
