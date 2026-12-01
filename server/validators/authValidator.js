// Purpose: Validates authentication request data.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const { validatePasswordPolicy } = require('../services/passwordService');

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isValidEmail(value) {
  return EMAIL_PATTERN.test(normalizeEmail(value));
}

function validateLogin(payload) {
  const email = normalizeEmail(payload?.email);
  const password = typeof payload?.password === 'string' ? payload.password : '';

  if (!EMAIL_PATTERN.test(email)) {
    return { error: 'Enter a valid email address.' };
  }
  if (password.length < 8 || password.length > 200) {
    return { error: 'Password must be at least 8 and no more than 200 characters.' };
  }
  return { value: { email, password } };
}

function validateOtpRequest(payload) {
  const otp = typeof payload?.otp === 'string' ? payload.otp.trim() : '';
  const purpose = payload?.purpose;

  if (!['registration', 'password-reset'].includes(purpose)) {
    return { error: 'Request purpose must be registration or password-reset.' };
  }
  if (!/^\d{6}$/.test(otp)) {
    return { error: 'A six-digit verification code is required.' };
  }
  if (purpose === 'password-reset') {
    const username = normalizeUsername(payload?.username);
    if (!username || username.length > 60) {
      return { error: 'A valid username is required.' };
    }
    return { value: { username, otp, purpose } };
  }

  const email = normalizeEmail(payload?.email);
  if (!EMAIL_PATTERN.test(email)) {
    return { error: 'Enter a valid email address.' };
  }
  return { value: { email, otp, purpose } };
}

function validateForgotPassword(payload) {
  const username = normalizeUsername(payload?.username);
  if (!username || username.length > 60) {
    return { error: 'Enter a valid username.' };
  }
  return { value: { username } };
}

function validatePasswordReset(payload) {
  const username = normalizeUsername(payload?.username);
  const password = typeof payload?.password === 'string' ? payload.password : '';
  const resetToken = typeof payload?.resetToken === 'string' ? payload.resetToken.trim() : '';

  if (!username || username.length > 60) {
    return { error: 'Enter a valid username.' };
  }
  if (!resetToken) {
    return { error: 'A valid reset token is required.' };
  }
  const passwordError = validatePasswordPolicy(password);
  if (passwordError) return { error: passwordError };

  return { value: { username, password, resetToken } };
}

module.exports = {
  normalizeEmail,
  normalizeUsername,
  isValidEmail,
  validateLogin,
  validateOtpRequest,
  validateForgotPassword,
  validatePasswordReset,
};
