import { getDb } from '../db/connection.js';

export async function listCategories() {
  return getDb()
    .prepare(
      `SELECT c.id, c.name, c.slug, c.sort,
              (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
       FROM categories c
       ORDER BY c.sort ASC, c.id ASC`,
    )
    .all();
}

export async function findCategoryById(id) {
  return getDb().prepare('SELECT id, name, slug, sort FROM categories WHERE id = ?').get(id);
}

export async function findCategoryBySlug(slug) {
  return getDb().prepare('SELECT id, name, slug, sort FROM categories WHERE slug = ?').get(slug);
}

export async function createCategory({ name, slug, sort }) {
  const info = await getDb()
    .prepare('INSERT INTO categories (name, slug, sort) VALUES (?, ?, ?)')
    .run(name, slug, sort);
  return findCategoryById(info.lastInsertRowid);
}

export async function updateCategory(id, { name, slug, sort }) {
  await getDb()
    .prepare('UPDATE categories SET name = ?, slug = ?, sort = ? WHERE id = ?')
    .run(name, slug, sort, id);
  return findCategoryById(id);
}

export async function countProductsInCategory(id) {
  const row = await getDb().prepare('SELECT COUNT(*) AS count FROM products WHERE category_id = ?').get(id);
  return row.count;
}

export async function deleteCategory(id) {
  const res = await getDb().prepare('DELETE FROM categories WHERE id = ?').run(id);
  return res.changes > 0;
}
