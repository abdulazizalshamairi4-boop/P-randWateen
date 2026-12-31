import { asyncHandler } from '../middleware/errors.js';
import { addAuditLog, findAdminById, isTokenRevoked } from '../repositories/admins.repo.js';
import { findUserById } from '../repositories/users.repo.js';
import {
  attemptUnifiedLogin,
  issueToken,
  publicAdmin,
  publicUser,
  registerUser,
  resetAdminPassword,
  verifyToken,
} from '../services/auth.service.js';

async function sessionUser(req) {
  // Resolve the signed-in account from the bearer token.
  const payload = verifyToken(getTokenFromReq(req));
  if (!payload) return null;
  if (payload.t === 'admin') {
    const admin = await findAdminById(payload.id);
    if (!admin || (admin.auth_version || 0) !== payload.v) return null;
    if (await isTokenRevoked(payload.jti)) return null;
    return publicAdmin(admin);
  }
  if (payload.t === 'user') {
    const user = await findUserById(payload.id);
    if (!user || (user.auth_version || 0) !== payload.v) return null;
    if (await isTokenRevoked(payload.jti)) return null;
    return publicUser(user);
  }
  return null;
}

function getTokenFromReq(req) {
  const h = req.get('authorization');
  if (h && /^Bearer\s+/i.test(h)) return h.replace(/^Bearer\s+/i, '').trim();
  if (req.cookies && req.cookies.wateen_token) return req.cookies.wateen_token;
  if (req.cookies && req.cookies['wateen.sid']) return req.cookies['wateen.sid'];
  return null;
}

export const meHandler = asyncHandler(async (req, res) => {
  res.json({ user: await sessionUser(req) });
});

export const registerHandler = asyncHandler(async (req, res) => {
  const { name, email, phone, password } = req.validatedBody;
  const user = await registerUser({ name, email, phone, password }, req.ip);
  const { findUserByEmail } = await import('../repositories/users.repo.js');
  const full = await findUserByEmail(user.email);
  const version = full?.auth_version || 0;
  const token = issueToken({ type: 'user', id: full.id, version });
  res.cookie('wateen_token', token, cookieOpts());
  res.status(201).json({ user, token, redirect: '/account.html' });
});

export const loginHandler = asyncHandler(async (req, res) => {
  const { identifier, password } = req.validatedBody;
  const result = await attemptUnifiedLogin(identifier, password, req.ip);

  if (result.type === 'admin') {
    const admin = result.admin;
    const version = admin.auth_version || 0;
    const token = issueToken({ type: 'admin', id: admin.id, version });
    await addAuditLog({ action: 'login_success', detail: `admin=${admin.username}`, ip: req.ip });
    res.cookie('wateen_token', token, cookieOpts());
    return res.json({ user: publicAdmin(admin), token, role: 'admin', redirect: '/admin/dashboard.html' });
  }

  const user = result.user;
  // find full user for version
  const full = await findUserById(user.id);
  const version = full?.auth_version || 0;
  const token = issueToken({ type: 'user', id: full.id, version });
  await addAuditLog({ action: 'login_success', detail: `user=${user.id}`, ip: req.ip });
  res.cookie('wateen_token', token, cookieOpts());
  return res.json({ user, token, role: 'customer', redirect: '/account.html' });
});

export const resetPasswordHandler = asyncHandler(async (req, res) => {
  const { identifier, recoveryCode, newPassword } = req.validatedBody;
  const result = await resetAdminPassword(identifier, recoveryCode, newPassword, req.ip);
  res.json(result);
});

export const logoutHandler = asyncHandler(async (req, res) => {
  const payload = verifyToken(getTokenFromReq(req));
  if (payload?.jti) {
    const { revokeToken } = await import('../repositories/admins.repo.js');
    await revokeToken(payload.jti, payload.exp);
  }
  res.clearCookie('wateen_token', { path: '/' });
  res.clearCookie('wateen.sid', { path: '/' });
  res.json({ ok: true });
});

export function cookieOpts() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 365 * 24 * 60 * 60 * 1000,
  };
}
