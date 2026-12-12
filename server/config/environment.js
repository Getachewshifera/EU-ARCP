// Purpose: Centralized server environment variable loading and validation.
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '../.env');

if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

const nodeEnv = process.env.NODE_ENV || 'development';
const configuredPort = process.env.PORT;
const port = configuredPort
  ? Number(configuredPort)
  : nodeEnv === 'production' ? null : 5000;
if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
const publicApiUrl = (process.env.PUBLIC_API_URL
  || (nodeEnv === 'production' ? '' : `http://localhost:${port}`)).trim().replace(/\/+$/, '');
const telebirrNotifyUrl = (process.env.TELEBIRR_NOTIFY_URL
  || `${publicApiUrl}/api/payments/telebirr/notify`).trim();
const defaultClientOrigin = nodeEnv === 'production'
  ? 'https://euarcp.vercel.app'
  : 'http://localhost:5173';
const clientOriginValues = (process.env.CLIENT_ORIGIN || defaultClientOrigin)
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const clientOrigin = clientOriginValues.join(',');
const clientOrigins = [...new Set([
  'http://localhost:5173',
  'https://euarcp.vercel.app',
  ...clientOriginValues,
])];

const config = {
  PORT: port,
  CLIENT_ORIGIN: clientOrigin,
  CLIENT_ORIGINS: clientOrigins,
  MONGODB_URI: (process.env.MONGODB_URI || '').trim(),
  JWT_SECRET: process.env.JWT_SECRET || '',
  SUPABASE_URL: (process.env.SUPABASE_URL || '').trim(),
  SUPABASE_SERVICE_ROLE_KEY: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  SUPABASE_BUCKET: (process.env.SUPABASE_BUCKET || '').trim(),
  PUBLIC_API_URL: publicApiUrl,
  TELEBIRR_APP_KEY: (process.env.TELEBIRR_APP_KEY || '').trim(),
  TELEBIRR_APP_SECRET: (process.env.TELEBIRR_APP_SECRET || '').trim(),
  TELEBIRR_APP_ID: (process.env.TELEBIRR_APP_ID || '').trim(),
  TELEBIRR_MERCHANT_CODE: (process.env.TELEBIRR_MERCHANT_CODE || '').trim(),
  TELEBIRR_PRIVATE_KEY_PEM: process.env.TELEBIRR_PRIVATE_KEY_PEM || '',
  TELEBIRR_PROVIDER_PUBLIC_KEY_PEM: process.env.TELEBIRR_PROVIDER_PUBLIC_KEY_PEM || '',
  TELEBIRR_BASE_URL: (process.env.TELEBIRR_BASE_URL || '').trim(),
  TELEBIRR_CHECKOUT_BASE_URL: (process.env.TELEBIRR_CHECKOUT_BASE_URL || '').trim(),
  TELEBIRR_ENVIRONMENT: (process.env.TELEBIRR_ENVIRONMENT || 'sandbox').trim().toLowerCase(),
  TELEBIRR_NOTIFY_URL: telebirrNotifyUrl,
  NODE_ENV: nodeEnv,
};

module.exports = config;
