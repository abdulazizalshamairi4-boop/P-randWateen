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
      `SELECT id, product_id, size, color, is_active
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

function computeBadge(row) {
  return row.sale_price != null && row.is_offer === 1 ? 'sale' : null;
}

function mapPublicProduct({ row, variants, images, review }) {
  const activeSizes = variants.filter((v) => v.is_active === 1 && v.color === '');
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
    isOffer: row.is_offer === 1,
    video: row.video_path ? { path: row.video_path, muted: row.video_muted === 1 } : null,
    cardMedia: row.card_media === 'video' ? 'video' : 'image',
    badge: computeBadge(row),
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    collectionId: row.collection_id,
    collectionTitle: row.collection_title ?? null,
    sizes: activeSizes.map((v) => ({ size: v.size })),
    variants: activeSizes.map((v) => ({
      id: v.id,
      size: v.size,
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
    isOffer: row.is_offer === 1,
    isStory: row.is_story === 1,
    video: row.video_path ? { path: row.video_path, muted: row.video_muted === 1 } : null,
    variants: variants.filter((v) => v.color === '' && v.is_active === 1).map((v) => ({
      id: v.id,
      size: v.size,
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
               AND v.is_active = 1 AND v.color = '' AND v.size = ?)`,
    );
    params.push(filters.size);
  }
  if (filters.q) {
    const like = `%${escapeLike(filters.q)}%`;
    where.push(
      `(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.fabric LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')`,
    );
    params.push(like, like, like, like);
  }
  if (filters.featured) where.push('p.is_featured = 1');
  if (filters.offers) where.push('p.is_offer = 1 AND p.sale_price IS NOT NULL');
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
       WHERE v.is_active = 1 AND v.color = '' AND p.is_active = 1
       ORDER BY v.size`,
    )
    .all();
  const sizes = sizesRows.map((r) => r.size);
  return { sizes };
}

// ---------- Admin writes ----------

async function insertSizes(db, productId, sizes) {
  const stmt = db.prepare(
    `INSERT INTO product_variants (product_id, size, color, color_hex, stock, is_active)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const size of sizes) await stmt.run(productId, size, '', null, 0, 1);
}

export async function createProduct(data, variants) {
  const db = getDb();
  const tx = db.transaction(async () => {
    const isStory = data.isStory === true && data.isActive !== false;
    if (isStory) await db.prepare('UPDATE products SET is_story = 0 WHERE is_story = 1').run();
    const info = await db
      .prepare(
        `INSERT INTO products
          (category_id, collection_id, name, slug, description, fabric, care, price, sale_price, is_featured, is_offer, is_story, is_active, card_media)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        data.isOffer ? 1 : 0,
        isStory ? 1 : 0,
        data.isActive === false ? 0 : 1,
        data.cardMedia === 'video' ? 'video' : 'image',
      );
    const id = Number(info.lastInsertRowid);
    await insertSizes(db, id, variants);
    return id;
  });
  return tx();
}

export async function updateProduct(id, data, variants) {
  const db = getDb();
  const tx = db.transaction(async () => {
    const existingRow = await db.prepare('SELECT is_story, card_media FROM products WHERE id = ?').get(id);
    const isStory =
      data.isActive === false
        ? false
        : data.isStory === undefined
          ? existingRow.is_story === 1
          : data.isStory;
    const cardMedia =
      data.cardMedia === 'video' || data.cardMedia === 'image'
        ? data.cardMedia
        : existingRow.card_media === 'video'
          ? 'video'
          : 'image';
    if (isStory) await db.prepare('UPDATE products SET is_story = 0 WHERE is_story = 1 AND id != ?').run(id);
    await db
      .prepare(
        `UPDATE products SET category_id = ?, collection_id = ?, name = ?, slug = ?,
           description = ?, fabric = ?, care = ?, price = ?, sale_price = ?, is_featured = ?, is_offer = ?, is_story = ?, is_active = ?, card_media = ?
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
        data.isOffer ? 1 : 0,
        isStory ? 1 : 0,
        data.isActive === false ? 0 : 1,
        cardMedia,
        id,
      );

    const existing = await db
      .prepare("SELECT id, size, color, is_active FROM product_variants WHERE product_id = ? AND color = ''")
      .all(id);
    const bySize = new Map(existing.map((v) => [v.size, v]));
    const insertStmt = db.prepare(
      `INSERT INTO product_variants (product_id, size, color, color_hex, stock, is_active)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const activeSizes = new Set(variants);
    for (const size of activeSizes) {
      const current = bySize.get(size);
      if (current) {
        await db.prepare('UPDATE product_variants SET is_active = 1 WHERE id = ?').run(current.id);
      } else {
        await insertStmt.run(id, size, '', null, 0, 1);
      }
    }
    for (const current of existing) {
      if (!activeSizes.has(current.size)) {
        await db.prepare('UPDATE product_variants SET is_active = 0 WHERE id = ?').run(current.id);
      }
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

export async function updateProductVideo(productId, videoPath, muted) {
  await getDb()
    .prepare('UPDATE products SET video_path = ?, video_muted = ? WHERE id = ?')
    .run(videoPath, muted ? 1 : 0, productId);
}

// ---------- Variants for cart / orders ----------

export async function findVariantsForQuote(variantIds) {
  if (!variantIds.length) return [];
  const db = getDb();
  const ph = placeholders(variantIds.length);
  return db
    .prepare(
      `SELECT v.id, v.product_id, v.size, v.color, v.is_active,
              EXISTS (
                SELECT 1 FROM product_variants s
                WHERE s.product_id = v.product_id AND s.size = v.size
                  AND s.color = '' AND s.is_active = 1
              ) AS size_active,
              p.name, p.slug, p.price, p.sale_price, p.is_active AS product_active,
              (SELECT path FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort ASC, i.id ASC LIMIT 1) AS image
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.id IN (${ph})`,
    )
    .all(...variantIds);
}

export async function countActiveProducts() {
  const row = await getDb().prepare('SELECT COUNT(*) AS count FROM products WHERE is_active = 1').get();
  return row.count;
}
