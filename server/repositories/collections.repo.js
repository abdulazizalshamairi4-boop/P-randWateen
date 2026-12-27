import { getDb } from '../db/connection.js';

export async function listCollections() {
  return getDb()
    .prepare(
      `SELECT cl.id, cl.title, cl.story, cl.cover_image, cl.sort,
              (SELECT COUNT(*) FROM products p WHERE p.collection_id = cl.id AND p.is_active = 1) AS product_count
       FROM collections cl
       ORDER BY cl.sort ASC, cl.id ASC`,
    )
    .all();
}

export async function findCollectionById(id) {
  return getDb()
    .prepare('SELECT id, title, story, cover_image, sort FROM collections WHERE id = ?')
    .get(id);
}

export async function createCollection({ title, story, coverImage, sort }) {
  const info = await getDb()
    .prepare('INSERT INTO collections (title, story, cover_image, sort) VALUES (?, ?, ?, ?)')
    .run(title, story ?? null, coverImage ?? null, sort);
  return findCollectionById(info.lastInsertRowid);
}

export async function updateCollection(id, { title, story, coverImage, sort }) {
  await getDb()
    .prepare('UPDATE collections SET title = ?, story = ?, cover_image = ?, sort = ? WHERE id = ?')
    .run(title, story ?? null, coverImage ?? null, sort, id);
  return findCollectionById(id);
}

export async function deleteCollection(id) {
  const res = await getDb().prepare('DELETE FROM collections WHERE id = ?').run(id);
  return res.changes > 0;
}
