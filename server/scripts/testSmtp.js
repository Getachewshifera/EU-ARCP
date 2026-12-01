// Purpose: Verifies the configured SMTP connection and submits one test email.
require('../config/environment');
const {
  describeSmtpError,
  sendTestEmail,
  verifySmtpConnection,
} = require('../services/emailService');

async function main() {
  const testEmail = process.env.TEST_EMAIL;
  if (!testEmail) {
    throw Object.assign(new Error('Set TEST_EMAIL in server/.env before running the SMTP test.'), {
      code: 'TEST_EMAIL_REQUIRED',
    });
  }

  await verifySmtpConnection();
  await sendTestEmail(testEmail);
  console.log('SMTP accepted the test email for relay. This does not confirm inbox delivery.');
}

main().catch((error) => {
  const message = error.code === 'TEST_EMAIL_REQUIRED'
    ? error.message
    : describeSmtpError(error);
  console.error(`SMTP test failed: ${message}`);
  process.exitCode = 1;
});
