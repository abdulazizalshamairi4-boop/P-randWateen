import { AppError } from './errors.js';
import { verifyToken } from '../services/auth.service.js';
import { findAdminById, isTokenRevoked } from '../repositories/admins.repo.js';
import { findUserById } from '../repositories/users.repo.js';

function getToken(req) {
  const h = req.get('authorization');
  if (h && /^Bearer\s+/i.test(h)) return h.replace(/^Bearer\s+/i, '').trim();
  if (req.cookies && req.cookies.wateen_token) return req.cookies.wateen_token;
  if (req.cookies && req.cookies['wateen.sid']) return req.cookies['wateen.sid'];
  return null;
}

export async function requireAdmin(req, res, next) {
  try {
    const token = getToken(req);
    const payload = verifyToken(token);
    if (!payload || payload.t !== 'admin') return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول'));
    const admin = await findAdminById(payload.id);
    if (!admin || (admin.auth_version || 0) !== payload.v) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول'));
    }
    if (await isTokenRevoked(payload.jti)) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول'));
    }
    req.adminId = admin.id;
    req.admin = admin;
    try {
      res.cookie('wateen_token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 365 * 24 * 60 * 60 * 1000,
      });
    } catch {
      /* ignore */
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function requireUser(req, res, next) {
  try {
    const payload = verifyToken(getToken(req));
    if (!payload || payload.t !== 'user') return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول لإكمال هذه الخطوة'));
    const user = await findUserById(payload.id);
    if (!user || (user.auth_version || 0) !== payload.v) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول لإكمال هذه الخطوة'));
    }
    if (await isTokenRevoked(payload.jti)) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول لإكمال هذه الخطوة'));
    }
    req.userId = user.id;
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function attachUser(req, res, next) {
  try {
    const payload = verifyToken(getToken(req));
    if (payload && payload.t === 'user') {
      const user = await findUserById(payload.id);
      if (user && (user.auth_version || 0) === payload.v && !(await isTokenRevoked(payload.jti))) {
        req.userId = user.id;
        req.user = user;
      }
    }
    return next();
  } catch (err) {
    return next(err);
  }
}
