// Purpose: Branded outbound email delivery through the configured SMTP provider.
const nodemailer = require('nodemailer');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let transporter;

function configurationError(logMessage, details = {}) {
  console.error(`[email] ${logMessage}`, details);
  const error = new Error('Email delivery is not configured.');
  error.code = 'EMAIL_NOT_CONFIGURED';
  return error;
}

function getSender() {
  const configuredSender = process.env.SMTP_FROM || process.env.EMAIL_FROM || '';
  const addressMatch = configuredSender.match(/<([^<>]+)>/);
  const address = (addressMatch ? addressMatch[1] : configuredSender).trim();
  if (!EMAIL_PATTERN.test(address)) {
    throw configurationError('SMTP_FROM must contain a valid verified sender email address.');
  }
  return { name: 'EUARCP', address };
}

function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;
  const missingSettings = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']
    .filter((name) => !process.env[name]?.trim());
  if (!process.env.SMTP_FROM?.trim() && !process.env.EMAIL_FROM?.trim()) {
    missingSettings.push('SMTP_FROM');
  }
  if (missingSettings.length) {
    throw configurationError('SMTP configuration is incomplete.', { missingSettings });
  }

  const host = SMTP_HOST.trim();
  const username = SMTP_USER.trim();
  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw configurationError('SMTP_PORT must be a valid port number.');
  }
  if (SMTP_SECURE !== undefined && !['true', 'false'].includes(SMTP_SECURE.trim().toLowerCase())) {
    throw configurationError('SMTP_SECURE must be true or false.');
  }

  getSender();
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: SMTP_SECURE?.trim().toLowerCase() === 'true',
    auth: { user: username, pass: SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

function describeSmtpError(error) {
  if (error?.code === 'EMAIL_NOT_CONFIGURED') {
    return 'SMTP configuration is missing or invalid. Check the backend environment settings.';
  }
  if (error?.code === 'EAUTH' || error?.responseCode === 535) {
    return 'Brevo SMTP authentication failed. Check the SMTP login and SMTP key.';
  }
  if (error?.code === 'EENVELOPE' || [550, 553].includes(error?.responseCode)) {
    return 'Brevo rejected the sender or recipient. Confirm the sender is verified and the recipient address is valid.';
  }
  if (['ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'ESOCKET'].includes(error?.code)) {
    return 'Could not connect to the SMTP server. Check the host, port, and network connection.';
  }
  return 'SMTP verification or email delivery failed. Check the server logs for the safe error code.';
}

function logSmtpFailure(error, operation) {
  console.error(`[email] ${operation} failed.`, {
    code: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
    responseCode: Number.isInteger(error?.responseCode) ? error.responseCode : undefined,
    command: typeof error?.command === 'string' ? error.command : undefined,
  });
}

async function sendBrevoApiMessage(message, purpose, apiKey) {
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: message.from,
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
        htmlContent: message.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      await response.body?.cancel();
      const error = new Error('Brevo rejected the transactional email request.');
      error.code = 'BREVO_API_ERROR';
      error.responseCode = response.status;
      throw error;
    }

    await response.json();
    return { accepted: [message.to] };
  } catch (error) {
    logSmtpFailure(error, `${purpose} via Brevo API`);
    throw error;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function createOtpContent(otp, purpose, activationDetails) {
  const isPasswordReset = purpose === 'password-reset';
  const subject = isPasswordReset ? 'EUARCP Password Reset Code' : 'Verify your EUARCP account';
  const heading = isPasswordReset ? 'Reset your password' : 'Verify your email address';
  const introduction = isPasswordReset
    ? 'Use this code to continue resetting your EUARCP password.'
    : 'Use this code to verify the email address registered to your EUARCP account.';
  const activationText = activationDetails ? [
    '',
    'Your account activation details',
    `Account type: ${activationDetails.role}`,
    `Username: ${activationDetails.username}`,
    `Temporary password: ${activationDetails.temporaryPassword}`,
    'Use these credentials on the EUARCP activation page to choose a new password.',
    'The activation window expires in 5 minutes.',
  ] : [];
  const activationHtml = activationDetails
    ? `<h2 style="margin:28px 0 12px;font-size:20px">Your account activation details</h2>
            <p style="line-height:1.6">Account type: ${escapeHtml(activationDetails.role)}</p>
            <p style="line-height:1.6">Username: <strong>${escapeHtml(activationDetails.username)}</strong></p>
            <p style="line-height:1.6">Temporary password: <strong>${escapeHtml(activationDetails.temporaryPassword)}</strong></p>
            <p style="line-height:1.6">Use these credentials on the EUARCP activation page to choose a new password. The activation window expires in 5 minutes.</p>`
    : '';
  const text = [
    'EUARCP',
    '',
    heading,
    introduction,
    '',
    `Your six-digit verification code is: ${otp}`,
    '',
    'This code expires in 5 minutes and can only be used once.',
    'Never share this code with anyone. EUARCP staff will never ask you for it.',
    'If you did not request this code, you can ignore this email.',
    ...activationText,
  ].join('\n');
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f7fb;font-family:Arial,sans-serif;color:#263247">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:12px;padding:32px">
          <tr><td>
            <p style="margin:0 0 24px;color:#2563eb;font-size:20px;font-weight:700">EUARCP</p>
            <h1 style="margin:0 0 12px;font-size:24px">${escapeHtml(heading)}</h1>
            <p style="margin:0 0 24px;color:#536176;line-height:1.6">${escapeHtml(introduction)}</p>
            <p style="margin:0 0 8px">Your six-digit verification code:</p>
            <p style="margin:0 0 24px;padding:18px;background:#f4f7fb;border-radius:8px;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px">${escapeHtml(otp)}</p>
            <p style="margin:0 0 8px;line-height:1.5">This code expires in <strong>5 minutes</strong> and can only be used once.</p>
            <p style="margin:0 0 8px;line-height:1.5">Never share this code with anyone. EUARCP staff will never ask you for it.</p>
            <p style="margin:0;color:#64748b;line-height:1.5">If you did not request this code, you can ignore this email.</p>
            ${activationHtml}
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  return { subject, text, html };
}

async function sendMessage(message, purpose) {
  const outgoingMessage = { ...message, from: getSender() };
  const brevoApiKey = process.env.BREVO_API_KEY?.trim();
  if (brevoApiKey) {
    return sendBrevoApiMessage(outgoingMessage, purpose, brevoApiKey);
  }

  const mailer = getTransporter();
  try {
    const info = await mailer.sendMail(outgoingMessage);
    const accepted = Array.isArray(info.accepted)
      && info.accepted.some((recipient) => String(recipient).toLowerCase() === outgoingMessage.to.toLowerCase());
    if (!accepted) {
      const error = new Error('The SMTP server did not accept the recipient.');
      error.code = 'EENVELOPE';
      throw error;
    }
    return info;
  } catch (error) {
    logSmtpFailure(error, purpose);
    throw error;
  }
}

async function verifySmtpConnection() {
  try {
    await getTransporter().verify();
    console.info('[email] SMTP connection verified.');
    return true;
  } catch (error) {
    logSmtpFailure(error, 'SMTP connection verification');
    throw error;
  }
}

async function sendOtpEmail(user, otp, purpose, activationDetails) {
  if (!user || typeof user.email !== 'string' || !EMAIL_PATTERN.test(user.email.trim())) {
    const error = new Error('The user does not have a valid registered email address.');
    error.code = 'EENVELOPE';
    throw error;
  }
  const { subject, text, html } = createOtpContent(otp, purpose, activationDetails);
  return sendMessage({
    to: user.email,
    subject,
    text,
    html,
  }, purpose);
}

async function sendActivationEmail(user, username, temporaryPassword, role) {
  if (!user || typeof user.email !== 'string' || !EMAIL_PATTERN.test(user.email.trim())) {
    const error = new Error('The user does not have a valid registered email address.');
    error.code = 'EENVELOPE';
    throw error;
  }
  const safeUsername = escapeHtml(username);
  const safePassword = escapeHtml(temporaryPassword);
  const text = [
    'EUARCP',
    '',
    'Your account activation details',
    `Username: ${username}`,
    `Temporary password: ${temporaryPassword}`,
    `Account type: ${role}`,
    '',
    'Use these credentials on the EUARCP activation page to choose a new password.',
    'The activation window expires in 5 minutes.',
    'Do not share your temporary password.',
  ].join('\n');
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f7fb;font-family:Arial,sans-serif;color:#263247">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:12px;padding:32px">
          <tr><td>
            <p style="margin:0 0 24px;color:#2563eb;font-size:20px;font-weight:700">EUARCP</p>
            <h1 style="margin:0 0 16px;font-size:24px">Your account activation details</h1>
            <p style="line-height:1.6">Account type: ${escapeHtml(role)}</p>
            <p style="line-height:1.6">Username: <strong>${safeUsername}</strong></p>
            <p style="line-height:1.6">Temporary password: <strong>${safePassword}</strong></p>
            <p style="line-height:1.6">Use these credentials on the EUARCP activation page to choose a new password. The activation window expires in 5 minutes.</p>
            <p style="line-height:1.6">Do not share your temporary password.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  return sendMessage({
    to: user.email,
    subject: 'EUARCP Account Activation Details',
    text,
    html,
  }, 'account-activation');
}

async function sendTestEmail(email) {
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    const error = new Error('TEST_EMAIL must be a valid email address.');
    error.code = 'INVALID_TEST_EMAIL';
    throw error;
  }
  return sendMessage({
    to: email.trim(),
    subject: 'EUARCP Brevo SMTP test',
    text: 'This is a test email confirming that EUARCP can submit email through its configured SMTP provider.',
    html: '<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif"><h1>EUARCP</h1><p>This test confirms that EUARCP can submit email through its configured SMTP provider.</p></body></html>',
  }, 'SMTP test email');
}

module.exports = {
  sendOtpEmail,
  sendActivationEmail,
  verifySmtpConnection,
  sendTestEmail,
  describeSmtpError,
};
