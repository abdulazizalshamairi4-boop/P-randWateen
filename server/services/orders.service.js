import { getDb } from '../db/connection.js';
import {
  createOrder as repoCreateOrder,
  findOrderById,
  listOrders,
  nextOrderNo,
  setStockDeducted,
  updateOrderStatus as repoUpdateStatus,
} from '../repositories/orders.repo.js';
import { adjustVariantStock, getVariantStock } from '../repositories/products.repo.js';
import { addAuditLog } from '../repositories/admins.repo.js';
import { quoteItems } from './catalog.service.js';
import { buildOrderMessage, buildWhatsappUrl } from './whatsapp.service.js';
import { AppError } from '../middleware/errors.js';
import { getPublicSettings } from './settings.service.js';

export async function createOrder(payload, userId = null) {
  const quote = await quoteItems(payload.items);
  if (!quote.items.length) {
    throw new AppError(400, 'EMPTY_ORDER', 'السلة فارغة');
  }
  const bad = quote.items.find((i) => !i.available);
  if (bad) {
    const label = bad.size && bad.color ? ` (${bad.size} / ${bad.color})` : '';
    throw new AppError(
      409,
      'OUT_OF_STOCK',
      `العنصر «${bad.name}»${label} غير متوفر بالكمية المطلوبة. حدّثي السلة وحاولي مرة أخرى.`,
    );
  }

  const settings = await getPublicSettings();
  const db = getDb();
  const tx = db.transaction(async () => {
    const orderNo = await nextOrderNo(new Date());
    const items = quote.items.map((i) => ({
      variantId: i.variantId,
      productName: i.name,
      size: i.size,
      color: i.color,
      unitPrice: i.unitPrice,
      qty: i.qty,
    }));
    const orderId = await repoCreateOrder({
      orderNo,
      userId,
      customer: payload.customer,
      subtotal: quote.subtotal,
      deliveryFee: quote.deliveryFee,
      total: quote.total,
      currency: quote.currency,
      items,
    });
    return { orderId, orderNo };
  });
  const { orderId, orderNo } = await tx();
  const order = await findOrderById(orderId);
  const message = buildOrderMessage({ order, items: order.items, currency: order.currency });
  const whatsappUrl = buildWhatsappUrl(settings.whatsappNumber, message);
  return { orderId, orderNo, total: order.total, currency: order.currency, whatsappUrl };
}

export async function updateOrderStatus(orderId, newStatus, actor = {}) {
  const db = getDb();
  const tx = db.transaction(async () => {
    const order = await findOrderById(orderId);
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
    if (order.status === newStatus) return;

    const needsStock = ['confirmed', 'preparing', 'shipped', 'delivered'].includes(newStatus);
    if (needsStock && order.stock_deducted === 0) {
      for (const item of order.items) {
        if (!item.variant_id) continue;
        const variant = await getVariantStock(item.variant_id);
        if (!variant) {
          throw new AppError(
            409,
            'VARIANT_MISSING',
            `لا يمكن التأكيد: المقاس ${item.size} / لون ${item.color} من «${item.product_name}» لم يعد موجوداً`,
          );
        }
        if (variant.stock < item.qty) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `لا يمكن التأكيد: المخزون غير كافٍ لـ «${item.product_name}» (${item.size} / ${item.color})، المتاح ${variant.stock}`,
          );
        }
      }
      for (const item of order.items) {
        if (!item.variant_id) continue;
        await adjustVariantStock(item.variant_id, -item.qty);
      }
      await setStockDeducted(order.id, true);
    }

    if (newStatus === 'cancelled' && order.stock_deducted === 1) {
      for (const item of order.items) {
        if (!item.variant_id) continue;
        const variant = await getVariantStock(item.variant_id);
        if (variant) await adjustVariantStock(item.variant_id, item.qty);
      }
      await setStockDeducted(order.id, false);
    }

    await repoUpdateStatus(order.id, newStatus);
    await addAuditLog({
      action: 'order_status_changed',
      detail: `order=${order.order_no} ${order.status}->${newStatus} by=${actor.username || 'admin'}`,
      ip: actor.ip,
    });
  });
  await tx();
  return findOrderById(orderId);
}

export async function exportOrdersCsv(filters = {}) {
  const csvCell = (value) => {
    let text = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const statusLabels = {
    new: 'جديد',
    confirmed: 'تم الشراء',
    preparing: 'قيد التجهيز',
    shipped: 'جاري التوصيل',
    delivered: 'تم التوصيل',
    cancelled: 'ملغي',
  };
  const { items: orders } = await listOrders({ ...filters, page: 1, pageSize: 100000 });
  const header = [
    'رقم الطلب',
    'التاريخ',
    'الحالة',
    'اسم العميلة',
    'الهاتف',
    'المدينة',
    'العنوان',
    'ملاحظات',
    'العناصر',
    'المجموع الفرعي',
    'التوصيل',
    'الإجمالي',
    'العملة',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const order of orders) {
    const itemsText = order.items
      .map((i) => `${i.product_name} (${i.size}/${i.color}) ×${i.qty} = ${i.unit_price * i.qty}`)
      .join(' | ');
    lines.push(
      [
        order.order_no,
        order.created_at,
        statusLabels[order.status] || order.status,
        order.customer_name,
        order.phone,
        order.city,
        order.address,
        order.notes || '',
        itemsText,
        order.subtotal,
        order.delivery_fee,
        order.total,
        order.currency,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
