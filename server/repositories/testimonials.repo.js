import { getDb } from '../db/connection.js';

const FIELDS = 'id, customer_name, body, is_visible';

export function listVisibleTestimonials() {
  return getDb()
    .prepare(`SELECT ${FIELDS} FROM testimonials WHERE is_visible = 1 ORDER BY id DESC`)
    .all();
}

export function listAllTestimonials() {
  return getDb().prepare(`SELECT ${FIELDS} FROM testimonials ORDER BY id DESC`).all();
}

export function findTestimonialById(id) {
  return getDb().prepare(`SELECT ${FIELDS} FROM testimonials WHERE id = ?`).get(id);
}

export function createTestimonial({ customerName, body, isVisible }) {
  const info = getDb()
    .prepare('INSERT INTO testimonials (customer_name, body, is_visible) VALUES (?, ?, ?)')
    .run(customerName, body, isVisible ? 1 : 0);
  return findTestimonialById(info.lastInsertRowid);
}

export function updateTestimonial(id, { customerName, body, isVisible }) {
  getDb()
    .prepare('UPDATE testimonials SET customer_name = ?, body = ?, is_visible = ? WHERE id = ?')
    .run(customerName, body, isVisible ? 1 : 0, id);
  return findTestimonialById(id);
}

export function deleteTestimonial(id) {
  return getDb().prepare('DELETE FROM testimonials WHERE id = ?').run(id).changes > 0;
}
