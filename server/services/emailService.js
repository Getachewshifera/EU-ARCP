// Purpose: Outbound email delivery.
const nodemailer = require('nodemailer');

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;
  const missingSettings = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']
    .filter((name) => !process.env[name]);
  if (missingSettings.length) {
    console.error('[email] SMTP configuration is incomplete.', { missingSettings });
    const error = new Error('Email delivery is not configured.');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }
  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('[email] SMTP_PORT must be a valid port number.');
    const error = new Error('Email delivery is not configured.');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }
  const password = SMTP_HOST.toLowerCase() === 'smtp.gmail.com'
    ? SMTP_PASS.replace(/\s/g, '')
    : SMTP_PASS;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: SMTP_SECURE === 'true',
    auth: { user: SMTP_USER, pass: password },
  });
  return transporter;
}

async function sendOtpEmail(user, otp, purpose) {
  if (!user || typeof user.email !== 'string') {
    const error = new Error('The user does not have a registered email address.');
    error.code = 'EENVELOPE';
    throw error;
  }
  const mailer = getTransporter();
  const sender = process.env.SMTP_FROM || process.env.EMAIL_FROM || process.env.SMTP_USER;
  const isPasswordReset = purpose === 'password-reset';
  const subject = isPasswordReset
    ? 'EU-ARCP Password Reset'
    : 'Verify your EU-ARCP account';
  const text = isPasswordReset
    ? [
      'EU-ARCP Password Reset',
      '',
      'A password reset was requested for your EU-ARCP account.',
      '',
      'Your verification code is:',
      otp,
      '',
      'This code expires in 5 minutes.',
      'This code was sent to your registered email automatically; you do not need to contact an administrator to receive it.',
      'Do not share this verification code with anyone.',
      '',
      'If you did not request this password reset, you can ignore this email.',
    ].join('\n')
    : `Your verification code is ${otp}. It expires in 5 minutes.`;

  try {
    const info = await mailer.sendMail({
      from: sender,
      to: user.email,
      subject,
      text,
    });
    const recipientAccepted = Array.isArray(info.accepted)
      && info.accepted.some((recipient) => String(recipient).toLowerCase() === user.email.toLowerCase());
    if (!recipientAccepted) {
      const error = new Error('The SMTP server did not accept the recipient.');
      error.code = 'EENVELOPE';
      throw error;
    }
    console.info('[email] Message accepted by SMTP server.', {
      messageId: info.messageId,
      purpose,
    });
  } catch (error) {
    console.error('[email] Message delivery failed.', {
      code: typeof error.code === 'string' ? error.code : 'UNKNOWN',
      responseCode: Number.isInteger(error.responseCode) ? error.responseCode : undefined,
      command: typeof error.command === 'string' ? error.command : undefined,
    });
    throw error;
  }
}

async function sendActivationEmail(email, username, temporaryPassword, role) {
  const mailer = getTransporter();
  const sender = process.env.SMTP_FROM || process.env.EMAIL_FROM || process.env.SMTP_USER;

  await mailer.sendMail({
    from: sender,
    to: email,
    subject: 'Your EU-ARCP activation credentials',
    text: `Welcome to EU-ARCP. Your username is ${username}. Use the temporary password below to sign in and set a new permanent password within 5 minutes.\n\nTemporary password: ${temporaryPassword}\n\nImportant: Do not share this password and change it immediately after login.`,
  });
}

module.exports = { sendOtpEmail, sendActivationEmail };
