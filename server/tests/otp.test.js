// Purpose: Tests one-time password generation and delivery failure handling.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');
const {
  generateOTP,
  hashOTP,
  saveAndSendOtp,
  OTP_LIFETIME_MS,
} = require('../services/otpService');
const { sendOtpEmail } = require('../services/emailService');

test('Brevo SMTP requires a configured verified sender', async (t) => {
  const originalSettings = Object.fromEntries(
    ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'EMAIL_FROM']
      .map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, {
    SMTP_HOST: 'smtp-relay.brevo.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'brevo-smtp-login',
    SMTP_PASS: 'brevo-smtp-key-for-test-only',
  });
  delete process.env.SMTP_FROM;
  delete process.env.EMAIL_FROM;
  const createTransport = t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail() {
      return { accepted: ['registered@example.com'] };
    },
  }));

  try {
    await assert.rejects(
      sendOtpEmail({ email: 'registered@example.com' }, '123456', 'password-reset'),
      (error) => error.code === 'EMAIL_NOT_CONFIGURED',
    );
    assert.equal(createTransport.mock.callCount(), 0);
  } finally {
    for (const [name, value] of Object.entries(originalSettings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('OTP generation uses six digits and stores a hash with a five-minute lifetime', async () => {
  const originalSettings = Object.fromEntries(
    ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'].map((name) => [name, process.env[name]]),
  );
  for (const name of Object.keys(originalSettings)) delete process.env[name];

  const snapshots = [];
  const user = {
    email: 'registered@example.com',
    async save() {
      snapshots.push({
        otpHash: this.otpHash,
        otpExpiresAt: this.otpExpiresAt,
        otpPurpose: this.otpPurpose,
      });
    },
  };

  try {
    const code = generateOTP();
    assert.match(code, /^\d{6}$/);
    assert.notEqual(hashOTP(code), code);

    await assert.rejects(
      saveAndSendOtp(user, 'password-reset'),
      (error) => error.status === 503 && /verification code/i.test(error.message),
    );

    assert.match(snapshots[0].otpHash, /^[a-f\d]{64}$/i);
    assert.equal(snapshots[0].otpPurpose, 'password-reset');
    assert.ok(snapshots[0].otpExpiresAt.getTime() > Date.now());
    assert.ok(snapshots[0].otpExpiresAt.getTime() - Date.now() <= OTP_LIFETIME_MS);
    assert.equal(snapshots[1].otpHash, undefined);
    assert.equal(snapshots[1].otpPurpose, undefined);
  } finally {
    for (const [name, value] of Object.entries(originalSettings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('password reset OTP delivery targets each user record email', async (t) => {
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

  const acceptedMessages = [];
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail(message) {
      acceptedMessages.push(message);
      return { accepted: [message.to], messageId: `test-message-${acceptedMessages.length}` };
    },
  }));

  const users = [
    { email: 'student1@gmail.com' },
    { email: 'student2@yahoo.com' },
    { email: 'student3@outlook.com' },
  ];

  try {
    for (const user of users) {
      user.resetTokenHash = 'previous-token-hash';
      user.resetTokenExpiresAt = new Date(Date.now() + 60_000);
      user.save = async () => {};
      await saveAndSendOtp(user, 'password-reset');
      assert.equal(user.resetTokenHash, undefined);
      assert.equal(user.resetTokenExpiresAt, undefined);
    }

    assert.deepEqual(acceptedMessages.map((message) => message.to), users.map((user) => user.email));
    assert.ok(acceptedMessages.every((message) => message.to !== process.env.SMTP_USER));
  } finally {
    for (const [name, value] of Object.entries(originalSettings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
