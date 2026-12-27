import { findVariantsForQuote } from '../repositories/products.repo.js';
import { getPublicSettings } from './settings.service.js';

/**
 * Builds a price quote from database prices only. Client prices are never trusted.
 */
export async function quoteItems(rawItems) {
  const settings = await getPublicSettings();
  const merged = new Map();
  for (const item of rawItems) {
    const prev = merged.get(item.variantId) || 0;
    merged.set(item.variantId, Math.min(prev + item.qty, 99));
  }
  const variantIds = [...merged.keys()];
  const rows = await findVariantsForQuote(variantIds);
  const byId = new Map(rows.map((r) => [r.id, r]));

  const items = [];
  for (const [variantId, qty] of merged) {
    const row = byId.get(variantId);
    if (!row) {
      items.push({
        variantId,
        productId: null,
        name: 'منتج غير متوفر',
        slug: null,
        size: '',
        color: '',
        colorHex: null,
        image: null,
        unitPrice: 0,
        qty,
        lineTotal: 0,
        stock: 0,
        available: false,
        issue: 'unavailable',
      });
      continue;
    }
    const unitPrice = row.sale_price ?? row.price;
    const isActive = row.product_active === 1 && row.is_active === 1;
    let issue = null;
    if (!isActive) issue = 'unavailable';
    else if (row.stock <= 0) issue = 'out_of_stock';
    else if (row.stock < qty) issue = 'insufficient_stock';
    const available = issue === null;
    items.push({
      variantId,
      productId: row.product_id,
      name: row.name,
      slug: row.slug,
      size: row.size,
      color: row.color,
      colorHex: row.color_hex,
      image: row.image,
      unitPrice,
      originalUnitPrice: row.price,
      qty,
      lineTotal: available ? unitPrice * qty : 0,
      stock: isActive ? row.stock : 0,
      available,
      issue,
    });
  }

  const availableItems = items.filter((i) => i.available);
  const subtotal = availableItems.reduce((sum, i) => sum + i.lineTotal, 0);
  const deliveryFee = availableItems.length ? settings.deliveryFee : 0;
  return {
    items,
    subtotal,
    deliveryFee,
    total: availableItems.length ? subtotal + deliveryFee : 0,
    currency: settings.currency,
  };
}
