import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/checkout.css';

import { mountLayout } from '../components/layout.js';
import { api } from '../api.js';
import { h, ICONS, formatPrice } from '../format.js';
import { getCart, setCartQty, removeFromCart, clearCart } from '../cart.js';
import { writeSession, STORE_KEYS } from '../store.js';
import { showToast } from '../toast.js';
import { getAuthUser } from '../auth.js';

mountLayout('checkout');

const root = document.getElementById('checkout-root');

const state = {
  quote: null,
  quoteError: null,
  requestId: 0,
  submitting: false,
  redirecting: false,
  currency: 'ر.ي',
  user: null,
};

let els = {};

/* ---------- Empty cart ---------- */

function showEmptyCart() {
  if (state.redirecting) return;
  root.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.bag }),
      h('h2', {}, 'سلة التسوق فارغة'),
      h('p', {}, 'لم تضيفي أي عباية بعد. تصفحي الفصول واختاري القطع التي تناسبكِ.'),
      h('a', { class: 'btn btn-primary', href: '/products.html' }, 'اكتشفي المجموعة'),
    ),
  );
}

/* ---------- Layout ---------- */

function buildField({ id, label, type = 'text', placeholder = '', autocomplete = 'off', inputmode, maxlength, textarea = false, rows = 3, span2 = false }) {
  const common = {
    id,
    name: id,
    placeholder,
    autocomplete,
    ...(maxlength ? { maxlength: String(maxlength) } : {}),
    ...(inputmode ? { inputmode } : {}),
    'aria-describedby': `${id}-error`,
  };
  const input = textarea
    ? h('textarea', { class: 'textarea', rows: String(rows), ...common })
    : h('input', { class: 'input', type, ...common });
  const error = h('span', { class: 'field-error', id: `${id}-error`, 'aria-live': 'polite' });
  const wrapper = h(
    'div',
    { class: `field${span2 ? ' span-2' : ''}` },
    h('label', { for: id }, label),
    input,
    error,
  );
  return { wrapper, input, error };
}

const fields = {
  name: buildField({
    id: 'name',
    label: 'الاسم الكامل',
    placeholder: 'مثال: أمل محمد',
    autocomplete: 'name',
    maxlength: 80,
  }),
  phone: buildField({
    id: 'phone',
    label: 'رقم الهاتف (واتساب)',
    type: 'tel',
    placeholder: 'مثال: 77xxxxxxx',
    autocomplete: 'tel',
    inputmode: 'tel',
    maxlength: 20,
  }),
  city: buildField({
    id: 'city',
    label: 'المدينة',
    placeholder: 'مثال: صنعاء',
    autocomplete: 'address-level2',
    maxlength: 60,
  }),
  address: buildField({
    id: 'address',
    label: 'العنوان بالتفصيل',
    placeholder: 'الحي، الشارع، أقرب معلم…',
    autocomplete: 'street-address',
    maxlength: 300,
    textarea: true,
    rows: 2,
    span2: true,
  }),
  notes: buildField({
    id: 'notes',
    label: 'ملاحظات (اختياري)',
    placeholder: 'أي تعليمات إضافية للتوصيل أو الطلب',
    maxlength: 500,
    textarea: true,
    rows: 2,
    span2: true,
  }),
};

function showFormError(message) {
  if (!els.formError) return;
  els.formError.replaceChildren(h('span', { html: ICONS.alert }), h('span', {}, message));
  els.formError.hidden = false;
  els.formError.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideFormError() {
  if (els.formError) els.formError.hidden = true;
}

function buildLayout() {
  const submitBtn = h(
    'button',
    { type: 'submit', class: 'btn btn-primary btn-lg btn-block checkout-submit' },
    h('span', { html: ICONS.whatsapp }),
    h('span', { class: 'submit-label' }, 'تأكيد الطلب وإرسال عبر واتساب'),
  );
  const formError = h('div', { class: 'notice notice--danger', role: 'alert', hidden: true });

  const form = h(
    'form',
    { class: 'checkout-form', id: 'checkout-form', novalidate: true },
    formError,
    h(
      'div',
      { class: 'form-grid' },
      fields.name.wrapper,
      fields.phone.wrapper,
      fields.city.wrapper,
      fields.address.wrapper,
      fields.notes.wrapper,
    ),
    submitBtn,
    h(
      'p',
      { class: 'checkout-note' },
      h('span', { html: ICONS.check }),
      'لا نطلب أي دفع إلكتروني الآن. بعد حفظ الطلب ننقلكِ إلى واتساب برسالة جاهزة، والدفع عند الاستلام.',
    ),
  );
  form.addEventListener('submit', onSubmit);

  const summaryBody = h('div', { id: 'summary-body' });
  const summaryPanel = h(
    'aside',
    { class: 'panel summary-panel', 'aria-label': 'ملخص الطلب' },
    h('h2', { class: 'panel__title' }, h('span', { html: ICONS.bag }), 'ملخص الطلب'),
    summaryBody,
  );

  const accountNote = state.user
    ? h(
        'div',
        { class: 'checkout-account' },
        h('span', { class: 'checkout-account__icon', html: ICONS.user }),
        h('span', {}, 'الطلب باسم ', h('strong', {}, state.user.name)),
        h('a', { href: '/account.html' }, 'حسابي'),
      )
    : null;
  const formPanel = h(
    'div',
    { class: 'panel checkout-form-panel' },
    h('h2', { class: 'panel__title' }, h('span', { html: ICONS.truck }), 'بيانات التوصيل'),
    h('p', { class: 'panel__subtitle' }, 'نحتاج هذه البيانات لتوصيل طلبك وتأكيده معك عبر واتساب.'),
    accountNote,
    form,
  );

  root.replaceChildren(h('div', { class: 'checkout-layout' }, formPanel, summaryPanel));
  els = { form, submitBtn, formError, summaryBody, submitLabel: submitBtn.querySelector('.submit-label') };
}

/* ---------- Validation ---------- */

const validators = {
  name: (v) => {
    const t = v.trim();
    if (t.length < 2) return 'أدخلي الاسم الكامل (حرفان على الأقل)';
    if (t.length > 80) return 'الاسم طويل جداً';
    return '';
  },
  phone: (v) => {
    const t = v.trim();
    const digits = t.replace(/\D/g, '');
    if (!/^[0-9+\-\s]+$/.test(t) || digits.length < 7 || digits.length > 15) {
      return 'أدخلي رقم هاتف صحيحاً (7 إلى 15 رقماً)';
    }
    return '';
  },
  city: (v) => {
    const t = v.trim();
    if (t.length < 2) return 'أدخلي اسم المدينة';
    if (t.length > 60) return 'اسم المدينة طويل جداً';
    return '';
  },
  address: (v) => {
    const t = v.trim();
    if (t.length < 5) return 'أدخلي العنوان بالتفصيل (الحي، الشارع، أقرب معلم)';
    if (t.length > 300) return 'العنوان طويل جداً';
    return '';
  },
  notes: (v) => (v.trim().length > 500 ? 'الملاحظات طويلة جداً' : ''),
};

function validateForm() {
  let firstInvalid = null;
  for (const [key, field] of Object.entries(fields)) {
    const message = validators[key](field.input.value);
    field.error.textContent = message;
    if (message) {
      field.input.setAttribute('aria-invalid', 'true');
      if (!firstInvalid) firstInvalid = field.input;
    } else {
      field.input.removeAttribute('aria-invalid');
    }
  }
  if (firstInvalid) {
    firstInvalid.focus();
    firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }
  return true;
}

// Clear a field error as soon as the visitor edits it
for (const [key, field] of Object.entries(fields)) {
  field.input.addEventListener('input', () => {
    if (field.input.getAttribute('aria-invalid') === 'true') {
      const message = validators[key](field.input.value);
      field.error.textContent = message;
      if (!message) field.input.removeAttribute('aria-invalid');
    }
  });
}

/* ---------- Summary ---------- */

function issueLabel(issue) {
  switch (issue) {
    case 'out_of_stock':
      return 'نفدت الكمية لهذا المقاس';
    case 'insufficient_stock':
      return 'الكمية المطلوبة أكبر من المتوفر';
    case 'unavailable':
    default:
      return 'لم يعد هذا العنصر متوفراً';
  }
}

function createCartItem(item) {
  const maxQty = item.available ? Math.min(20, Math.max(1, item.stock)) : 20;
  const nameNode = item.slug
    ? h('a', { class: 'cart-item__name', href: `/product.html?slug=${encodeURIComponent(item.slug)}` }, item.name)
    : h('span', { class: 'cart-item__name' }, item.name);

  const qtyInput = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: '1',
    max: String(maxQty),
    value: String(item.qty),
    'aria-label': `كمية ${item.name}`,
  });
  qtyInput.addEventListener('change', () => {
    const val = Number.parseInt(qtyInput.value, 10);
    setCartQty(item.variantId, Number.isFinite(val) ? val : 1);
  });

  const controls = h(
    'div',
    { class: 'cart-item__controls' },
    h(
      'div',
      { class: 'qty' },
      h('button', {
        type: 'button',
        'aria-label': 'تقليل الكمية',
        disabled: item.qty <= 1,
        html: ICONS.minus,
        onclick: () => setCartQty(item.variantId, item.qty - 1),
      }),
      qtyInput,
      h('button', {
        type: 'button',
        'aria-label': 'زيادة الكمية',
        disabled: item.qty >= maxQty,
        html: ICONS.plus,
        onclick: () => setCartQty(item.variantId, item.qty + 1),
      }),
    ),
    h('button', {
      type: 'button',
      class: 'cart-item__remove',
      'aria-label': `حذف ${item.name} من السلة`,
      title: 'حذف',
      html: ICONS.trash,
      onclick: () => {
        removeFromCart(item.variantId);
        showToast('أُزيل العنصر من السلة');
      },
    }),
  );

  return h(
    'li',
    { class: `cart-item${item.available ? '' : ' cart-item--issue'}` },
    h(
      'a',
      { class: 'cart-item__thumb', href: item.slug ? `/product.html?slug=${encodeURIComponent(item.slug)}` : '#', tabindex: '-1' },
      h('img', { src: item.image || '/favicon.svg', alt: '', width: '132', height: '168', loading: 'lazy' }),
    ),
    h(
      'div',
      { class: 'cart-item__body' },
      nameNode,
      h(
        'span',
        { class: 'cart-item__meta' },
        `مقاس ${item.size || '—'}`,
        '•',
        h('span', {
          class: 'dot',
          style: { backgroundColor: item.colorHex || 'var(--soft)' },
          'aria-hidden': 'true',
        }),
        `لون ${item.color || '—'}`,
      ),
      item.available ? null : h('span', { class: 'cart-item__issue' }, issueLabel(item.issue)),
      controls,
    ),
    h(
      'div',
      { class: 'cart-item__side' },
      h('span', { class: 'cart-item__price' }, item.available ? formatPrice(item.lineTotal, state.currency) : '—'),
      item.available ? h('span', { class: 'cart-item__unit' }, `القطعة: ${formatPrice(item.unitPrice, state.currency)}`) : null,
    ),
  );
}

function updateSubmitState() {
  if (!els.submitBtn) return;
  const hasUnavailable = Boolean(state.quote?.items?.some((i) => !i.available));
  els.submitBtn.disabled = state.submitting || !state.quote || hasUnavailable;
  els.submitLabel.textContent = state.submitting ? 'جارٍ حفظ الطلب…' : 'تأكيد الطلب وإرسال عبر واتساب';
}

function renderSummary() {
  if (!els.summaryBody || state.redirecting) return;

  if (state.quoteError) {
    els.summaryBody.replaceChildren(
      h(
        'div',
        { class: 'summary-error' },
        h('span', {}, state.quoteError || 'تعذر تحميل ملخص الطلب'),
        h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: () => refreshQuote() }, 'إعادة المحاولة'),
      ),
    );
    updateSubmitState();
    return;
  }

  if (!state.quote) {
    els.summaryBody.replaceChildren(
      h(
        'div',
        { class: 'summary-skeleton', 'aria-hidden': 'true' },
        h('div', { class: 'skeleton sk-line' }),
        h('div', { class: 'skeleton sk-line' }),
        h('div', { class: 'skeleton sk-line' }),
      ),
    );
    return;
  }

  const quote = state.quote;
  const hasUnavailable = quote.items.some((i) => !i.available);

  const list = h(
    'ul',
    { class: 'cart-list' },
    quote.items.map(createCartItem),
  );

  const totals = h(
    'div',
    { class: 'summary-totals' },
    h('div', { class: 'summary-row' }, h('span', {}, 'المجموع الفرعي'), h('strong', {}, formatPrice(quote.subtotal, state.currency))),
    h('div', { class: 'summary-row' }, h('span', {}, 'رسوم التوصيل'), h('strong', {}, formatPrice(quote.deliveryFee, state.currency))),
    h(
      'div',
      { class: 'summary-row summary-row--total' },
      h('span', {}, 'الإجمالي'),
      h('strong', {}, formatPrice(quote.total, state.currency)),
    ),
  );

  const nodes = [];
  if (hasUnavailable) {
    nodes.push(
      h(
        'div',
        { class: 'notice notice--warning', role: 'alert', style: { marginBlockEnd: '1rem' } },
        h('span', { html: ICONS.alert }),
        h('span', {}, 'بعض العناصر غير متوفرة بالكمية المطلوبة. عدّلي الكمية أو احذفيها لإكمال الطلب.'),
      ),
    );
  }
  nodes.push(list, totals);

  els.summaryBody.replaceChildren(...nodes);
  updateSubmitState();
}

async function refreshQuote() {
  const cart = getCart();
  if (!cart.length) {
    state.quote = null;
    showEmptyCart();
    return;
  }
  const requestId = ++state.requestId;
  state.quoteError = null;
  if (!state.quote) renderSummary();
  try {
    const quote = await api('/api/cart/quote', { method: 'POST', body: { items: cart } });
    if (requestId !== state.requestId) return;
    state.quote = quote;
    state.currency = quote.currency || state.currency;
    renderSummary();
  } catch (err) {
    if (requestId !== state.requestId) return;
    state.quoteError = err?.message || 'تعذر تحميل ملخص الطلب';
    renderSummary();
  }
}

/* ---------- Submit ---------- */

async function onSubmit(event) {
  event.preventDefault();
  if (state.submitting) return;
  hideFormError();

  if (!state.quote || state.quote.items.some((i) => !i.available)) {
    showFormError('أزيلي العناصر غير المتوفرة من السلة قبل تأكيد الطلب.');
    return;
  }
  if (!validateForm()) return;

  const customer = {
    name: fields.name.input.value.trim(),
    phone: fields.phone.input.value.trim(),
    city: fields.city.input.value.trim(),
    address: fields.address.input.value.trim(),
    notes: fields.notes.input.value.trim(),
  };
  const items = getCart();

  state.submitting = true;
  updateSubmitState();

  try {
    const result = await api('/api/orders', { method: 'POST', body: { customer, items } });
    writeSession(STORE_KEYS.lastOrder, {
      orderNo: result.orderNo,
      total: result.total,
      currency: result.currency,
      whatsappUrl: result.whatsappUrl,
      createdAt: Date.now(),
      customerName: customer.name,
      items: state.quote.items.map((i) => ({
        name: i.name,
        size: i.size,
        color: i.color,
        qty: i.qty,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal,
      })),
    });
    state.redirecting = true;
    clearCart();
    window.location.href = '/success.html';
  } catch (err) {
    state.submitting = false;
    updateSubmitState();
    if (err?.status === 401) {
      window.location.href = '/login.html?next=%2Fcheckout.html';
      return;
    }
    showFormError(err?.message || 'تعذر حفظ الطلب. حاول مرة أخرى.');
    if (err?.code === 'OUT_OF_STOCK' || err?.code === 'VALIDATION_ERROR') refreshQuote();
  }
}

/* ---------- Boot ---------- */

window.addEventListener('wateen:cart-changed', () => {
  if (!state.redirecting) refreshQuote();
});

async function boot() {
  try {
    const settings = await api('/api/settings/public');
    state.currency = settings.currency || state.currency;
  } catch {
    /* keep default currency */
  }
  if (!getCart().length) {
    showEmptyCart();
    return;
  }
  const user = await getAuthUser();
  if (!user || user.type !== 'user') {
    window.location.replace('/login.html?next=%2Fcheckout.html');
    return;
  }
  state.user = user;
  if (!fields.name.input.value) fields.name.input.value = user.name || '';
  if (!fields.phone.input.value) fields.phone.input.value = user.phone || '';
  buildLayout();
  refreshQuote();
}

boot();
