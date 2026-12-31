export function formatMoney(amount, currency) {
  const value = Number(amount) || 0;
  return `${value.toLocaleString('en-US')} ${currency}`;
}

export function buildWhatsappUrl(number, message) {
  const clean = String(number || '').replace(/\D/g, '');
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

export function buildOrderMessage({ order, items, currency }) {
  const lines = [];
  lines.push('طلب جديد من «وتين»');
  lines.push(`رقم الطلب: ${order.order_no}`);
  lines.push(`العميلة: ${order.customer_name}`);
  lines.push(`الهاتف: ${order.phone}`);
  lines.push(`المدينة: ${order.city}`);
  lines.push(`العنوان: ${order.address}`);
  lines.push('----------------------------');
  lines.push('العناصر:');
  for (const item of items) {
    lines.push(
      `• ${item.product_name} — مقاس ${item.size} × ${item.qty} = ${formatMoney(item.unit_price * item.qty, currency)}`,
    );
  }
  lines.push('----------------------------');
  if (Number(order.delivery_fee) > 0) {
    lines.push(`المجموع الفرعي: ${formatMoney(order.subtotal, currency)}`);
    lines.push(`رسوم التوصيل: ${formatMoney(order.delivery_fee, currency)}`);
  }
  lines.push(`الإجمالي: ${formatMoney(order.total, currency)}`);
  if (order.notes) lines.push(`ملاحظات: ${order.notes}`);
  return lines.join('\n');
}
