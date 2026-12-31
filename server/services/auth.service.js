import crypto from 'node:crypto';
import argon2 from 'argon2';
import { env } from '../config/env.js';
import {
  addAuditLog,
  bumpAdminAuthVersion,
  clearLoginAttempts,
  findAdminByIdentifier,
  findAdminById,
  getLoginAttempt,
  saveLoginAttempt,
  updateAdminPassword,
  updateAdminRecoveryCode,
} from '../repositories/admins.repo.js';
import {
  bumpUserAuthVersion,
  createUser,
  findUserByEmail,
  findUserById,
  updateUserProfile,
} from '../repositories/users.repo.js';
import { AppError } from '../middleware/errors.js';

export const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

export function hashPassword(password) {
  return argon2.hash(password, ARGON_OPTIONS);
}

export function verifyPassword(hash, password) {
  return argon2.verify(hash, password).catch(() => false);
}

// ---- Stateless signed tokens (HMAC-SHA256) ----

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function issueToken({ type, id, version = 0 }) {
  const payload = { t: type, id, v: version, jti: crypto.randomUUID(), exp: Date.now() + 365 * 24 * 60 * 60 * 1000 };
  const p = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac('sha256', env.sessionSecret).update(p).digest());
  return `${p}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [p, sig] = parts;
  let expected;
  try {
    expected = b64url(crypto.createHmac('sha256', env.sessionSecret).update(p).digest());
  } catch {
    return null;
  }
  if (sig.length !== expected.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
  if (payload.t !== 'admin' && payload.t !== 'user') return null;
  if (typeof payload.id !== 'number') return null;
  return payload;
}

// ---- Login ----

function checkLock(key, attempt) {
  const now = Date.now();
  if (attempt && attempt.locked_until > now) {
    const minutes = Math.ceil((attempt.locked_until - now) / 60000);
    throw new AppError(429, 'ACCOUNT_LOCKED', `تم إيقاف الدخول مؤقتاً. حاول مرة أخرى بعد ${minutes} دقيقة`);
  }
}

async function recordFailure(key, attempt, ip, detail) {
  const now = Date.now();
  const failures = (attempt?.failures || 0) + 1;
  const locked = failures >= MAX_FAILURES;
  await saveLoginAttempt(key, locked ? 0 : failures, locked ? now + LOCK_MS : 0);
  await addAuditLog({ action: 'login_failed', detail: `${detail} attempts=${failures}`, ip });
  if (locked) {
    throw new AppError(429, 'ACCOUNT_LOCKED', 'تم إيقاف الدخول مؤقتاً لمدة 15 دقيقة بعد 5 محاولات فاشلة');
  }
}

export function publicAdmin(admin) {
  return { type: 'admin', id: admin.id, username: admin.username, email: admin.email || null, role: 'admin' };
}

export function publicUser(user) {
  return {
    type: 'user',
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: 'customer',
  };
}

export async function attemptLogin(identifier, password, ip) {
  const key = `a:${identifier.trim().toLowerCase()}`;
  const attempt = await getLoginAttempt(key);
  checkLock(key, attempt);

  const admin = await findAdminByIdentifier(identifier);
  const passwordOk = admin ? await verifyPassword(admin.password_hash, password) : false;
  if (!admin || !passwordOk) {
    await recordFailure(key, attempt, ip, `admin=${key}`);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'بيانات الدخول غير صحيحة');
  }

  await clearLoginAttempts(key);
  await addAuditLog({ action: 'login_password_ok', detail: `admin=${key}`, ip });
  return { admin };
}

export async function registerUser({ name, email, phone, password }, ip) {
  const cleanEmail = email.trim().toLowerCase();
  if (await findUserByEmail(cleanEmail)) {
    throw new AppError(409, 'EMAIL_TAKEN', 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول به.');
  }
  const passwordHash = await hashPassword(password);
  const user = await createUser({ name: name.trim(), email: cleanEmail, phone: phone?.trim() || null, passwordHash });
  await addAuditLog({ action: 'user_registered', detail: `user=${user.id}`, ip });
  return publicUser(user);
}

export async function attemptUserLogin(email, password, ip) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const key = `u:${cleanEmail}`;
  const attempt = await getLoginAttempt(key);
  checkLock(key, attempt);

  const user = await findUserByEmail(cleanEmail);
  const passwordOk = user ? await verifyPassword(user.password_hash, password) : false;
  if (!user || !passwordOk) {
    await recordFailure(key, attempt, ip, `user=${key}`);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'البريد الإلكتروني أو كلمة المرور غير صحيحة');
  }

  await clearLoginAttempts(key);
  await addAuditLog({ action: 'user_login_ok', detail: `user=${user.id}`, ip });
  return publicUser(user);
}

/**
 * One login for everyone: admins may sign in with username or email (then 2FA),
 * customers sign in with email and password.
 */
export async function attemptUnifiedLogin(identifier, password, ip) {
  if (await findAdminByIdentifier(identifier)) {
    const result = await attemptLogin(identifier, password, ip);
    return { type: 'admin', ...result };
  }
  const user = await attemptUserLogin(identifier, password, ip);
  return { type: 'user', user };
}

export async function changeUserProfile(userId, { name, phone }) {
  const user = await findUserById(userId);
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'الجلسة غير صالحة');
  const updated = await updateUserProfile(userId, { name: name.trim(), phone: phone?.trim() || null });
  return publicUser(updated);
}


export async function changePassword(adminId, currentPassword, newPassword, ip) {
  const admin = await findAdminById(adminId);
  if (!admin) throw new AppError(401, 'UNAUTHENTICATED', 'الجلسة غير صالحة');
  const ok = await verifyPassword(admin.password_hash, currentPassword);
  if (!ok) throw new AppError(400, 'WRONG_PASSWORD', 'كلمة المرور الحالية غير صحيحة');
  const passwordHash = await hashPassword(newPassword);
  await updateAdminPassword(admin.id, passwordHash);
  const version = await bumpAdminAuthVersion(admin.id);
  const updated = await findAdminById(admin.id);
  const token = issueToken({ type: 'admin', id: updated.id, version });
  await addAuditLog({ action: 'password_changed', detail: `user=${admin.username}`, ip });
  return { ok: true, token };
}

/** Stores a hashed recovery code the admin can use to reset a forgotten password. */
export async function setAdminRecoveryCode(adminId, recoveryCode, ip) {
  const admin = await findAdminById(adminId);
  if (!admin) throw new AppError(401, 'UNAUTHENTICATED', 'الجلسة غير صالحة');
  const recoveryHash = await hashPassword(recoveryCode.trim());
  await updateAdminRecoveryCode(admin.id, recoveryHash);
  await addAuditLog({ action: 'recovery_code_set', detail: `user=${admin.username}`, ip });
  return { ok: true };
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Resets an admin password with a recovery code (saved in the dashboard or set
 * through the ADMIN_RECOVERY_CODE environment variable).
 */
export async function resetAdminPassword(identifier, recoveryCode, newPassword, ip) {
  const cleanId = String(identifier || '').trim();
  const key = `r:${cleanId.toLowerCase()}`;
  const attempt = await getLoginAttempt(key);
  checkLock(key, attempt);

  const admin = await findAdminByIdentifier(cleanId);
  if (!admin) {
    await recordFailure(key, attempt, ip, `reset=${key}`);
    throw new AppError(401, 'INVALID_RECOVERY', 'اسم المستخدم أو رمز الاستعادة غير صحيح');
  }

  const storedHash = admin.recovery_code_hash || '';
  const envCode = env.adminRecoveryCode;
  if (!storedHash && !envCode) {
    throw new AppError(
      400,
      'RECOVERY_NOT_SET',
      'لم يُضبط رمز استعادة لهذا الحساب بعد.',
    );
  }

  const code = String(recoveryCode || '').trim();
  const okStored = storedHash ? await verifyPassword(storedHash, code) : false;
  const okEnv = envCode ? safeEqual(envCode, code) : false;
  if (!okStored && !okEnv) {
    await recordFailure(key, attempt, ip, `reset=${key}`);
    throw new AppError(401, 'INVALID_RECOVERY', 'اسم المستخدم أو رمز الاستعادة غير صحيح');
  }

  await clearLoginAttempts(key);
  const passwordHash = await hashPassword(newPassword);
  await updateAdminPassword(admin.id, passwordHash);
  await bumpAdminAuthVersion(admin.id);
  await addAuditLog({ action: 'password_reset', detail: `user=${admin.username}`, ip });
  return { ok: true };
}

