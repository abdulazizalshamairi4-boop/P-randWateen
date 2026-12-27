import { getDb } from '../db/connection.js';

export async function findUserByEmail(email) {
  return getDb()
    .prepare('SELECT * FROM users WHERE lower(email) = ?')
    .get(String(email || '').trim().toLowerCase());
}

export async function findUserById(id) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export async function createUser({ name, email, phone, passwordHash }) {
  const info = await getDb()
    .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
    .run(name, String(email).trim().toLowerCase(), phone || null, passwordHash);
  return findUserById(info.lastInsertRowid);
}

export async function updateUserProfile(id, { name, phone }) {
  await getDb().prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone || null, id);
  return findUserById(id);
}

export async function bumpUserAuthVersion(id) {
  await getDb().prepare('UPDATE users SET auth_version = auth_version + 1 WHERE id = ?').run(id);
  const user = await findUserById(id);
  return user?.auth_version ?? 0;
}

export async function countUsers() {
  const row = await getDb().prepare('SELECT COUNT(*) AS count FROM users').get();
  return row.count;
}
