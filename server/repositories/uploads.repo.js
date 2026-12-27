import { getDb } from '../db/connection.js';

export async function saveUploadedFile(name, mime, buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  await getDb()
    .prepare(
      `INSERT INTO uploaded_files (name, mime, data)
       VALUES (?, ?, ?)
       ON CONFLICT(name) DO UPDATE SET mime = excluded.mime, data = excluded.data`,
    )
    .run(name, mime, bytes);
}

export async function getUploadedFile(name) {
  const row = await getDb()
    .prepare('SELECT name, mime, data FROM uploaded_files WHERE name = ?')
    .get(name);
  if (!row) return null;
  const data = row.data instanceof Uint8Array ? Buffer.from(row.data) : Buffer.from(row.data);
  return { name: row.name, mime: row.mime, data };
}

export async function hasUploadedFile(name) {
  const row = await getDb()
    .prepare('SELECT 1 AS ok FROM uploaded_files WHERE name = ?')
    .get(name);
  return Boolean(row);
}

export async function deleteUploadedFile(name) {
  const res = await getDb().prepare('DELETE FROM uploaded_files WHERE name = ?').run(name);
  return res.changes > 0;
}
