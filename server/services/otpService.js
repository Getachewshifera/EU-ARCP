// Purpose: One-time code creation and verification.
const crypto = require('crypto');
const { hashSecret } = require('../utils/password');
const { sendOtpEmail } = require('./emailService');

const OTP_LIFETIME_MS = 5 * 60 * 1000;

function generateOTP(length = 6) {
  const value = Number.isInteger(length) && length > 0 ? length : 6;
  return Array.from({ length: value }, () => crypto.randomInt(0, 10)).join('');
}

function hashOTP(value) {
  return hashSecret(String(value));
}

async function saveAndSendOtp(user, purpose) {
  const otp = generateOTP();
  user.otpHash = hashOTP(otp);
  user.otpPurpose = purpose;
  user.otpExpiresAt = new Date(Date.now() + OTP_LIFETIME_MS);
  user.otpAttempts = 0;
  user.otpLockedUntil = null;
  if (purpose === 'password-reset') {
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
  }
  await user.save();
  try {
    await sendOtpEmail(user, otp, purpose);
  } catch {
    user.otpHash = undefined;
    user.otpPurpose = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    user.otpLockedUntil = null;
    await user.save();
    const deliveryError = new Error('Unable to send verification code. Please try again later.');
    deliveryError.status = 503;
    throw deliveryError;
  }
}

module.exports = { generateOTP, hashOTP, saveAndSendOtp, OTP_LIFETIME_MS };
