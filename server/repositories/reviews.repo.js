import { getDb } from '../db/connection.js';

export async function listReviewsForProduct(productId) {
  const rows = await getDb()
    .prepare(
      `SELECT r.id, r.product_id, r.user_id, r.rating, r.body, r.created_at, u.name AS user_name
       FROM product_reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.product_id = ?
       ORDER BY r.created_at DESC, r.id DESC`,
    )
    .all(productId);
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    rating: r.rating,
    body: r.body || '',
    createdAt: r.created_at,
  }));
}

export async function getReviewSummary(productId) {
  const row = await getDb()
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(AVG(rating), 0) AS avg
       FROM product_reviews WHERE product_id = ?`,
    )
    .get(productId);
  return { count: row.count, avg: row.count ? Math.round(row.avg * 10) / 10 : 0 };
}

export async function findReviewByProductAndUser(productId, userId) {
  return getDb()
    .prepare('SELECT * FROM product_reviews WHERE product_id = ? AND user_id = ?')
    .get(productId, userId);
}

export async function createReview({ productId, userId, rating, body }) {
  const info = await getDb()
    .prepare('INSERT INTO product_reviews (product_id, user_id, rating, body) VALUES (?, ?, ?, ?)')
    .run(productId, userId, rating, body || null);
  return getDb().prepare('SELECT * FROM product_reviews WHERE id = ?').get(info.lastInsertRowid);
}

/** Every product review for the admin dashboard, newest first. */
export async function listAllReviewsAdmin() {
  const rows = await getDb()
    .prepare(
      `SELECT r.id, r.product_id, r.user_id, r.rating, r.body, r.created_at,
              u.name AS user_name, p.name AS product_name, p.slug AS product_slug
       FROM product_reviews r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN products p ON p.id = r.product_id
       ORDER BY r.created_at DESC, r.id DESC`,
    )
    .all();
  return rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.product_name || '',
    productSlug: r.product_slug || '',
    userId: r.user_id,
    userName: r.user_name || '',
    rating: r.rating,
    body: r.body || '',
    createdAt: r.created_at,
  }));
}

export async function deleteReviewById(id) {
  const info = await getDb().prepare('DELETE FROM product_reviews WHERE id = ?').run(id);
  return info.changes > 0;
}
