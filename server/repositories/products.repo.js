import { getDb } from '../db/connection.js';

const SORT_SQL = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'COALESCE(p.sale_price, p.price) ASC, p.id DESC',
  price_desc: 'COALESCE(p.sale_price, p.price) DESC, p.id DESC',
};

function placeholders(n) {
  return Array.from({ length: n }, () => '?').join(', ');
}

export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function attachRelations(rows) {
  if (!rows.length) return [];
  const db = getDb();
  const ids = rows.map((r) => r.id);
  const ph = placeholders(ids.length);
  const variants = await db
    .prepare(
      `SELECT id, product_id, size, color, color_hex, stock, is_active
       FROM product_variants WHERE product_id IN (${ph}) ORDER BY id ASC`,
    )
    .all(...ids);
  const images = await db
    .prepare(
      `SELECT id, product_id, path, sort
       FROM product_images WHERE product_id IN (${ph}) ORDER BY sort ASC, id ASC`,
    )
    .all(...ids);
  const variantsBy = new Map();
  for (const v of variants) {
    if (!variantsBy.has(v.product_id)) variantsBy.set(v.product_id, []);
    variantsBy.get(v.product_id).push(v);
  }
  const imagesBy = new Map();
  for (const img of images) {
    if (!imagesBy.has(img.product_id)) imagesBy.set(img.product_id, []);
    imagesBy.get(img.product_id).push({ id: img.id, path: img.path, sort: img.sort });
  }
  const reviewRows = await db
    .prepare(
      `SELECT product_id, COUNT(*) AS count, AVG(rating) AS avg
       FROM product_reviews WHERE product_id IN (${ph}) GROUP BY product_id`,
    )
    .all(...ids);
  const reviewsBy = new Map(reviewRows.map((r) => [r.product_id, r]));
  return rows.map((row) => ({
    row,
    variants: variantsBy.get(row.id) || [],
    images: imagesBy.get(row.id) || [],
    review: reviewsBy.get(row.id) || null,
  }));
}

function bump(map, key, inStock) {
  const existing = map.get(key);
  if (existing) existing.inStock = existing.inStock || inStock;
  else map.set(key, { inStock });
}

function computeBadge(row, totalStock) {
  if (totalStock <= 0) return 'soldout';
  // The discount tag appears only for products in the «عروض» category that have a sale price.
  const name = String(row.category_name || '').trim();
  const slug = String(row.category_slug || '').trim().toLowerCase();
  const isOffers = name === 'عروض' || ['offers', 'orood', 'offer', 'sales'].includes(slug);
  if (isOffers && row.sale_price != null) return 'sale';
  return null;
}

function mapPublicProduct({ row, variants, images, review }) {
  const active = variants.filter((v) => v.is_active === 1);
  const colors = new Map();
  const sizes = new Map();
  for (const v of active) {
    const inStock = v.stock > 0;
    bump(colors, v.color, inStock);
    bump(sizes, v.size, inStock);
  }
  const totalStock = active.reduce((sum, v) => sum + v.stock, 0);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    fabric: row.fabric,
    care: row.care,
    price: row.price,
    salePrice: row.sale_price,
    isFeatured: row.is_featured === 1,
    inStock: totalStock > 0,
    totalStock,
    badge: computeBadge(row, totalStock),
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    collectionId: row.collection_id,
    collectionTitle: row.collection_title ?? null,
    colors: [...colors.entries()].map(([color, meta]) => ({
      color,
      colorHex: active.find((v) => v.color === color && v.color_hex)?.color_hex || null,
      inStock: meta.inStock,
    })),
    sizes: [...sizes.entries()].map(([size, meta]) => ({ size, inStock: meta.inStock })),
    variants: active.map((v) => ({
      id: v.id,
      size: v.size,
      color: v.color,
      colorHex: v.color_hex,
      stock: v.stock,
    })),
    images: images.map((img) => img.path),
    ratingAvg: review?.count ? Math.round(review.avg * 10) / 10 : 0,
    ratingCount: review?.count || 0,
    createdAt: row.created_at,
  };
}

function mapAdminProduct({ row, variants, images, review }) {
  const base = mapPublicProduct({ row, variants, images, review });
  return {
    ...base,
    isActive: row.is_active === 1,
    isStory: row.is_story === 1,
    variants: variants.map((v) => ({
      id: v.id,
      size: v.size,
      color: v.color,
      colorHex: v.color_hex,
      stock: v.stock,
      isActive: v.is_active === 1,
    })),
    images, // keep ids for admin
  };
}

const SELECT_BASE = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug, cl.title AS collection_title
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN collections cl ON cl.id = p.collection_id
`;

function buildWhere(filters, db) {
  const where = [];
  const params = [];

  if (!filters.includeInactive) where.push('p.is_active = 1');
  if (filters.category) {
    where.push('c.slug = ?');
    params.push(filters.category);
  }
  if (filters.size) {
    where.push(
      `EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id
               AND v.is_active = 1 AND v.stock > 0 AND v.size = ?)`,
    );
    params.push(filters.size);
  }
  if (filters.color) {
    where.push(
      `EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id
               AND v.is_active = 1 AND v.stock > 0 AND v.color = ?)`,
    );
    params.push(filters.color);
  }
  if (filters.q) {
    const like = `%${escapeLike(filters.q)}%`;
    where.push(
      `(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.fabric LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')`,
    );
    params.push(like, like, like, like);
  }
  if (filters.featured) where.push('p.is_featured = 1');
  if (filters.collectionId) {
    where.push('p.collection_id = ?');
    params.push(filters.collectionId);
  }
  if (Array.isArray(filters.ids)) {
    if (filters.ids.length === 0) {
      where.push('1 = 0');
    } else {
      where.push(`p.id IN (${placeholders(filters.ids.length)})`);
      params.push(...filters.ids);
    }
  }
  if (filters.excludeId) {
    where.push('p.id != ?');
    params.push(filters.excludeId);
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params, db };
}

export async function listProducts(filters = {}) {
  const db = getDb();
  const page = Math.max(1, Number.parseInt(filters.page || 1, 10) || 1);
  const pageSize = Math.min(Math.max(1, Number.parseInt(filters.pageSize || 12, 10) || 12), 60);
  const orderSql = SORT_SQL[filters.sort] || SORT_SQL.newest;
  const { whereSql, params } = buildWhere(filters, db);

  const totalRow = await db
    .prepare(
      `SELECT COUNT(*) AS total FROM products p JOIN categories c ON c.id = p.category_id ${whereSql}`,
    )
    .get(...params);
  const total = totalRow.total;

  const rows = await db
    .prepare(`${SELECT_BASE} ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);

  const items = (await attachRelations(rows)).map(mapPublicProduct);
  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function listAllProductsAdmin() {
  const db = getDb();
  const rows = await db.prepare(`${SELECT_BASE} ORDER BY p.created_at DESC, p.id DESC`).all();
  return (await attachRelations(rows)).map(mapAdminProduct);
}

export async function findProductBySlug(slug, { includeInactive = false } = {}) {
  const db = getDb();
  const row = await db
    .prepare(`${SELECT_BASE} WHERE p.slug = ? ${includeInactive ? '' : 'AND p.is_active = 1'}`)
    .get(slug);
  if (!row) return null;
  const list = await attachRelations([row]);
  return mapPublicProduct(list[0]);
}

export async function findProductAdminById(id) {
  const db = getDb();
  const row = await db.prepare(`${SELECT_BASE} WHERE p.id = ?`).get(id);
  if (!row) return null;
  const list = await attachRelations([row]);
  return mapAdminProduct(list[0]);
}

export async function findProductIdBySlug(slug) {
  return getDb().prepare('SELECT id FROM products WHERE slug = ?').get(slug);
}

export async function getStoryProduct() {
  const row = await getDb()
    .prepare(
      `SELECT p.name, i.path AS image
       FROM products p
       JOIN product_images i ON i.product_id = p.id
       WHERE p.is_story = 1 AND p.is_active = 1
       ORDER BY i.sort ASC, i.id ASC
       LIMIT 1`,
    )
    .get();
  return row ? { name: row.name, image: row.image } : null;
}

export async function findRelatedProducts(product, limit = 4) {
  const result = await listProducts({
    category: product.category.slug,
    excludeId: product.id,
    page: 1,
    pageSize: limit + 1,
    sort: 'newest',
  });
  return result.items.slice(0, limit);
}

export async function listPublicFacets() {
  const db = getDb();
  const sizesRows = await db
    .prepare(
      `SELECT DISTINCT v.size FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.is_active = 1 AND v.stock > 0 AND p.is_active = 1
       ORDER BY v.size`,
    )
    .all();
  const sizes = sizesRows.map((r) => r.size);
  const colorRows = await db
    .prepare(
      `SELECT v.color, MAX(v.color_hex) AS color_hex, COUNT(*) AS count FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.is_active = 1 AND v.stock > 0 AND p.is_active = 1
       GROUP BY v.color ORDER BY v.color`,
    )
    .all();
  const colors = colorRows.map((r) => ({ color: r.color, colorHex: r.color_hex }));
  return { sizes, colors };
}

// ---------- Admin writes ----------

async function insertVariants(db, productId, variants) {
  const stmt = db.prepare(
    `INSERT INTO product_variants (product_id, size, color, color_hex, stock, is_active)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const v of variants) {
    await stmt.run(productId, v.size, v.color, v.colorHex ?? null, v.stock, v.isActive ? 1 : 0);
  }
}

export async function createProduct(data, variants) {
  const db = getDb();
  const tx = db.transaction(async () => {
    const isStory = data.isStory === true && data.isActive !== false;
    if (isStory) await db.prepare('UPDATE products SET is_story = 0 WHERE is_story = 1').run();
    const info = await db
      .prepare(
        `INSERT INTO products
          (category_id, collection_id, name, slug, description, fabric, care, price, sale_price, is_featured, is_story, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.categoryId,
        data.collectionId ?? null,
        data.name,
        data.slug,
        data.description ?? null,
        data.fabric ?? null,
        data.care ?? null,
        data.price,
        data.salePrice ?? null,
        data.isFeatured ? 1 : 0,
        isStory ? 1 : 0,
        data.isActive === false ? 0 : 1,
      );
    const id = Number(info.lastInsertRowid);
    await insertVariants(db, id, variants);
    return id;
  });
  return tx();
}

export async function updateProduct(id, data, variants) {
  const db = getDb();
  const tx = db.transaction(async () => {
    const existingStory = await db.prepare('SELECT is_story FROM products WHERE id = ?').get(id);
    const isStory =
      data.isActive === false
        ? false
        : data.isStory === undefined
          ? existingStory.is_story === 1
          : data.isStory;
    if (isStory) await db.prepare('UPDATE products SET is_story = 0 WHERE is_story = 1 AND id != ?').run(id);
    await db
      .prepare(
        `UPDATE products SET category_id = ?, collection_id = ?, name = ?, slug = ?,
           description = ?, fabric = ?, care = ?, price = ?, sale_price = ?, is_featured = ?, is_story = ?, is_active = ?
         WHERE id = ?`,
      )
      .run(
        data.categoryId,
        data.collectionId ?? null,
        data.name,
        data.slug,
        data.description ?? null,
        data.fabric ?? null,
        data.care ?? null,
        data.price,
        data.salePrice ?? null,
        data.isFeatured ? 1 : 0,
        isStory ? 1 : 0,
        data.isActive === false ? 0 : 1,
        id,
      );

    const existing = await db
      .prepare('SELECT id, size, color FROM product_variants WHERE product_id = ?')
      .all(id);
    const byId = new Map(existing.map((v) => [v.id, v]));
    const byPair = new Map(existing.map((v) => [`${v.size}|${v.color}`, v]));
    const kept = new Set();

    const updateStmt = db.prepare(
      `UPDATE product_variants SET size = ?, color = ?, color_hex = ?, stock = ?, is_active = ?
       WHERE id = ? AND product_id = ?`,
    );
    const insertStmt = db.prepare(
      `INSERT INTO product_variants (product_id, size, color, color_hex, stock, is_active)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (const v of variants) {
      const pairKey = `${v.size}|${v.color}`;
      const target = v.id && byId.get(v.id) ? byId.get(v.id) : byPair.get(pairKey);
      if (target && !kept.has(target.id)) {
        await updateStmt.run(v.size, v.color, v.colorHex ?? null, v.stock, v.isActive ? 1 : 0, target.id, id);
        kept.add(target.id);
      } else {
        if (byPair.has(pairKey) && kept.has(byPair.get(pairKey).id)) continue;
        const info = await insertStmt.run(id, v.size, v.color, v.colorHex ?? null, v.stock, v.isActive ? 1 : 0);
        kept.add(Number(info.lastInsertRowid));
      }
    }

    const delStmt = db.prepare('DELETE FROM product_variants WHERE id = ? AND product_id = ?');
    for (const v of existing) {
      if (!kept.has(v.id)) await delStmt.run(v.id, id);
    }
  });
  await tx();
  return findProductAdminById(id);
}

export async function deactivateProduct(id) {
  const res = await getDb().prepare('UPDATE products SET is_active = 0, is_story = 0 WHERE id = ?').run(id);
  return res.changes > 0;
}

export async function addProductImage(productId, imagePath) {
  const db = getDb();
  const nextRow = await db
    .prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS next FROM product_images WHERE product_id = ?')
    .get(productId);
  const next = (nextRow.next ?? 0) | 0;
  const info = await db
    .prepare('INSERT INTO product_images (product_id, path, sort) VALUES (?, ?, ?)')
    .run(productId, imagePath, next);
  return { id: Number(info.lastInsertRowid), path: imagePath, sort: next };
}

export async function deleteProductImage(productId, imageId) {
  const db = getDb();
  const row = await db
    .prepare('SELECT id, path FROM product_images WHERE id = ? AND product_id = ?')
    .get(imageId, productId);
  if (!row) return null;
  await db.prepare('DELETE FROM product_images WHERE id = ?').run(imageId);
  return row;
}

export async function countProductImages(productId) {
  const row = await getDb()
    .prepare('SELECT COUNT(*) AS count FROM product_images WHERE product_id = ?')
    .get(productId);
  return row.count;
}

// ---------- Variants for cart / orders ----------

export async function findVariantsForQuote(variantIds) {
  if (!variantIds.length) return [];
  const db = getDb();
  const ph = placeholders(variantIds.length);
  return db
    .prepare(
      `SELECT v.id, v.product_id, v.size, v.color, v.color_hex, v.stock, v.is_active,
              p.name, p.slug, p.price, p.sale_price, p.is_active AS product_active,
              (SELECT path FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort ASC, i.id ASC LIMIT 1) AS image
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.id IN (${ph})`,
    )
    .all(...variantIds);
}

export async function getVariantStock(variantId) {
  return getDb().prepare('SELECT id, stock FROM product_variants WHERE id = ?').get(variantId);
}

export async function adjustVariantStock(variantId, delta) {
  await getDb()
    .prepare('UPDATE product_variants SET stock = stock + ? WHERE id = ? AND stock + ? >= 0')
    .run(delta, variantId, delta);
}

export async function listLowStock(threshold = 3) {
  return getDb()
    .prepare(
      `SELECT p.id AS product_id, p.name AS product_name, p.slug AS product_slug,
              v.id AS variant_id, v.size, v.color, v.stock
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE p.is_active = 1 AND v.is_active = 1 AND v.stock <= ?
       ORDER BY v.stock ASC, p.name ASC`,
    )
    .all(threshold);
}

export async function countActiveProducts() {
  const row = await getDb().prepare('SELECT COUNT(*) AS count FROM products WHERE is_active = 1').get();
  return row.count;
}
