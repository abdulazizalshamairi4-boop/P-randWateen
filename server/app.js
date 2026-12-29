import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './config/env.js';
import { getDb, initSchema } from './db/connection.js';
import { getUploadedFile } from './repositories/uploads.repo.js';
import { errorHandler, notFound } from './middleware/errors.js';
import {
  checkOrigin,
  publicReadLimiter,
  requireHttps,
} from './middleware/security.js';
import publicRoutes from './routes/public.routes.js';
import authRoutes from './routes/auth.routes.js';
import accountRoutes from './routes/account.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { clearPublicCache, getCached, setCached } from './services/public-cache.js';

export async function createApp() {
  await initSchema();
  fs.mkdirSync(env.uploadsDir, { recursive: true });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://cdn.rapidfile.cc'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'", 'https://api.rapidfile.cc'],
          mediaSrc: ["'self'", 'https://cdn.rapidfile.cc'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameSrc: ["'none'"],
          manifestSrc: ["'self'"],
          upgradeInsecureRequests: env.isProd ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
      hsts: env.isProd ? { maxAge: 15552000, includeSubDomains: true } : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // Plain health check for the hosting platform (no HTTPS redirect).
  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.use(requireHttps);

  // Uploaded images (processed and re-encoded by sharp; stored permanently in DB, with local disk fallback)
  app.get('/uploads/:name', async (req, res, next) => {
    try {
      const name = String(req.params.name || '');
      if (!/^[a-zA-Z0-9._-]+$/.test(name) || name.startsWith('.')) {
        return next();
      }
      const file = await getUploadedFile(name);
      if (file) {
        res.set('Content-Type', file.mime || 'image/webp');
        res.set('Cache-Control', 'public, max-age=31536000, immutable');
        res.set('Accept-Ranges', 'bytes');

        const range = req.headers.range;
        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range);
          const length = file.data.length;
          if (!match) {
            res.set('Content-Range', `bytes */${length}`);
            return res.status(416).send();
          }

          let start;
          let end;
          if (match[1] === '') {
            const suffixLength = Number(match[2]);
            if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
              res.set('Content-Range', `bytes */${length}`);
              return res.status(416).send();
            }
            start = Math.max(length - suffixLength, 0);
            end = length - 1;
          } else {
            start = Number(match[1]);
            end = match[2] === '' ? length - 1 : Number(match[2]);
          }

          if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= length) {
            res.set('Content-Range', `bytes */${length}`);
            return res.status(416).send();
          }
          end = Math.min(end, length - 1);
          res.set('Content-Range', `bytes ${start}-${end}/${length}`);
          res.set('Content-Length', String(end - start + 1));
          return res.status(206).send(file.data.subarray(start, end + 1));
        }
        return res.send(file.data);
      }
      return next();
    } catch (err) {
      return next(err);
    }
  });
  app.use(
    '/uploads',
    express.static(env.uploadsDir, {
      index: false,
      dotfiles: 'deny',
      maxAge: '30d',
      immutable: true,
      fallthrough: true,
    }),
  );

  // API body parser (small limit) + sessions + cookies
  app.use('/api', express.json({ limit: '64kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(cookieParser());

  app.use('/api', checkOrigin);
  app.use('/api', publicReadLimiter);

  // Fast public reads from memory (remote DB is slow). Any successful write clears it.
  const PUBLIC_CACHE_PATHS = new Set([
    '/products',
    '/meta/facets',
    '/categories',
    '/collections',
    '/testimonials',
    '/settings/public',
  ]);
  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      res.on('finish', () => {
        if (res.statusCode < 400) clearPublicCache();
      });
      return next();
    }
    if (req.headers.authorization) return next();
    const isProductDetail = /^\/products\/[^/]+\/?$/.test(req.path);
    if (!PUBLIC_CACHE_PATHS.has(req.path) && !isProductDetail) return next();
    const key = req.originalUrl;
    const cached = getCached(key);
    if (cached !== undefined) {
      res.set('X-Wateen-Cache', 'hit');
      return res.json(cached);
    }
    const sendJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 200 && body !== undefined) setCached(key, body);
      return sendJson(body);
    };
    return next();
  });

  app.use('/api', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/admin', adminRoutes);

  // ---- Admin pages ----
  // The dashboard shell has no data of its own: every admin API verifies the
  // bearer token. The page is always served and the client checks the session
  // before rendering. This avoids a redirect loop when cookies are blocked
  // (for example inside an embedded preview) but localStorage still works.
  app.get(['/admin', '/admin/'], (req, res) => {
    res.redirect(302, '/admin/dashboard.html');
  });
  app.get('/admin/dashboard.html', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(env.adminDir, 'dashboard.html'));
  });
  // One login page serves customers and admins.
  app.get('/admin/login.html', (req, res) => {
    res.redirect(302, '/login.html?next=%2Fadmin%2Fdashboard.html');
  });
  app.get('/register.html', (req, res) => {
    res.redirect(302, '/login.html?mode=register');
  });
  app.use(
    '/admin',
    express.static(env.adminDir, {
      index: false,
      redirect: false,
      setHeaders(res, filePath) {
        // Admin files change often: keep HTML fresh and make scripts/styles
        // revalidate on every load so phones never run an old dashboard.
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
        else res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  // ---- Store front (built by Vite into dist/) ----
  const hasDist = fs.existsSync(path.join(env.distDir, 'index.html'));
  if (hasDist) {
    app.use(
      express.static(env.distDir, {
        index: 'index.html',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
  } else {
    app.get('/', (req, res) => {
      res
        .status(503)
        .type('text/plain; charset=utf-8')
        .send('واجهة المتجر لم تُبنَ بعد. شغّل npm run build ثم أعد التشغيل.');
    });
  }

  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return notFound(req, res);
    if (req.method === 'GET' && !path.extname(req.path)) {
      return res.redirect(302, '/');
    }
    return res.status(404).type('text/plain; charset=utf-8').send('الصفحة غير موجودة');
  });

  app.use(errorHandler);
  return app;
}
