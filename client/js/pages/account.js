import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/account.css';

import { mountLayout } from '../components/layout.js';
import { api } from '../api.js';
import { h, ICONS, formatPrice, formatDate } from '../format.js';
import { getAuthUser, logout, loginUrl, currentPath } from '../auth.js';
import { showToast } from '../toast.js';
import { ORDER_STATUS_LABELS, TRACKING_STAGES, stageIndex } from '../status.js';

mountLayout('account');

const root = document.getElementById('account-root');
const params = new URLSearchParams(window.location.search);
let activeTab = params.get('tab') === 'orders' ? 'orders' : 'profile';
let user = null;

function setTab(tab) {
  activeTab = tab;
  const q = new URLSearchParams(window.location.search);
  if (tab === 'orders') q.set('tab', 'orders');
  else q.delete('tab');
  const qs = q.toString();
  window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  draw();
}

function statusBadge(status) {
  return h(
    'span',
    { class: `order-status order-status--${status}` },
    ORDER_STATUS_LABELS[status] || status,
  );
}

/* ---------------- Profile ---------------- */

function buildProfilePanel() {
  const isAdmin = user.type === 'admin' && user.role === 'admin';

  if (isAdmin) {
    return h(
      'section',
      { class: 'account-panel' },
      h(
        'div',
        { class: 'account-panel__head' },
        h('h2', { class: 'account-panel__title' }, h('span', { html: ICONS.shield }), 'حساب المدير'),
      ),
      h(
        'div',
        { class: 'profile-admin-box' },
        h('p', {}, 'أنت مسجّل الدخول كمدير للمتجر. لديك صلاحية كاملة على المنتجات والطلبات والإعدادات.'),
        h('a', { class: 'btn btn-primary', href: '/admin/dashboard.html' }, h('span', { html: ICONS.dashboard }), 'لوحة الإدارة'),
        h('p', {}, 'إعدادات رقم واتساب والطلبات موجودة داخل لوحة الإدارة.'),
      ),
    );
  }

  const nameInput = h('input', {
    class: 'input',
    id: 'profile-name',
    type: 'text',
    value: user.name || '',
    autocomplete: 'name',
    maxlength: '80',
    required: true,
  });
  const emailInput = h('input', {
    class: 'input',
    id: 'profile-email',
    type: 'email',
    value: user.email || '',
    dir: 'ltr',
    readonly: true,
    'aria-readonly': 'true',
  });
  const phoneInput = h('input', {
    class: 'input',
    id: 'profile-phone',
    type: 'tel',
    value: user.phone || '',
    placeholder: '77xxxxxxx',
    autocomplete: 'tel',
    inputmode: 'tel',
    maxlength: '20',
    dir: 'ltr',
  });
  const nameError = h('span', { class: 'field-error', 'aria-live': 'polite' });
  const phoneError = h('span', { class: 'field-error', 'aria-live': 'polite' });
  const saveBtn = h('button', { type: 'submit', class: 'btn btn-primary' }, 'حفظ التعديلات');

  const form = h(
    'form',
    { class: 'profile-form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'profile-name' }, 'الاسم الكامل'), nameInput, nameError),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'profile-email' }, 'البريد الإلكتروني'),
      emailInput,
      h('span', { class: 'field-hint' }, 'البريد الإلكتروني لا يمكن تغييره.'),
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'profile-phone' }, 'رقم الهاتف / واتساب'),
      phoneInput,
      phoneError,
    ),
    h('div', {}, saveBtn),
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    nameError.textContent = '';
    phoneError.textContent = '';
    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    if (name.length < 2) {
      nameError.textContent = 'أدخل الاسم الكامل (حرفان على الأقل)';
      nameInput.focus();
      return;
    }
    if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) {
      phoneError.textContent = 'رقم الهاتف غير صالح';
      phoneInput.focus();
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = 'جارٍ الحفظ…';
    try {
      const res = await api('/api/account/profile', { method: 'PUT', body: { name, phone } });
      user = res.user;
      showToast('تم حفظ التعديلات');
      drawSide();
    } catch (err) {
      showToast(err?.message || 'تعذر حفظ التعديلات', 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'حفظ التعديلات';
    }
  });

  return h(
    'section',
    { class: 'account-panel' },
    h(
      'div',
      { class: 'account-panel__head' },
      h('h2', { class: 'account-panel__title' }, h('span', { html: ICONS.user }), 'بياناتي'),
    ),
    h('p', { class: 'account-panel__lead' }, 'تُستخدم هذه البيانات لتعبئة نموذج الطلب تلقائياً.'),
    form,
  );
}

/* ---------------- Orders ---------------- */

function trackingTimeline(order) {
  if (order.status === 'cancelled') {
    return h(
      'div',
      { class: 'order-cancelled-note', role: 'status' },
      h('span', { html: ICONS.alert }),
      'تم إلغاء هذا الطلب من المتجر. تواصل معنا عبر واتساب إن كان لديك أي استفسار.',
    );
  }
  const current = stageIndex(order.status);
  return h(
    'ol',
    { class: 'tracking-steps', 'aria-label': 'مراحل الطلب' },
    TRACKING_STAGES.map((stage, idx) => {
      const done = idx <= current;
      return h(
        'li',
        {
          class: `tracking-step${done ? ' is-done' : ''}${idx === current ? ' is-current' : ''}`,
          ...(idx === current ? { 'aria-current': 'step' } : {}),
        },
        h('span', { class: 'tracking-step__dot', html: done ? ICONS.check : '' }),
        h('span', { class: 'tracking-step__label' }, stage.label),
        h('span', { class: 'tracking-step__hint' }, stage.hint),
      );
    }),
  );
}

function buildOrderCard(order) {
  const detailsId = `order-details-${order.id}`;
  const details = h(
    'div',
    { class: 'order-details', id: detailsId, hidden: true },
    h('h4', { class: 'order-details__title' }, h('span', { html: ICONS.truck }), 'معلومات تتبع الطلب'),
    trackingTimeline(order),
    h(
      'dl',
      { class: 'order-info-grid' },
      h('div', {}, h('dt', {}, 'رقم الطلب'), h('dd', { dir: 'ltr' }, order.order_no)),
      h('div', {}, h('dt', {}, 'تاريخ الطلب'), h('dd', {}, formatDate(order.created_at))),
      h('div', {}, h('dt', {}, 'الحالة الحالية'), h('dd', {}, ORDER_STATUS_LABELS[order.status] || order.status)),
      h('div', {}, h('dt', {}, 'طريقة الدفع'), h('dd', {}, 'الدفع عند الاستلام عبر واتساب')),
      h('div', {}, h('dt', {}, 'المستلم'), h('dd', {}, order.customer_name)),
      h('div', {}, h('dt', {}, 'الهاتف'), h('dd', { dir: 'ltr' }, order.phone)),
      h('div', {}, h('dt', {}, 'المدينة'), h('dd', {}, order.city)),
      h('div', {}, h('dt', {}, 'العنوان'), h('dd', {}, order.address)),
    ),
  );
  const trackBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-outline btn-sm order-track-btn',
      'aria-expanded': 'false',
      'aria-controls': detailsId,
    },
    h('span', { html: ICONS.info }),
    h('span', { class: 'order-track-btn__label' }, 'معلومات تتبع الطلب'),
  );
  trackBtn.addEventListener('click', () => {
    const open = details.hidden;
    details.hidden = !open;
    trackBtn.setAttribute('aria-expanded', String(open));
    trackBtn.querySelector('.order-track-btn__label').textContent = open ? 'إخفاء معلومات التتبع' : 'معلومات تتبع الطلب';
    if (open) details.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  return h(
    'article',
    { class: 'order-card' },
    h(
      'header',
      { class: 'order-card__head' },
      h(
        'div',
        {},
        h('span', { class: 'order-card__no' }, order.order_no),
        h('span', { class: 'order-card__date' }, formatDate(order.created_at)),
      ),
      statusBadge(order.status),
    ),
    h(
      'div',
      { class: 'order-card__body' },
      h(
        'ul',
        { class: 'order-items' },
        order.items.map((item) =>
          h(
            'li',
            { class: 'order-item' },
            h(
              'div',
              {},
              item.product_name,
              h('span', { class: 'order-item__meta' }, `مقاس ${item.size} • لون ${item.color} • الكمية ${item.qty}`),
            ),
            h('span', { class: 'order-item__price' }, formatPrice(item.unit_price * item.qty, order.currency)),
          ),
        ),
      ),
      h(
        'div',
        { class: 'order-card__foot' },
        h('span', { class: 'order-total' }, h('span', {}, 'الإجمالي'), formatPrice(order.total, order.currency)),
        trackBtn,
      ),
    ),
    details,
  );
}

async function renderOrders(panel) {
  panel.replaceChildren(
    h(
      'div',
      { class: 'orders-empty' },
      h('div', { class: 'skeleton sk-line', style: { width: '60%', margin: '0 auto' } }),
      h('div', { class: 'skeleton sk-line', style: { width: '40%', margin: '0.5rem auto 0' } }),
    ),
  );
  if (user.type === 'admin') {
    panel.replaceChildren(
      h(
        'div',
        { class: 'orders-empty' },
        h('span', { class: 'orders-empty__icon', html: ICONS.orders }),
        h('h3', {}, 'طلبات العملاء في لوحة الإدارة'),
        h('p', {}, 'طلبات العملاء تظهر وتُدار من لوحة الإدارة.'),
        h('a', { class: 'btn btn-primary', href: '/admin/dashboard.html' }, 'الذهاب إلى الطلبات'),
      ),
    );
    return;
  }
  try {
    const data = await api('/api/account/orders');
    const items = data.items || [];
    if (!items.length) {
      panel.replaceChildren(
        h(
          'div',
          { class: 'orders-empty' },
          h('span', { class: 'orders-empty__icon', html: ICONS.orders }),
          h('h3', {}, 'لا توجد طلبات بعد'),
          h('p', {}, 'عند إتمام أول طلب ستظهر هنا حالته وتفاصيل تتبعه خطوة بخطوة.'),
          h('a', { class: 'btn btn-primary', href: '/products.html' }, 'اكتشف المجموعة'),
        ),
      );
      return;
    }
    panel.replaceChildren(
      h(
        'div',
        { class: 'account-panel__head' },
        h('h2', { class: 'account-panel__title' }, h('span', { html: ICONS.orders }), 'طلباتي'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => refreshOrders() }, 'تحديث'),
      ),
      h('p', { class: 'account-panel__lead' }, 'اضغط «معلومات تتبع الطلب» لمعرفة المرحلة التي وصل إليها طلبك.'),
      h('div', { class: 'orders-list' }, items.map(buildOrderCard)),
    );
  } catch (err) {
    panel.replaceChildren(
      h(
        'div',
        { class: 'orders-empty' },
        h('span', { class: 'orders-empty__icon', html: ICONS.alert }),
        h('h3', {}, 'تعذر تحميل الطلبات'),
        h('p', {}, err?.message || 'حدث خطأ في الاتصال. حاول مرة أخرى.'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => refreshOrders() }, 'إعادة المحاولة'),
      ),
    );
  }
}

let currentPanel = null;
function refreshOrders() {
  if (!currentPanel) return;
  renderOrders(currentPanel);
}

/* ---------------- Layout ---------------- */

function drawSide() {
  const side = document.getElementById('account-side');
  if (!side) return;
  const isAdmin = user.type === 'admin' && user.role === 'admin';
  side.replaceChildren(
    h('span', { class: 'account-side__avatar', html: isAdmin ? ICONS.shield : ICONS.user }),
    h('span', { class: 'account-side__name' }, isAdmin ? user.username : user.name),
    h('span', { class: 'account-side__email', dir: 'ltr' }, user.email || user.username),
    h(
      'span',
      { class: 'account-side__badge' },
      h('span', { html: isAdmin ? ICONS.shield : ICONS.check }),
      isAdmin ? 'مدير المتجر' : 'عميلة',
    ),
    h(
      'div',
      { class: 'account-tabs', role: 'tablist', 'aria-label': 'أقسام الحساب' },
      h(
        'button',
        {
          type: 'button',
          class: 'account-tab',
          role: 'tab',
          'aria-selected': String(activeTab === 'profile'),
          onclick: () => setTab('profile'),
        },
        h('span', { html: ICONS.user }),
        'حسابي',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'account-tab',
          role: 'tab',
          'aria-selected': String(activeTab === 'orders'),
          onclick: () => setTab('orders'),
        },
        h('span', { html: ICONS.orders }),
        'طلباتي',
      ),
      h('a', { class: 'account-tab', href: '/favorites.html' }, h('span', { html: ICONS.heart }), 'مفضلتي'),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'btn btn-ghost btn-sm account-side__logout',
        onclick: async () => {
          await logout();
          showToast('تم تسجيل الخروج');
          window.location.href = '/index.html';
        },
      },
      h('span', { html: ICONS.logout }),
      'تسجيل الخروج',
    ),
  );
}

function draw() {
  const side = h('aside', { class: 'account-side', id: 'account-side' });
  const panel = h('div', { class: 'account-panel', role: 'tabpanel' });
  currentPanel = panel;
  root.replaceChildren(h('div', { class: 'account-layout' }, side, panel));
  drawSide();
  if (activeTab === 'orders') {
    renderOrders(panel);
  } else {
    panel.replaceChildren();
    panel.appendChild(buildProfilePanel());
  }
}

async function boot() {
  user = await getAuthUser();
  if (!user) {
    window.location.replace(loginUrl(currentPath()));
    return;
  }
  draw();
}

boot();
