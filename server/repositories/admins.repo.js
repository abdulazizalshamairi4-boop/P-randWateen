import { getDb } from '../db/connection.js';

export function findAdminByUsername(username) {
  return getDb().prepare('SELECT * FROM admins WHERE username = ?').get(username);
}

export function findAdminByIdentifier(identifier) {
  const key = String(identifier || '').trim().toLowerCase();
  if (!key) return null;
  return getDb()
    .prepare('SELECT * FROM admins WHERE lower(username) = ? OR lower(email) = ?')
    .get(key, key);
}

export function findAdminById(id) {
  return getDb().prepare('SELECT * FROM admins WHERE id = ?').get(id);
}

export function countAdmins() {
  return getDb().prepare('SELECT COUNT(*) AS count FROM admins').get().count;
}

export function createAdmin({ username, email = null, passwordHash }) {
  const info = getDb()
    .prepare('INSERT INTO admins (username, email, password_hash) VALUES (?, ?, ?)')
    .run(username, email ? String(email).toLowerCase() : null, passwordHash);
  return findAdminById(info.lastInsertRowid);
}

export function updateAdminPassword(id, passwordHash) {
  getDb().prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(passwordHash, id);
}

export function bumpAdminAuthVersion(id) {
  getDb().prepare('UPDATE admins SET auth_version = auth_version + 1 WHERE id = ?').run(id);
  return findAdminById(id)?.auth_version ?? 0;
}

export function revokeToken(jti, expiresAt) {
  getDb().prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)').run(jti, expiresAt);
}

export function isTokenRevoked(jti) {
  if (!jti) return false;
  const row = getDb().prepare('SELECT 1 FROM revoked_tokens WHERE jti = ? AND expires_at > ?').get(jti, Date.now());
  return Boolean(row);
}

export function updateAdminTotp(id, { totpSecret, recoveryHashes }) {
  getDb()
    .prepare('UPDATE admins SET totp_secret = ?, recovery_hashes = ? WHERE id = ?')
    .run(totpSecret, JSON.stringify(recoveryHashes), id);
}

export function updateAdminRecoveryHashes(id, recoveryHashes) {
  getDb()
    .prepare('UPDATE admins SET recovery_hashes = ? WHERE id = ?')
    .run(JSON.stringify(recoveryHashes), id);
}

// --- login attempts (lockout) ---

export function getLoginAttempt(username) {
  return getDb().prepare('SELECT * FROM login_attempts WHERE username = ?').get(username);
}

export function saveLoginAttempt(username, failures, lockedUntil) {
  getDb()
    .prepare(
      `INSERT INTO login_attempts (username, failures, locked_until, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(username) DO UPDATE SET failures = excluded.failures,
         locked_until = excluded.locked_until, updated_at = datetime('now')`,
    )
    .run(username, failures, lockedUntil);
}

export function clearLoginAttempts(username) {
  getDb().prepare('DELETE FROM login_attempts WHERE username = ?').run(username);
}

// --- audit log ---

export function addAuditLog({ action, detail, ip }) {
  getDb()
    .prepare('INSERT INTO audit_log (action, detail, ip) VALUES (?, ?, ?)')
    .run(action, detail ?? null, ip ?? null);
}

// --- sessions ---

/** Ends every other admin session (customer sessions are left untouched). */
export function deleteOtherSessions(currentSid) {
  const db = getDb();
  const rows = db.prepare('SELECT sid, data FROM sessions WHERE sid != ?').all(currentSid);
  const del = db.prepare('DELETE FROM sessions WHERE sid = ?');
  let changes = 0;
  for (const row of rows) {
    try {
      const data = JSON.parse(row.data);
      if (data?.adminId || data?.pendingAdminId) changes += del.run(row.sid).changes;
    } catch {
      /* ignore corrupt session rows */
    }
  }
  return changes;
}
