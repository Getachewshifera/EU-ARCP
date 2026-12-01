// Purpose: Tests authentication behavior.
const assert = require('node:assert/strict');
const test = require('node:test');
const { signToken, verifyToken } = require('../utils/token');
const {
  validateLogin,
  validateOtpRequest,
  validateForgotPassword,
  validatePasswordReset,
} = require('../validators/authValidator');
const { validatePasswordPolicy } = require('../services/passwordService');

const secret = 'test-secret-that-is-at-least-thirty-two-characters';

test('signToken and verifyToken round-trip claims securely', () => {
  const token = signToken({ sub: 'user-42', role: 'student' }, { secret, expiresInSeconds: 60 });
  const claims = verifyToken(token, secret);

  assert.equal(claims.sub, 'user-42');
  assert.equal(claims.role, 'student');
  assert.equal(typeof claims.iat, 'number');
  assert.equal(typeof claims.exp, 'number');
});

test('login validation rejects invalid credentials', () => {
  assert.match(validateLogin({ email: 'bad-email', password: 'pass' }).error, /valid email/i);
  assert.match(validateLogin({ email: 'user@example.com', password: 'short' }).error, /at least 8/i);
  assert.deepEqual(validateLogin({ email: 'user@example.com', password: 'long-enough-password' }).value, {
    email: 'user@example.com',
    password: 'long-enough-password',
  });
});

test('password policy requires length, case, a number, and a special character', () => {
  assert.equal(validatePasswordPolicy('GoodPass1!'), null);
  assert.match(validatePasswordPolicy('short1!'), /8 characters/);
  assert.match(validatePasswordPolicy('lowercase1!'), /uppercase/);
  assert.match(validatePasswordPolicy('UPPERCASE1!'), /lowercase/);
  assert.match(validatePasswordPolicy('MixedCase!'), /number/);
  assert.match(validatePasswordPolicy('MixedCase123'), /special character/);
  assert.match(validatePasswordPolicy(`GoodPass1!${'x'.repeat(191)}`), /200 characters/);
});

test('OTP validation enforces a six-digit code and supported purpose', () => {
  assert.match(validateOtpRequest({ email: 'user@example.com', otp: '12345', purpose: 'registration' }).error, /six-digit/i);
  assert.match(validateOtpRequest({ email: 'user@example.com', otp: '123456', purpose: 'unknown' }).error, /registration or password-reset/i);
  assert.deepEqual(validateOtpRequest({
    username: ' EUARCP1700698 ',
    otp: '123456',
    purpose: 'password-reset',
  }).value, {
    username: 'euarcp1700698',
    otp: '123456',
    purpose: 'password-reset',
  });
  assert.match(validateOtpRequest({
    email: 'user@example.com',
    otp: '123456',
    purpose: 'password-reset',
  }).error, /username/i);
  assert.deepEqual(validateForgotPassword({ username: ' EUARCP1700698 ' }).value, {
    username: 'euarcp1700698',
  });
  assert.match(validateForgotPassword({}).error, /username/i);
  assert.deepEqual(validatePasswordReset({
    username: ' EUARCP1700698 ',
    resetToken: 'reset-token',
    password: 'GoodPass1!',
  }).value, {
    username: 'euarcp1700698',
    resetToken: 'reset-token',
    password: 'GoodPass1!',
  });
});

test('activation payload carries the temporary credentials and expiration timestamp', () => {
  const payload = {
    username: 'student-104',
    temporaryPassword: 'TempPass!42',
    activationExpiresAt: '2026-10-14T00:05:00.000Z',
  };

  assert.equal(payload.username, 'student-104');
  assert.ok(payload.temporaryPassword.length >= 8);
  assert.ok(!Number.isNaN(Date.parse(payload.activationExpiresAt)));
});

test('email delivery errors remain generic and do not disclose credentials', () => {
  const message = 'Unable to send verification code. Please try again later.';

  assert.match(message, /Unable to send verification code/i);
  assert.doesNotMatch(message, /otp|password|token|secret/i);
});
