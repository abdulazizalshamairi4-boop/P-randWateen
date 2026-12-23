import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/favorites.css';

import { mountLayout } from '../components/layout.js';
import { api, fetchAllProducts } from '../api.js';
import { h, ICONS } from '../format.js';
import { createProductCard, createSkeletonCard } from '../components/product-card.js';
import { getFavorites } from '../favorites.js';

mountLayout('favorites');

const root = document.getElementById('favorites-root');
const countEl = document.getElementById('favorites-count');

let currency = 'ر.ي';
let requestId = 0;

function renderEmpty() {
  countEl.textContent = '';
  root.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.heart }),
      h('h2', {}, 'قائمة المفضلة فارغة'),
      h('p', {}, 'اضغطي على القلب في أي عباية تعجبكِ، وستجدينها هنا لتعودي إليها متى شئتِ.'),
      h('a', { class: 'btn btn-primary', href: '/products.html' }, 'اكتشفي المجموعة'),
    ),
  );
}

function renderSkeletons() {
  root.replaceChildren(
    h(
      'div',
      { class: 'product-grid', 'aria-hidden': 'true' },
      Array.from({ length: Math.min(4, Math.max(2, getFavorites().length)) }, () => createSkeletonCard()),
    ),
  );
}

function renderError(message) {
  root.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.alert }),
      h('h2', {}, 'تعذر تحميل المفضلة'),
      h('p', {}, message || 'حدث خطأ في الاتصال. حاولي مرة أخرى.'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => load() }, 'إعادة المحاولة'),
    ),
  );
}

async function load() {
  const ids = getFavorites();
  const currentRequest = ++requestId;

  if (!ids.length) {
    renderEmpty();
    return;
  }
  renderSkeletons();
  try {
    const items = await fetchAllProducts({ ids: ids.slice(0, 60).join(',') });
    if (currentRequest !== requestId) return;
    // Keep the order in which the visitor saved the items; drop products that no longer exist.
    const byId = new Map(items.map((p) => [p.id, p]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    if (!ordered.length) {
      renderEmpty();
      return;
    }
    countEl.textContent = `${ordered.length} ${ordered.length === 1 ? 'عباية' : 'عبايات'} في المفضلة`;
    root.replaceChildren(
      h(
        'div',
        { class: 'product-grid' },
        ordered.map((product) => createProductCard(product, { currency })),
      ),
    );
  } catch (err) {
    if (currentRequest !== requestId) return;
    renderError(err?.message);
  }
}

// Re-render when the visitor removes/adds a favorite from any card on this page.
window.addEventListener('wateen:favorites-changed', () => {
  load();
});

api('/api/settings/public')
  .then((settings) => {
    currency = settings.currency || currency;
  })
  .catch(() => {})
  .finally(() => load());
