'use strict';

/**
 * Central, validated application configuration.
 *
 * Every value comes from the environment (.env in development). Nothing secret is
 * hard-coded here; see .env.example for the full list and the Lumen keys they map from.
 */
const path = require('path');
const dotenv = require('dotenv');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

if (process.env.NODE_ENV !== 'test' || process.env.LOAD_DOTENV_IN_TEST === 'true') {
  dotenv.config({ path: process.env.DOTENV_PATH || path.join(ROOT_DIR, '.env'), quiet: true });
}

function str(name, fallback = '') {
  const v = process.env[name];
  return v === undefined || v === null ? fallback : String(v);
}

function int(name, fallback) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) ? v : fallback;
}

function bool(name, fallback = false) {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function list(name, fallback = []) {
  const v = process.env[name];
  if (!v) return fallback;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

function resolvePath(p) {
  if (!p) return p;
  return path.isAbsolute(p) ? p : path.resolve(ROOT_DIR, p);
}

const nodeEnv = str('NODE_ENV', 'development');

const config = {
  rootDir: ROOT_DIR,
  env: nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: int('PORT', 3000),
  host: str('HOST', '0.0.0.0'),
  /** Path prefix the API is mounted under (e.g. "/backend-api/public" on shared hosting). */
  basePath: str('BASE_PATH', '').replace(/\/+$/, ''),
  trustProxy: str('TRUST_PROXY', 'loopback'),

  appUrl: str('APP_URL', 'http://localhost:3000'),
  frontendUrl: str('FRONTEND_URL', 'http://localhost:4200'),
  /** Timezone PHP used for date() (Lumen APP_TIMEZONE). */
  appTimezone: str('APP_TIMEZONE', 'UTC'),

  db: {
    host: str('DB_HOST', '127.0.0.1'),
    port: int('DB_PORT', 3306),
    database: str('DB_DATABASE', ''),
    user: str('DB_USERNAME', ''),
    password: str('DB_PASSWORD', ''),
    connectionLimit: int('DB_POOL_LIMIT', 10),
    /** Same session settings Lumen applied (config/database.php: strict=true, timezone=+00:00). */
    timezone: str('DB_TIMEZONE', '+00:00'),
    strict: bool('DB_STRICT_MODE', true),
    charset: str('DB_CHARSET', 'utf8mb4'),
    collation: str('DB_COLLATION', 'utf8mb4_unicode_ci'),
  },

  jwt: {
    secret: str('JWT_SECRET', ''),
    /** Lumen issued 12 hour tokens (Carbon::now()->addHours(12)). */
    expiresInHours: int('JWT_EXPIRES_IN_HOURS', 12),
    resetExpiresInHours: int('JWT_RESET_EXPIRES_IN_HOURS', 1),
    /**
     * Lumen put the plain-text password inside every login token. Keep false (recommended):
     * nothing in either Angular app reads that claim.
     */
    includePasswordClaim: bool('JWT_INCLUDE_PASSWORD_CLAIM', false),
    cookieSecure: bool('AUTH_COOKIE_SECURE', true),
  },

  /** Passphrase shared with the Angular apps for the CryptoJS AES envelope ({ct, iv, s}). */
  cryptoPassphrase: str('CRYPTO_PASSPHRASE', ''),

  /** Legacy admin "first/second password" gate (config/constant.php FIRSTPASS / SENDPASS). */
  adminGate: {
    first: str('ADMIN_GATE_FIRST_PASS', ''),
    second: str('ADMIN_GATE_SECOND_PASS', ''),
  },

  uploads: {
    /** Same directory Lumen wrote to (FILE_UPLOAD_PATH="../../storage" relative to backed-api/public). */
    path: resolvePath(str('UPLOAD_PATH', 'uploads')),
    maxFileSizeBytes: int('UPLOAD_MAX_FILE_SIZE_MB', 5) * 1024 * 1024,
    maxBodySize: str('MAX_BODY_SIZE', '25mb'),
    /** Serve the upload folder at /storage (public folders only, see SECURITY_REPORT.md). */
    serveStatic: bool('SERVE_UPLOADS', true),
    /** Allow private document folders (idproof, paymentslip, horoscope) to be served only with a valid JWT. */
    privateFolders: list('PRIVATE_UPLOAD_FOLDERS', ['idproof', 'paymentslip', 'horoscope']),
  },

  cors: {
    /** Lumen CorsMiddleware allow-list; other origins received "*" (no credentials). */
    origins: list('CORS_ORIGINS', [
      'http://localhost:4200',
      'http://localhost:52418',
      'http://localhost:54225',
      'http://localhost:64590',
      'http://localhost:60845',
      'http://localhost:52308',
      'http://localhost:65278'
    ]),
  },

  rateLimit: {
    loginWindowMs: int('LOGIN_RATE_WINDOW_MINUTES', 15) * 60 * 1000,
    loginMax: int('LOGIN_RATE_MAX', 20),
    apiWindowMs: int('API_RATE_WINDOW_MINUTES', 1) * 60 * 1000,
    apiMax: int('API_RATE_MAX', 600),
  },

  mail: {
    /** smtp | log  — "log" never sends (default outside production). */
    mailer: str('MAIL_MAILER', nodeEnv === 'production' ? 'smtp' : 'log'),
    host: str('MAIL_HOST', ''),
    port: int('MAIL_PORT', 587),
    username: str('MAIL_USERNAME', ''),
    password: str('MAIL_PASSWORD', ''),
    encryption: str('MAIL_ENCRYPTION', 'tls'),
    fromAddress: str('MAIL_FROM_ADDRESS', 'info@choicemarriage.com'),
    fromName: str('MAIL_FROM_NAME', 'choicemarriage'),
    /** Public site used inside e-mails (Lumen hard-coded https://choicemarriage.com/). */
    publicSiteUrl: str('MAIL_ASSET_BASE_URL', 'https://choicemarriage.com/'),
    teamName: str('MAIL_TEAM_NAME', 'choicemarriage'),
  },

  jobs: {
    enabled: bool('ENABLE_SCHEDULED_JOBS', false),
    expiryCron: str('JOB_EXPIRY_MAIL_CRON', '0 9 * * *'),
    matchesCron: str('JOB_SEND_MATCHES_CRON', '0 10 * * 1'),
  },

  backup: {
    enabled: bool('ENABLE_DB_BACKUP_ENDPOINT', false),
    dir: resolvePath(str('DB_BACKUP_DIR', 'backups')),
    mysqldumpPath: str('MYSQLDUMP_PATH', 'mysqldump'),
  },

  security: {
    /** Tables the generic CRUD / query endpoints must never expose or modify for non-admin tokens. */
    adminOnlyTables: list('ADMIN_ONLY_TABLES', ['admin', 'password_resets', 'apierror']),
    /** Columns stripped from generic read results for non-admin tokens. */
    sensitiveColumns: list('SENSITIVE_COLUMNS', ['auth_password', 'password_created_by_admin', 'Password', 'user_otp']),
  },

  log: {
    level: str('LOG_LEVEL', nodeEnv === 'production' ? 'info' : 'debug'),
    dir: resolvePath(str('LOG_DIR', 'logs')),
    toFile: bool('LOG_TO_FILE', nodeEnv !== 'test'),
  },

  /** Mirror Lumen APP_DEBUG: include exception details in 500 responses. Never enable in production. */
  debug: bool('APP_DEBUG', false),
};

function assertConfig() {
  const missing = [];
  if (!config.jwt.secret) missing.push('JWT_SECRET');
  if (!config.db.database) missing.push('DB_DATABASE');
  if (!config.cryptoPassphrase) missing.push('CRYPTO_PASSPHRASE');
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = config;
module.exports.assertConfig = assertConfig;
