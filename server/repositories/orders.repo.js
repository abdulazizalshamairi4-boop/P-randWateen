import { getDb } from '../db/connection.js';

export const ORDER_STATUSES = ['new', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'];

function placeholders(n) {
  return Array.from({ length: n }, () => '?').join(', ');
}

export async function nextOrderNo(now = new Date()) {
  const db = getDb();
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `WTN-${day}-`;
  const row = await db
    .prepare('SELECT order_no FROM orders WHERE order_no LIKE ? ORDER BY order_no DESC LIMIT 1')
    .get(`${prefix}%`);
  let seq = 1;
  if (row) {
    const n = Number.parseInt(row.order_no.slice(prefix.length), 10);
    if (Number.isFinite(n)) seq = n + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export async function createOrder({ orderNo, userId = null, customer, subtotal, deliveryFee, total, currency, items }) {
  const db = getDb();
  const tx = db.transaction(async () => {
    const info = await db
      .prepare(
        `INSERT INTO orders
          (order_no, user_id, customer_name, phone, city, address, notes, subtotal, delivery_fee, total, currency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        orderNo,
        userId,
        customer.name,
        customer.phone,
        customer.city,
        customer.address,
        customer.notes || null,
        subtotal,
        deliveryFee,
        total,
        currency,
      );
    const orderId = Number(info.lastInsertRowid);
    const itemStmt = db.prepare(
      `INSERT INTO order_items (order_id, variant_id, product_name, size, color, unit_price, qty)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of items) {
      await itemStmt.run(orderId, item.variantId, item.productName, item.size, item.color, item.unitPrice, item.qty);
    }
    return orderId;
  });
  return tx();
}

async function attachItems(orders) {
  if (!orders.length) return [];
  const db = getDb();
  const ids = orders.map((o) => o.id);
  const items = await db
    .prepare(
      `SELECT id, order_id, variant_id, product_name, size, color, unit_price, qty
       FROM order_items WHERE order_id IN (${placeholders(ids.length)}) ORDER BY id ASC`,
    )
    .all(...ids);
  const byOrder = new Map();
  for (const it of items) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push(it);
  }
  return orders.map((o) => ({ ...o, items: byOrder.get(o.id) || [] }));
}

export async function listOrders({ status, q, from, to, page = 1, pageSize = 20 } = {}) {
  const db = getDb();
  const where = [];
  const params = [];
  if (status) {
    if (!ORDER_STATUSES.includes(status)) return { items: [], total: 0, page: 1, pageSize, totalPages: 1 };
    where.push('o.status = ?');
    params.push(status);
  }
  if (q) {
    const like = `%${String(q).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    where.push(
      `(o.order_no LIKE ? ESCAPE '\\' OR o.customer_name LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\' OR o.city LIKE ? ESCAPE '\\')`,
    );
    params.push(like, like, like, like);
  }
  if (from) {
    where.push('date(o.created_at) >= date(?)');
    params.push(from);
  }
  if (to) {
    where.push('date(o.created_at) <= date(?)');
    params.push(to);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeSize = Math.min(Math.max(1, Number.parseInt(pageSize, 10) || 20), 100);
  const totalRow = await db.prepare(`SELECT COUNT(*) AS total FROM orders o ${whereSql}`).get(...params);
  const total = totalRow.total;
  const rows = await db
    .prepare(`SELECT o.* FROM orders o ${whereSql} ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?`)
    .all(...params, safeSize, (safePage - 1) * safeSize);
  return {
    items: await attachItems(rows),
    total,
    page: safePage,
    pageSize: safeSize,
    totalPages: Math.max(1, Math.ceil(total / safeSize)),
  };
}

export async function listOrdersByUser(userId) {
  const db = getDb();
  const rows = await db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .all(userId);
  return attachItems(rows);
}

export async function findOrderForUser(id, userId) {
  const db = getDb();
  const row = await db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) return null;
  const list = await attachItems([row]);
  return list[0];
}

export async function findOrderById(id) {
  const db = getDb();
  const row = await db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) return null;
  const list = await attachItems([row]);
  return list[0];
}

export async function updateOrderStatus(id, status) {
  const res = await getDb().prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  return res.changes > 0;
}

export async function setStockDeducted(id, flag) {
  await getDb().prepare('UPDATE orders SET stock_deducted = ? WHERE id = ?').run(flag ? 1 : 0, id);
}

export async function getStats() {
  const db = getDb();
  const todayRow = await db
    .prepare("SELECT COUNT(*) AS count FROM orders WHERE date(created_at) = date('now')")
    .get();
  const newRow = await db.prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'new'").get();
  const month = await db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue
       FROM orders
       WHERE status != 'cancelled' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`,
    )
    .get();
  const allTime = await db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue
       FROM orders WHERE status != 'cancelled'`,
    )
    .get();
  const topProducts = await db
    .prepare(
      `SELECT oi.product_name, oi.size, oi.color, SUM(oi.qty) AS qty, SUM(oi.qty * oi.unit_price) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'
       GROUP BY oi.product_name, oi.size, oi.color
       ORDER BY qty DESC, revenue DESC
       LIMIT 5`,
    )
    .all();
  return {
    todayOrders: todayRow.count,
    newOrders: newRow.count,
    monthOrders: month.count,
    monthSales: month.revenue,
    totalOrders: allTime.count,
    totalSales: allTime.revenue,
    topProducts,
  };
}
