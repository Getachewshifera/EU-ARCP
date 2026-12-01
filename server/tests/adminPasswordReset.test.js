const assert = require('node:assert/strict');
const { test } = require('node:test');
const User = require('../models/User');
const ActivityLog = require('../models/ActivityLog');
const { requestUserPasswordReset } = require('../controllers/adminController');
const { changePassword } = require('../controllers/userController');
const { hashPassword, verifyPassword } = require('../utils/password');
const { validatePasswordPolicy } = require('../services/passwordService');

test('admin password reset generates a temporary password and requires the user to change it', async (t) => {
  const user = {
    _id: 'user-123',
    username: 'student-123',
    status: 'ACTIVE',
    isActive: true,
    otpHash: 'old-otp',
    otpPurpose: 'password-reset',
    otpExpiresAt: new Date(),
    otpAttempts: 3,
    otpLockedUntil: new Date(),
    resetTokenHash: 'old-token',
    resetTokenExpiresAt: new Date(),
    async save() {},
  };
  let auditEntry;
  t.mock.method(User, 'findOne', async () => user);
  t.mock.method(ActivityLog, 'create', async (entry) => {
    auditEntry = entry;
    return entry;
  });

  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
  let error;
  await requestUserPasswordReset({
    body: { username: ' STUDENT-123 ' },
    user: { _id: 'admin-1' },
    ip: '127.0.0.1',
  }, response, (caught) => { error = caught; });

  assert.equal(error, undefined);
  assert.equal(response.statusCode, 200);
  assert.equal(response.payload.username, user.username);
  assert.equal(validatePasswordPolicy(response.payload.temporaryPassword), null);
  assert.equal(await verifyPassword(response.payload.temporaryPassword, user.password), true);
  assert.equal(user.mustChangePassword, true);
  assert.equal(user.otpHash, undefined);
  assert.equal(user.otpPurpose, undefined);
  assert.equal(user.otpExpiresAt, undefined);
  assert.equal(user.otpAttempts, 0);
  assert.equal(user.otpLockedUntil, null);
  assert.equal(user.resetTokenHash, undefined);
  assert.equal(user.resetTokenExpiresAt, undefined);
  assert.equal(auditEntry.action, 'user.password_reset_by_admin');
  assert.deepEqual(auditEntry.metadata, { username: user.username });
  assert.equal(JSON.stringify(auditEntry).includes(response.payload.temporaryPassword), false);
  assert.match(response.payload.message, /change it and remember their new password/i);
});

test('changing the temporary password clears the required-change flag', async (t) => {
  const user = {
    password: await hashPassword('Temporary1!'),
    mustChangePassword: true,
    async save() {},
  };
  t.mock.method(User, 'findById', () => ({
    select: async () => user,
  }));
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
  let error;
  await changePassword({
    body: { currentPassword: 'Temporary1!', newPassword: 'Permanent1!' },
    user: { _id: 'user-123' },
  }, response, (caught) => { error = caught; });

  assert.equal(error, undefined);
  assert.equal(response.statusCode, 200);
  assert.equal(await verifyPassword('Permanent1!', user.password), true);
  assert.equal(user.mustChangePassword, false);
  assert.ok(user.passwordChangedAt instanceof Date);
});
