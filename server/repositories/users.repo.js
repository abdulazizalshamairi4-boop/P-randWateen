import { getDb } from '../db/connection.js';

export function findUserByEmail(email) {
  return getDb()
    .prepare('SELECT * FROM users WHERE lower(email) = ?')
    .get(String(email || '').trim().toLowerCase());
}

export function findUserById(id) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function createUser({ name, email, phone, passwordHash }) {
  const info = getDb()
    .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
    .run(name, String(email).trim().toLowerCase(), phone || null, passwordHash);
  return findUserById(info.lastInsertRowid);
}

export function updateUserProfile(id, { name, phone }) {
  getDb().prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone || null, id);
  return findUserById(id);
}

export function bumpUserAuthVersion(id) {
  getDb().prepare('UPDATE users SET auth_version = auth_version + 1 WHERE id = ?').run(id);
  return findUserById(id)?.auth_version ?? 0;
}

export function countUsers() {
  return getDb().prepare('SELECT COUNT(*) AS count FROM users').get().count;
}
