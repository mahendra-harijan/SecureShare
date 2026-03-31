const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });



const parseOrigins = (rawOrigins, fallbackOrigin) => {
  const candidates = (rawOrigins || fallbackOrigin || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return [...new Set(candidates)];
};

const nodeEnv = process.env.NODE_ENV || 'development';
const configuredJwtSecret = process.env.JWT_SECRET;

const resolveJwtSecret = () => {
  if (configuredJwtSecret && configuredJwtSecret.length >= 32) {
    return configuredJwtSecret;
  }

  if (nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set to a strong value (minimum 32 characters)');
  }

  const generated = crypto.randomBytes(48).toString('hex');
  console.warn('[security] JWT_SECRET missing/weak in development. Using temporary runtime secret.');
  return generated;
};

const jwtSecret = resolveJwtSecret();

const env = {
  nodeEnv,
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/secureshare',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  sessionTtlMs: Number(process.env.SESSION_TTL_MS || 1000 * 60 * 30),
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 100),
  allowedFileTypes: (process.env.ALLOWED_FILE_TYPES || 'application/pdf,image/png,image/jpeg,text/plain,application/zip')
    .split(',')
    .map((v) => v.trim()),
  appUrl: process.env.APP_URL || 'http://localhost:5000',
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS, process.env.APP_URL || 'http://localhost:5000'),
  uploadTempDir: process.env.UPLOAD_TEMP_DIR || path.resolve(process.cwd(), 'storage', 'uploads', 'temp')
};

module.exports = env;
