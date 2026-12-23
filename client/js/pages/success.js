import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/success.css';

import { mountLayout } from '../components/layout.js';
import { h, ICONS, formatPrice } from '../format.js';
import { readSession, STORE_KEYS } from '../store.js';

mountLayout('success');

const root = document.getElementById('success-root');

function renderMissing() {
  root.replaceChildren(
    h(
      'div',
      { class: 'success-card' },
      h('span', { class: 'success-badge', style: { background: 'var(--soft)', color: 'var(--primary)' }, html: ICONS.bag }),
      h('h1', { class: 'success-title' }, 'لا يوجد طلب حديث'),
      h('p', { class: 'success-text' }, 'لم نجد تفاصيل طلب في هذه الجلسة. إن كنتِ أكملتِ طلبكِ سابقاً فراجعي واتساب، أو تصفحي المجموعة لبدء طلب جديد.'),
      h(
        'div',
        { class: 'success-actions' },
        h('a', { class: 'btn btn-primary btn-lg btn-block', href: '/products.html' }, 'اكتشفي المجموعة'),
        h('a', { class: 'btn btn-ghost btn-block', href: '/index.html' }, 'العودة إلى الرئيسية'),
      ),
    ),
  );
}

function renderOrder(order) {
  const currency = order.currency || 'ر.ي';
  const items = Array.isArray(order.items) ? order.items : [];

  const whatsappBtn = h(
    'a',
    {
      class: 'btn btn-whatsapp btn-lg btn-block',
      href: order.whatsappUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
    },
    h('span', { html: ICONS.whatsapp }),
    'إرسال الطلب عبر واتساب',
  );

  root.replaceChildren(
    h(
      'div',
      { class: 'success-card' },
      h('span', { class: 'success-badge', html: ICONS.check, 'aria-hidden': 'true' }),
      h('h1', { class: 'success-title' }, 'تم استلام طلبكِ وحفظه بنجاح'),
      h(
        'p',
        { class: 'success-text' },
        'بقي خطوة واحدة: أرسلي تفاصيل الطلب إلى صاحب البراند عبر واتساب لتأكيده وترتيب التوصيل. الدفع عند الاستلام.',
      ),
      h(
        'div',
        { class: 'success-order' },
        h('span', { class: 'success-order__label' }, 'رقم الطلب المرجعي'),
        h('span', { class: 'success-order__no' }, order.orderNo),
      ),
      h(
        'p',
        { class: 'success-total' },
        'الإجمالي: ',
        h('strong', {}, formatPrice(order.total, currency)),
      ),
      items.length
        ? h(
            'ul',
            { class: 'success-items', 'aria-label': 'عناصر الطلب' },
            items.map((item) =>
              h(
                'li',
                {},
                h(
                  'span',
                  { class: 'item-name' },
                  item.name,
                  h('span', { class: 'item-meta' }, `مقاس ${item.size} • لون ${item.color} • الكمية ${item.qty}`),
                ),
                h('span', { class: 'item-price' }, formatPrice(item.lineTotal ?? item.unitPrice * item.qty, currency)),
              ),
            ),
          )
        : null,
      h(
        'div',
        { class: 'success-actions' },
        whatsappBtn,
        h('a', { class: 'btn btn-outline btn-block', href: '/products.html' }, 'متابعة التسوق'),
      ),
      h(
        'p',
        { class: 'success-hint' },
        'احتفظي برقم الطلب للرجوع إليه. إن لم يفتح واتساب تلقائياً، اضغطي الزر مرة أخرى أو أرسلي رقم الطلب إلى صفحتنا على واتساب.',
      ),
    ),
  );

  // Auto-open WhatsApp once, after a short delay so the confirmation is visible first.
  if (order.whatsappUrl) {
    setTimeout(() => {
      try {
        window.open(order.whatsappUrl, '_blank', 'noopener');
      } catch {
        /* popup blocked — the button stays available */
      }
    }, 900);
  }
}

const lastOrder = readSession(STORE_KEYS.lastOrder, null);
if (lastOrder && lastOrder.orderNo && lastOrder.whatsappUrl) {
  renderOrder(lastOrder);
  document.title = `تم استلام طلبكِ ${lastOrder.orderNo} | وتين`;
} else {
  renderMissing();
}
