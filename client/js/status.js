export const ORDER_STATUS_LABELS = {
  new: 'جديد',
  confirmed: 'تم الشراء',
  preparing: 'قيد التجهيز',
  shipped: 'جاري التوصيل',
  delivered: 'تم التوصيل',
  cancelled: 'ملغي',
};

/** Tracking stages shown to the shopper in «طلباتي». */
export const TRACKING_STAGES = [
  { key: 'new', label: 'تم استلام الطلب', hint: 'بانتظار مراجعة الطلب من المتجر' },
  { key: 'confirmed', label: 'تم الشراء', hint: 'تم تأكيد الطلب واستلام قيمته' },
  { key: 'shipped', label: 'جاري التوصيل', hint: 'الطلب في الطريق إليك' },
  { key: 'delivered', label: 'تم التوصيل', hint: 'وصل الطلب بنجاح' },
];

export const TRACKING_LABELS = {
  new: 'تم استلام الطلب',
  confirmed: 'تم الشراء',
  shipped: 'جاري التوصيل',
  delivered: 'تم التوصيل',
  cancelled: 'ملغي',
};

export function stageIndex(status) {
  if (status === 'preparing') return 1;
  const idx = TRACKING_STAGES.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}
