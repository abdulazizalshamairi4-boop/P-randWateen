import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const rootDir = process.cwd();
const envFile = path.join(rootDir, '.env');
if (fs.existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    console.warn('[env] Could not load .env:', err.message);
  }
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

function required(name, devFactory) {
  const value = process.env[name];
  if (value && value.trim()) return value.trim();
  if (isProd) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  console.warn(`[env] ${name} is not set; using a development fallback.`);
  return devFactory();
}

const port = Number.parseInt(process.env.PORT || '3000', 10);
const appOrigin = (process.env.APP_ORIGIN || `http://localhost:${port}`).replace(/\/+$/, '');
export const env = {
  rootDir,
  nodeEnv,
  isProd,
  port: Number.isFinite(port) ? port : 3000,
  appOrigin,
  sessionSecret: required('SESSION_SECRET', () => crypto.randomBytes(48).toString('hex')),
  csrfSecret: required('CSRF_SECRET', () => crypto.randomBytes(48).toString('hex')),
  adminUsername: required('ADMIN_USERNAME', () => 'admin'),
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@wateen.store').trim().toLowerCase(),
  adminPassword: required('ADMIN_PASSWORD', () => 'Wateen-Admin-2026!Secure'),
  adminRecoveryCode: (process.env.ADMIN_RECOVERY_CODE || '').trim(),
  dbPath: path.resolve(rootDir, process.env.DB_PATH || './server/db/wateen.db'),
  libsqlUrl: (process.env.LIBSQL_URL || '').trim(),
  libsqlAuthToken: (process.env.LIBSQL_AUTH_TOKEN || '').trim(),
  rapidfileKey: (process.env.RAPIDFILE_SECRET_KEY || '').trim(),
  rapidfileApiUrl: (process.env.RAPIDFILE_API_URL || 'https://api.rapidfile.cc/v1').replace(/\/+$/, ''),
  distDir: path.join(rootDir, 'dist'),
  adminDir: path.join(rootDir, 'admin'),
  uploadsDir: path.resolve(rootDir, process.env.UPLOADS_DIR || './uploads'),
  sessionCookieName: isProd ? '__Host-wateen.sid' : 'wateen.sid',
  csrfCookieName: isProd ? '__Host-wateen.csrf' : 'wateen.csrf',
  // Sessions stay signed in for a full year (no idle timeout) — shoppers and admin need time.
  adminSessionMs: 365 * 24 * 60 * 60 * 1000,
  customerSessionMs: 365 * 24 * 60 * 60 * 1000,
};
