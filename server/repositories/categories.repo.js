import { getDb } from '../db/connection.js';

export function listCategories() {
  return getDb()
    .prepare(
      `SELECT c.id, c.name, c.slug, c.sort,
              (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
       FROM categories c
       ORDER BY c.sort ASC, c.id ASC`,
    )
    .all();
}

export function findCategoryById(id) {
  return getDb().prepare('SELECT id, name, slug, sort FROM categories WHERE id = ?').get(id);
}

export function findCategoryBySlug(slug) {
  return getDb().prepare('SELECT id, name, slug, sort FROM categories WHERE slug = ?').get(slug);
}

export function createCategory({ name, slug, sort }) {
  const info = getDb()
    .prepare('INSERT INTO categories (name, slug, sort) VALUES (?, ?, ?)')
    .run(name, slug, sort);
  return findCategoryById(info.lastInsertRowid);
}

export function updateCategory(id, { name, slug, sort }) {
  getDb()
    .prepare('UPDATE categories SET name = ?, slug = ?, sort = ? WHERE id = ?')
    .run(name, slug, sort, id);
  return findCategoryById(id);
}

export function countProductsInCategory(id) {
  return getDb().prepare('SELECT COUNT(*) AS count FROM products WHERE category_id = ?').get(id).count;
}

export function deleteCategory(id) {
  return getDb().prepare('DELETE FROM categories WHERE id = ?').run(id).changes > 0;
}
