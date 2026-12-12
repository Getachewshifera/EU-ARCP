const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');
const { hashOTP, saveAndSendOtp } = require('../services/otpService');
const {
  sendActivationEmail,
  sendTestEmail,
  sendOtpEmail,
  verifySmtpConnection,
} = require('../services/emailService');

test('Brevo mail service verifies SMTP and sends branded text and HTML emails to user records', async (t) => {
  const settingNames = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'BREVO_API_KEY'];
  const originalSettings = Object.fromEntries(settingNames.map((name) => [name, process.env[name]]));
  Object.assign(process.env, {
    SMTP_HOST: 'smtp-relay.brevo.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'brevo-smtp-login',
    SMTP_PASS: 'brevo-smtp-key-for-test-only',
    SMTP_FROM: 'Personal Sender <verified@example.com>',
  });
  delete process.env.BREVO_API_KEY;

  const sentMessages = [];
  let rejectNextRecipient = false;
  const transport = {
    async verify() {
      return true;
    },
    async sendMail(message) {
      sentMessages.push(message);
      if (rejectNextRecipient) {
        return { accepted: [], rejected: [message.to], messageId: `test-${sentMessages.length}` };
      }
      return { accepted: [message.to], messageId: `test-${sentMessages.length}` };
    },
  };
  const createTransport = t.mock.method(nodemailer, 'createTransport', (options) => {
    transport.options = options;
    return transport;
  });

  try {
    assert.equal(await verifySmtpConnection(), true);
    assert.deepEqual(transport.options, {
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      auth: { user: 'brevo-smtp-login', pass: 'brevo-smtp-key-for-test-only' },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    const registrationUser = {
      email: 'student.registered@example.com',
      async save() {},
    };
    await saveAndSendOtp(registrationUser, 'registration');
    const registrationMessage = sentMessages[0];
    const registrationCode = registrationMessage.text.match(/code is: (\d{6})/);
    assert.ok(registrationCode);
    assert.equal(registrationMessage.to, registrationUser.email);
    assert.equal(registrationUser.otpHash, hashOTP(registrationCode[1]));
    assert.match(registrationMessage.subject, /EUARCP/i);
    assert.match(registrationMessage.text, /expires in 5 minutes/i);
    assert.match(registrationMessage.text, /never share/i);
    assert.match(registrationMessage.html, /EUARCP/);
    assert.match(registrationMessage.html, /six-digit verification code/i);
    assert.deepEqual(registrationMessage.from, { name: 'EUARCP', address: 'verified@example.com' });

    const combinedUser = {
      email: 'student.combined@example.com',
      async save() {},
    };
    await saveAndSendOtp(combinedUser, 'registration', {
      role: 'student',
      username: 'student-456',
      temporaryPassword: 'TempPass2!',
    });
    const combinedMessage = sentMessages[1];
    assert.equal(combinedMessage.to, combinedUser.email);
    assert.match(combinedMessage.text, /code is: \d{6}/);
    assert.match(combinedMessage.text, /Username: student-456/);
    assert.match(combinedMessage.text, /Temporary password: TempPass2!/);
    assert.match(combinedMessage.html, /Username: <strong>student-456<\/strong>/);

    const resetUser = { email: 'student.reset@example.net', async save() {} };
    await saveAndSendOtp(resetUser, 'password-reset');
    assert.equal(sentMessages[2].to, resetUser.email);
    assert.match(sentMessages[2].subject, /password reset/i);
    assert.ok(sentMessages[2].html);

    await sendActivationEmail(registrationUser, 'student-123', 'TempPass1!', 'student');
    assert.equal(sentMessages[3].to, registrationUser.email);
    assert.match(sentMessages[3].text, /EUARCP/);
    assert.ok(sentMessages[3].html);

    await sendTestEmail('smtp-test@example.org');
    assert.equal(sentMessages[4].to, 'smtp-test@example.org');
    assert.equal(createTransport.mock.callCount(), 1);
    assert.ok(sentMessages.every((message) => message.from.name === 'EUARCP'));

    await assert.rejects(
      sendOtpEmail({ email: '' }, '123456', 'registration'),
      (error) => error.code === 'EENVELOPE',
    );
    assert.equal(sentMessages.length, 5);

    rejectNextRecipient = true;
    await assert.rejects(
      sendTestEmail('rejected@example.org'),
      (error) => error.code === 'EENVELOPE',
    );
    assert.equal(sentMessages[5].to, 'rejected@example.org');
  } finally {
    for (const [name, value] of Object.entries(originalSettings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('Brevo API sends transactional email over HTTPS when an API key is configured', async (t) => {
  const originalSettings = Object.fromEntries(
    ['BREVO_API_KEY', 'SMTP_FROM'].map((name) => [name, process.env[name]]),
  );
  process.env.BREVO_API_KEY = 'brevo-api-key-for-test-only';
  process.env.SMTP_FROM = 'EUARCP <verified@example.com>';
  const requests = [];
  const loggedErrors = [];
  let responseStatus = 201;
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return {
      ok: responseStatus < 300,
      status: responseStatus,
      body: { async cancel() {} },
      async json() {
        return { messageId: 'test-message-id' };
      },
    };
  });
  t.mock.method(console, 'error', (...args) => loggedErrors.push(args));

  try {
    await sendOtpEmail({ email: 'registered@example.com' }, '123456', 'registration');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(requests[0].options.method, 'POST');
    assert.equal(requests[0].options.headers['api-key'], 'brevo-api-key-for-test-only');
    assert.deepEqual(JSON.parse(requests[0].options.body).to, [{ email: 'registered@example.com' }]);
    assert.match(JSON.parse(requests[0].options.body).textContent, /123456/);
    responseStatus = 503;
    await assert.rejects(
      sendOtpEmail({ email: 'registered@example.com' }, '123456', 'registration'),
      (error) => error.code === 'BREVO_API_ERROR' && error.responseCode === 503,
    );
    assert.doesNotMatch(JSON.stringify(loggedErrors), /brevo-api-key-for-test-only/);
  } finally {
    for (const [name, value] of Object.entries(originalSettings)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
