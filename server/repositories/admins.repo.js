import { getDb } from '../db/connection.js';

export async function findAdminByUsername(username) {
  return getDb().prepare('SELECT * FROM admins WHERE username = ?').get(username);
}

export async function findAdminByIdentifier(identifier) {
  const key = String(identifier || '').trim().toLowerCase();
  if (!key) return null;
  return getDb()
    .prepare('SELECT * FROM admins WHERE lower(username) = ? OR lower(email) = ?')
    .get(key, key);
}

export async function findAdminById(id) {
  return getDb().prepare('SELECT * FROM admins WHERE id = ?').get(id);
}

export async function countAdmins() {
  const row = await getDb().prepare('SELECT COUNT(*) AS count FROM admins').get();
  return row.count;
}

export async function createAdmin({ username, email = null, passwordHash }) {
  const info = await getDb()
    .prepare('INSERT INTO admins (username, email, password_hash) VALUES (?, ?, ?)')
    .run(username, email ? String(email).toLowerCase() : null, passwordHash);
  return findAdminById(info.lastInsertRowid);
}

export async function updateAdminPassword(id, passwordHash) {
  await getDb().prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(passwordHash, id);
}

export async function updateAdminRecoveryCode(id, recoveryHash) {
  await getDb().prepare('UPDATE admins SET recovery_code_hash = ? WHERE id = ?').run(recoveryHash, id);
}

export async function bumpAdminAuthVersion(id) {
  await getDb().prepare('UPDATE admins SET auth_version = auth_version + 1 WHERE id = ?').run(id);
  const admin = await findAdminById(id);
  return admin?.auth_version ?? 0;
}

export async function revokeToken(jti, expiresAt) {
  await getDb().prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)').run(jti, expiresAt);
}

export async function isTokenRevoked(jti) {
  if (!jti) return false;
  const row = await getDb()
    .prepare('SELECT 1 FROM revoked_tokens WHERE jti = ? AND expires_at > ?')
    .get(jti, Date.now());
  return Boolean(row);
}

export async function updateAdminTotp(id, { totpSecret, recoveryHashes }) {
  await getDb()
    .prepare('UPDATE admins SET totp_secret = ?, recovery_hashes = ? WHERE id = ?')
    .run(totpSecret, JSON.stringify(recoveryHashes), id);
}

export async function updateAdminRecoveryHashes(id, recoveryHashes) {
  await getDb()
    .prepare('UPDATE admins SET recovery_hashes = ? WHERE id = ?')
    .run(JSON.stringify(recoveryHashes), id);
}

// --- login attempts (lockout) ---

export async function getLoginAttempt(username) {
  return getDb().prepare('SELECT * FROM login_attempts WHERE username = ?').get(username);
}

export async function saveLoginAttempt(username, failures, lockedUntil) {
  await getDb()
    .prepare(
      `INSERT INTO login_attempts (username, failures, locked_until, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(username) DO UPDATE SET failures = excluded.failures,
         locked_until = excluded.locked_until, updated_at = datetime('now')`,
    )
    .run(username, failures, lockedUntil);
}

export async function clearLoginAttempts(username) {
  await getDb().prepare('DELETE FROM login_attempts WHERE username = ?').run(username);
}

// --- audit log ---

export async function addAuditLog({ action, detail, ip }) {
  await getDb()
    .prepare('INSERT INTO audit_log (action, detail, ip) VALUES (?, ?, ?)')
    .run(action, detail ?? null, ip ?? null);
}

// --- sessions ---

/** Ends every other admin session (customer sessions are left untouched). */
export async function deleteOtherSessions(currentSid) {
  const db = getDb();
  const rows = await db.prepare('SELECT sid, data FROM sessions WHERE sid != ?').all(currentSid);
  const del = db.prepare('DELETE FROM sessions WHERE sid = ?');
  let changes = 0;
  for (const row of rows) {
    try {
      const data = JSON.parse(row.data);
      if (data?.adminId || data?.pendingAdminId) {
        const res = await del.run(row.sid);
        changes += res.changes;
      }
    } catch {
      /* ignore corrupt session rows */
    }
  }
  return changes;
}
