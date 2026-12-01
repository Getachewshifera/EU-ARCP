// Purpose: Tests username-based password reset delivery and verification.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');
const User = require('../models/User');
const authController = require('../controllers/authController');
const { hashSecret, verifyPassword } = require('../utils/password');

function createUser(username, email) {
  return {
    username,
    email,
    status: 'ACTIVE',
    isActive: true,
    otpAttempts: 0,
    otpLockedUntil: null,
    async save() {},
  };
}

async function invoke(handler, body) {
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
  await handler({ body }, response, (caught) => { error = caught; });
  return { response, error };
}

test('username password reset uses each database email and gates password changes on OTP', async (t) => {
  const originalSettings = Object.fromEntries(
    ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']
      .map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, {
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'sender@example.com',
    SMTP_PASS: 'test-app-password',
    SMTP_FROM: 'sender@example.com',
  });

  const users = new Map([
    ['euarcp1700698', createUser('euarcp1700698', 'student1@gmail.com')],
    ['euarcp1700411', createUser('euarcp1700411', 'student2@yahoo.com')],
    ['euarcp1700503', createUser('euarcp1700503', 'student3@outlook.com')],
    ['missing-email', createUser('missing-email', '')],
  ]);
  const lookups = [];
  const sentMessages = [];
  let smtpError = null;

  t.mock.method(User, 'findOne', (filter) => {
    lookups.push(filter);
    const user = users.get(filter.username) || null;
    const query = Promise.resolve(user);
    query.select = () => Promise.resolve(user);
    return query;
  });
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail(message) {
      if (smtpError) throw smtpError;
      sentMessages.push(message);
      return { accepted: [message.to], messageId: `test-message-${sentMessages.length}` };
    },
  }));

  try {
    for (const username of ['EUARCP1700698', 'EUARCP1700411', 'EUARCP1700503']) {
      const { response, error } = await invoke(authController.forgotPassword, { username });
      assert.equal(error, undefined);
      assert.equal(response.statusCode, 200);
      assert.equal(response.payload.message, 'Verification code sent to your registered email address.');
    }

    assert.deepEqual(sentMessages.map((message) => message.to), [
      'student1@gmail.com',
      'student2@yahoo.com',
      'student3@outlook.com',
    ]);
    assert.deepEqual(lookups.slice(0, 3), [
      { username: 'euarcp1700698' },
      { username: 'euarcp1700411' },
      { username: 'euarcp1700503' },
    ]);
    assert.ok(sentMessages.every((message) => message.to !== process.env.SMTP_USER));

    const unknown = await invoke(authController.forgotPassword, { username: 'not-a-user' });
    assert.equal(unknown.response.statusCode, 200);
    assert.match(unknown.response.payload.message, /if the account exists/i);
    assert.equal(sentMessages.length, 3);

    const missingEmail = await invoke(authController.forgotPassword, { username: 'missing-email' });
    assert.equal(missingEmail.response.statusCode, 503);
    assert.equal(sentMessages.length, 3);

    const repeatUser = users.get('euarcp1700698');
    const previousOtpHash = repeatUser.otpHash;
    await invoke(authController.forgotPassword, { username: repeatUser.username });
    assert.notEqual(repeatUser.otpHash, previousOtpHash);
    assert.equal(sentMessages.length, 4);

    smtpError = Object.assign(new Error('private SMTP details'), {
      code: 'EAUTH',
      responseCode: 535,
      command: 'AUTH PLAIN',
    });
    const deliveryFailure = await invoke(authController.forgotPassword, { username: 'euarcp1700503' });
    assert.equal(deliveryFailure.error.status, 503);
    assert.equal(deliveryFailure.error.message, 'Unable to send verification code. Please try again later.');
    assert.equal(users.get('euarcp1700503').otpHash, undefined);
    assert.equal(sentMessages.length, 4);
    smtpError = null;

    const resetUser = users.get('euarcp1700503');
    resetUser.otpHash = hashSecret('123456');
    resetUser.otpPurpose = 'password-reset';
    resetUser.otpExpiresAt = new Date(Date.now() + 60_000);
    const invalidCode = await invoke(authController.verifyOtp, {
      username: resetUser.username,
      otp: '654321',
      purpose: 'password-reset',
    });
    assert.equal(invalidCode.response.statusCode, 400);
    assert.equal(resetUser.otpAttempts, 1);

    resetUser.otpHash = hashSecret('123456');
    resetUser.otpExpiresAt = new Date(Date.now() - 1);
    const expiredCode = await invoke(authController.verifyOtp, {
      username: resetUser.username,
      otp: '123456',
      purpose: 'password-reset',
    });
    assert.equal(expiredCode.response.statusCode, 400);
    assert.equal(resetUser.otpHash, undefined);

    const reusedCode = await invoke(authController.verifyOtp, {
      username: resetUser.username,
      otp: '123456',
      purpose: 'password-reset',
    });
    assert.equal(reusedCode.response.statusCode, 400);

    resetUser.otpHash = hashSecret('123456');
    resetUser.otpPurpose = 'password-reset';
    resetUser.otpExpiresAt = new Date(Date.now() + 60_000);
    const verified = await invoke(authController.verifyOtp, {
      username: resetUser.username,
      otp: '123456',
      purpose: 'password-reset',
    });
    assert.equal(verified.response.statusCode, 200);
    assert.equal(verified.response.payload.username, resetUser.username);
    assert.equal('otp' in verified.response.payload, false);

    const passwordUpdate = await invoke(authController.resetPassword, {
      username: resetUser.username,
      resetToken: verified.response.payload.resetToken,
      password: 'SecurePass1!',
    });
    assert.equal(passwordUpdate.response.statusCode, 200);
    assert.equal(await verifyPassword('SecurePass1!', resetUser.password), true);
    assert.equal(resetUser.otpHash, undefined);
    assert.equal(resetUser.resetTokenHash, undefined);
    assert.equal(resetUser.resetTokenExpiresAt, undefined);
  } finally {
    for (const [name, value] of Object.entries(originalSettings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
