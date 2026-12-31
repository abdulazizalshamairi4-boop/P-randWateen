import { requireAdmin } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errors.js';
import { findAdminById } from '../repositories/admins.repo.js';
import { changePassword, publicAdmin, setAdminRecoveryCode } from '../services/auth.service.js';
import { cookieOpts } from './auth.controller.js';

function getTokenFromReq(req) {
  const h = req.get('authorization');
  if (h && /^Bearer\s+/i.test(h)) return h.replace(/^Bearer\s+/i, '').trim();
  if (req.cookies && req.cookies.wateen_token) return req.cookies.wateen_token;
  if (req.cookies && req.cookies['wateen.sid']) return req.cookies['wateen.sid'];
  return null;
}

export const meHandler = [requireAdmin, asyncHandler(async (req, res) => {
  const admin = await findAdminById(req.adminId);
  if (!admin) throw new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول');
  const token = getTokenFromReq(req);
  if (token) res.cookie('wateen_token', token, cookieOpts());
  res.json({ admin: publicAdmin(admin) });
})];

export const changePasswordHandler = [requireAdmin, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.validatedBody;
  const result = await changePassword(
    req.adminId,
    currentPassword,
    newPassword,
    req.ip,
  );
  // Update the client token cookie to the new version.
  if (result.token) {
    res.cookie('wateen_token', result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });
  }
  res.json(result);
})];

export const setRecoveryCodeHandler = [requireAdmin, asyncHandler(async (req, res) => {
  const { recoveryCode } = req.validatedBody;
  const result = await setAdminRecoveryCode(req.adminId, recoveryCode, req.ip);
  res.json(result);
})];
