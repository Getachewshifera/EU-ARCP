const assert = require('node:assert/strict');
const { test } = require('node:test');
const User = require('../models/User');
const { activateAccount, verifyOtp } = require('../controllers/authController');
const { hashPassword, hashSecret, verifyPassword } = require('../utils/password');

function createResponse() {
  return {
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
}

async function invoke(handler, body) {
  const response = createResponse();
  let error;
  await handler({ body }, response, (caught) => { error = caught; });
  return { response, error };
}

test('registration OTP is single-use, expires, and verifies email before account activation', async (t) => {
  const user = {
    email: 'student@example.com',
    status: 'PENDING_ACTIVATION',
    emailVerified: false,
    otpHash: hashSecret('001234'),
    otpPurpose: 'registration',
    otpExpiresAt: new Date(Date.now() + 60_000),
    otpAttempts: 0,
    otpLockedUntil: null,
    activationExpiresAt: new Date(Date.now() + 60_000),
    async save() {},
  };
  t.mock.method(User, 'findOne', (filter) => {
    assert.deepEqual(filter, { email: 'student@example.com' });
    return { select: async () => user };
  });

  const invalid = await invoke(verifyOtp, {
    email: user.email,
    otp: '009999',
    purpose: 'registration',
  });
  assert.equal(invalid.response.statusCode, 400);
  assert.equal(user.otpAttempts, 1);
  assert.equal(user.emailVerified, false);

  user.otpExpiresAt = new Date(Date.now() - 1);
  const expired = await invoke(verifyOtp, {
    email: user.email,
    otp: '001234',
    purpose: 'registration',
  });
  assert.equal(expired.response.statusCode, 400);
  assert.equal(user.otpHash, undefined);
  assert.equal(user.emailVerified, false);

  const reused = await invoke(verifyOtp, {
    email: user.email,
    otp: '001234',
    purpose: 'registration',
  });
  assert.equal(reused.response.statusCode, 400);

  user.otpHash = hashSecret('001234');
  user.otpPurpose = 'registration';
  user.otpExpiresAt = new Date(Date.now() + 60_000);
  const verified = await invoke(verifyOtp, {
    email: user.email,
    otp: '001234',
    purpose: 'registration',
  });
  assert.equal(verified.response.statusCode, 200);
  assert.equal(verified.response.payload.verified, true);
  assert.equal(user.emailVerified, true);
  assert.equal(user.status, 'PENDING_ACTIVATION');
  assert.equal(user.otpHash, undefined);
});

test('account activation is rejected until the registration email OTP is verified', async (t) => {
  const user = {
    status: 'PENDING_ACTIVATION',
    emailVerified: false,
    activationExpiresAt: new Date(Date.now() + 60_000),
    async save() {},
  };
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));

  const result = await invoke(activateAccount, {
    username: 'student-123',
    email: 'student@example.com',
    currentPassword: 'Temporary1!',
    newPassword: 'Permanent1!',
    confirmPassword: 'Permanent1!',
  });

  assert.equal(result.response.statusCode, 403);
  assert.match(result.response.payload.message, /verify your email/i);
  assert.equal(user.status, 'PENDING_ACTIVATION');
});

test('a verified registration can activate with its temporary password and choose a permanent password', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'registration-test-secret-that-is-long-enough';
  t.after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const user = {
    _id: '507f1f77bcf86cd799439011',
    username: 'student-123',
    email: 'student@example.com',
    role: 'student',
    status: 'PENDING_ACTIVATION',
    emailVerified: true,
    isActive: true,
    password: await hashPassword('Temporary1!'),
    activationExpiresAt: new Date(Date.now() + 60_000),
    async save() {},
    toObject() {
      return { ...this };
    },
  };
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));

  const result = await invoke(activateAccount, {
    username: user.username,
    email: user.email,
    currentPassword: 'Temporary1!',
    newPassword: 'Permanent1!',
    confirmPassword: 'Permanent1!',
  });

  assert.equal(result.error, undefined);
  assert.equal(result.response.statusCode, 200);
  assert.equal(result.response.payload.user.status, 'ACTIVE');
  assert.equal(user.status, 'ACTIVE');
  assert.equal(user.emailVerified, true);
  assert.equal(user.mustChangePassword, false);
  assert.equal(await verifyPassword('Permanent1!', user.password), true);
});
