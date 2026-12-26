import { doubleCsrf } from 'csrf-csrf';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

// ---- CSRF (signed double-submit cookie bound to the session id) ----

export const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => env.csrfSecret,
  getSessionIdentifier: (req) => req.session?.id ?? '',
  cookieName: env.csrfCookieName,
  cookieOptions: {
    sameSite: 'strict',
    path: '/',
    secure: env.isProd,
    httpOnly: true,
  },
  getTokenFromRequest: (req) => req.get('x-csrf-token'),
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'],
});

/** Extra protection: reject clearly cross-site state-changing requests (Origin + Sec-Fetch-Site). */
export function checkOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser clients still need the CSRF token

  const normalized = origin.replace(/\/+$/, '');
  let ok = normalized === env.appOrigin;
  try {
    const originHost = new URL(normalized).host;
    const allowedHosts = new Set([req.get('host'), req.get('x-forwarded-host'), new URL(env.appOrigin).host]);
    if (originHost && allowedHosts.has(originHost)) ok = true;
  } catch {
    ok = false;
  }
  // Behind a reverse proxy the Host header may be rewritten; browsers still send Sec-Fetch-Site.
  if (!ok && req.get('sec-fetch-site') === 'same-origin') ok = true;

  if (!ok) {
    return next(new AppError(403, 'BAD_ORIGIN', 'مصدر الطلب غير مسموح'));
  }
  return next();
}

export function requireHttps(req, res, next) {
  if (!env.isProd || req.secure) return next();
  // Allow internal loopback health checks (e.g. http://127.0.0.1:<port>/) without HTTPS redirect.
  const host = (req.hostname || '').toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost' || host === '::1') {
    return next();
  }
  if (['GET', 'HEAD'].includes(req.method)) {
    return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
  }
  return next(new AppError(403, 'HTTPS_REQUIRED', 'يجب استخدام اتصال آمن'));
}

// ---- Rate limiting ----

const limitHandler = (code, message) => (req, res) => {
  res.status(429).json({ error: { code, message } });
};

export const publicReadLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 900,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler('RATE_LIMITED', 'طلبات كثيرة جداً، انتظري قليلاً وحاولي مرة أخرى'),
});

export const quoteLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 150,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler('RATE_LIMITED', 'طلبات كثيرة جداً، انتظري قليلاً وحاولي مرة أخرى'),
});

export const orderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler('RATE_LIMITED', 'محاولات طلب كثيرة جداً، انتظري قليلاً ثم حاولي مرة أخرى'),
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: limitHandler('RATE_LIMITED', 'محاولات دخول كثيرة جداً، انتظري 15 دقيقة'),
});
