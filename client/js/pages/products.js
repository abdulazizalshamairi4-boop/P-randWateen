import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/products.css';

import { mountLayout } from '../components/layout.js';
import { api, fetchAllProducts } from '../api.js';
import { h, ICONS, debounce, embroideryDivider } from '../format.js';
import { createProductCard, createSkeletonCard } from '../components/product-card.js';
import { prefersReducedMotion } from '../theme.js';

mountLayout('products');

/* Compact the sticky bar after a short scroll to free room on small screens. */
let barFrame = 0;
function updateBarState() {
  barFrame = 0;
  const bar = document.getElementById('products-bar');
  if (!bar) return;
  bar.classList.toggle('is-scrolled', window.scrollY > 60);
}
window.addEventListener(
  'scroll',
  () => {
    if (!barFrame) barFrame = requestAnimationFrame(updateBarState);
  },
  { passive: true },
);
updateBarState();

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];

const dom = {
  bar: document.getElementById('products-bar'),
  chipsArea: document.getElementById('chips-area'),
  categoryChips: document.getElementById('category-chips'),
  offersFilter: document.getElementById('offers-filter'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  sortSelect: document.getElementById('sort-select'),
  chapters: document.getElementById('chapters'),
  resultCount: document.getElementById('result-count'),
};

const state = {
  categories: [],
  collections: [],
  currency: 'ر.ي',
  filters: readFilters(),
  requestId: 0,
};

// Kept for the browser tab only, so the chips paint at once on the next visit.
const META_CACHE_KEY = 'wateen:meta:v1';

let metaReady = Promise.resolve();

function readMetaCache() {
  try {
    const raw = sessionStorage.getItem(META_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.categories) || !Array.isArray(data.collections)) return null;
    return data;
  } catch {
    return null;
  }
}

function writeMetaCache() {
  try {
    sessionStorage.setItem(
      META_CACHE_KEY,
      JSON.stringify({
        categories: state.categories,
        collections: state.collections,
        currency: state.currency,
      }),
    );
  } catch {
    /* storage is full or blocked; loading still works without the cache */
  }
}

function applyMeta(data) {
  if (!data) return;
  if (Array.isArray(data.categories)) state.categories = data.categories;
  if (Array.isArray(data.collections)) state.collections = data.collections;
  if (data.currency) state.currency = data.currency;
}

function readFilters() {
  const params = new URLSearchParams(window.location.search);
  const sort = params.get('sort');
  return {
    category: params.get('offers') === '1' ? '' : params.get('category') || '',
    offers: params.get('offers') === '1',
    q: params.get('q') || '',
    sort: ['newest', 'price_asc', 'price_desc'].includes(sort) ? sort : 'newest',
  };
}

function writeUrl() {
  const params = new URLSearchParams();
  const f = state.filters;
  if (f.category) params.set('category', f.category);
  if (f.offers) params.set('offers', '1');
  if (f.q) params.set('q', f.q);
  if (f.sort !== 'newest') params.set('sort', f.sort);
  const qs = params.toString();
  const next = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, '', next);
  }
}

/* ---------- Chips ---------- */

function renderCategoryChips() {
  const items = [{ slug: '', name: 'الكل' }, ...state.categories];
  dom.categoryChips.replaceChildren(
    ...items.map((cat) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(!state.filters.offers && state.filters.category === cat.slug),
          onclick: () => {
            if (!state.filters.offers && state.filters.category === cat.slug) return;
            state.filters.offers = false;
            state.filters.category = cat.slug;
            writeUrl();
            syncControls();
            loadProducts();
          },
        },
        cat.name,
      ),
    ),
  );
  requestAnimationFrame(updateChipsHint);
}

/* Shows the fade + arrow hint only when there are hidden categories to swipe. */
function updateChipsHint() {
  const el = dom.categoryChips;
  if (!el || !dom.chipsArea) return;
  const maxScroll = el.scrollWidth - el.clientWidth;
  const scrolled = Math.abs(el.scrollLeft);
  dom.chipsArea.classList.toggle('can-scroll-more', maxScroll > 8 && scrolled < maxScroll - 8);
}

dom.categoryChips?.addEventListener('scroll', updateChipsHint, { passive: true });
window.addEventListener('resize', updateChipsHint, { passive: true });

function syncControls() {
  const f = state.filters;
  renderCategoryChips();
  dom.offersFilter.setAttribute('aria-pressed', String(f.offers));
  if (dom.searchInput.value !== f.q) dom.searchInput.value = f.q;
  dom.sortSelect.value = f.sort;
}

/* ---------- Rendering ---------- */

function renderSkeletons() {
  dom.resultCount.textContent = 'جارٍ تحميل المجموعة…';
  // products.html already ships the same skeleton, so keep it instead of redrawing it.
  if (dom.chapters.firstElementChild?.classList.contains('chapter-skeleton')) return;
  dom.chapters.replaceChildren(
    h(
      'div',
      { class: 'chapter-skeleton', 'aria-hidden': 'true' },
      h('div', { class: 'skeleton sk-cover' }),
      h('div', { class: 'skeleton-grid' }, Array.from({ length: 4 }, () => createSkeletonCard())),
    ),
  );
}

function renderError(message) {
  dom.resultCount.textContent = '';
  dom.chapters.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.alert }),
      h('h2', {}, 'تعذر تحميل المنتجات'),
      h('p', {}, message || 'حدث خطأ في الاتصال. تأكدي من الشبكة وحاولي مرة أخرى.'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-primary',
          onclick: () => loadProducts(),
        },
        'إعادة المحاولة',
      ),
    ),
  );
}

function renderEmpty() {
  dom.resultCount.textContent = '';
  dom.chapters.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.search }),
      h('h2', {}, 'لا توجد عبايات تطابق بحثك'),
      h('p', {}, 'جرّبي تغيير كلمة البحث أو اختيار تصنيف آخر لرؤية كل العبايات.'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-primary',
          onclick: () => {
            state.filters = { category: '', offers: false, q: '', sort: state.filters.sort };
            writeUrl();
            syncControls();
            loadProducts();
          },
        },
        'إظهار كل العبايات',
      ),
    ),
  );
}

function createChapter(collection, products, index, total) {
  const ordinal = ORDINALS[index] || String(index + 1);
  const hasCover = Boolean(collection.coverImage);
  const cover = h(
    'header',
    {
      class: `chapter__cover${hasCover ? '' : ' chapter__cover--plain'}`,
      style: hasCover ? { backgroundImage: `url("${collection.coverImage}")` } : undefined,
    },
    hasCover ? h('div', { class: 'chapter__veil', 'aria-hidden': 'true' }) : null,
    h(
      'div',
      { class: 'chapter__cover-content' },
      h('span', { class: 'chapter__no' }, `الفصل ${ordinal} من ${total}`),
      h('h2', { class: 'chapter__title' }, collection.title),
      collection.story ? h('p', { class: 'chapter__story' }, collection.story) : null,
    ),
  );
  const grid = h(
    'div',
    { class: 'chapter__grid' },
    products.map((product) => createProductCard(product, { currency: state.currency })),
  );
  return h('section', { class: 'chapter', 'aria-label': collection.title }, cover, grid);
}

function renderProducts(products) {
  dom.resultCount.textContent = products.length
    ? `${products.length} ${products.length === 1 ? 'عباية' : 'عبايات'} في الحكاية`
    : '';

  if (!products.length) {
    renderEmpty();
    return;
  }

  const known = new Map(state.collections.map((c, idx) => [c.id, { ...c, idx }]));
  const groups = [];
  const used = new Set();

  // Keep collection order, show only chapters that have matching products.
  const sortedCollections = [...state.collections].sort((a, b) => a.sort - b.sort || a.id - b.id);
  for (const collection of sortedCollections) {
    const list = products.filter((p) => p.collectionId === collection.id);
    if (!list.length) continue;
    used.add(collection.id);
    groups.push({ collection, products: list });
  }

  const leftovers = products.filter((p) => !p.collectionId || !used.has(p.collectionId));
  if (leftovers.length) {
    groups.push({
      collection: {
        title: 'قطع مختارة',
        story: 'قطعٌ من فصولٍ متفرقة، اخترناها لكِ لتكمل إطلالتك.',
        coverImage: null,
      },
      products: leftovers,
    });
  }

  // A single chapter with no cover for filtered queries keeps the page calm.
  const showCovers = groups.length > 0;
  const nodes = groups.map((g, i) => {
    if (!showCovers) return createChapter(g.collection, g.products, i, groups.length);
    return createChapter(g.collection, g.products, i, groups.length);
  });

  dom.chapters.replaceChildren(...nodes);

  if (!prefersReducedMotion()) {
    dom.chapters.classList.remove('is-entering');
    void dom.chapters.offsetWidth;
    dom.chapters.classList.add('is-entering');
  }
}

/* ---------- Data loading ---------- */

async function loadProducts() {
  const requestId = ++state.requestId;
  renderSkeletons();
  try {
    const { category, q, sort } = state.filters;
    // Products and meta load side by side; rendering waits for both so chapters group right.
    const [products] = await Promise.all([
      fetchAllProducts({ category, q, sort, offers: state.filters.offers }),
      metaReady,
    ]);
    if (requestId !== state.requestId) return;
    renderProducts(products);
  } catch (err) {
    if (requestId !== state.requestId) return;
    renderError(err?.message);
  }
}

async function loadMeta() {
  const [categoriesRes, collectionsRes, settingsRes] = await Promise.allSettled([
    api('/api/categories'),
    api('/api/collections'),
    api('/api/settings/public'),
  ]);
  if (categoriesRes.status === 'fulfilled') state.categories = categoriesRes.value.items || [];
  if (collectionsRes.status === 'fulfilled') state.collections = collectionsRes.value.items || [];
  if (settingsRes.status === 'fulfilled') state.currency = settingsRes.value.currency || state.currency;
  if ([categoriesRes, collectionsRes, settingsRes].some((res) => res.status === 'fulfilled')) writeMetaCache();
  syncControls();
}

/* ---------- Controls wiring ---------- */

const runSearch = debounce(() => {
  const q = dom.searchInput.value.trim();
  if (q === state.filters.q) return;
  state.filters.q = q;
  writeUrl();
  syncControls();
  loadProducts();
}, 320);

dom.searchInput.addEventListener('input', runSearch);

/* Re-check the chips hint once fonts are ready (chip widths may change). */
if (document.fonts?.ready) document.fonts.ready.then(updateChipsHint);
dom.searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const q = dom.searchInput.value.trim();
  state.filters.q = q;
  writeUrl();
  syncControls();
  loadProducts();
});

dom.sortSelect.addEventListener('change', () => {
  state.filters.sort = dom.sortSelect.value;
  writeUrl();
  loadProducts();
});

dom.offersFilter.addEventListener('click', () => {
  state.filters.offers = !state.filters.offers;
  if (state.filters.offers) state.filters.category = '';
  writeUrl();
  syncControls();
  loadProducts();
});

window.addEventListener('popstate', () => {
  state.filters = readFilters();
  syncControls();
  loadProducts();
});

/* ---------- CSS for entrance animation (applied only when motion is on) ---------- */
const style = document.createElement('style');
style.textContent = `
  @media (prefers-reduced-motion: no-preference) {
    #chapters.is-entering .chapter__grid > * { animation: card-in 520ms cubic-bezier(.2,.7,.2,1) both; }
    #chapters.is-entering .chapter__grid > *:nth-child(2) { animation-delay: 60ms; }
    #chapters.is-entering .chapter__grid > *:nth-child(3) { animation-delay: 120ms; }
    #chapters.is-entering .chapter__grid > *:nth-child(4) { animation-delay: 180ms; }
    #chapters.is-entering .chapter__grid > *:nth-child(5) { animation-delay: 240ms; }
    #chapters.is-entering .chapter__grid > *:nth-child(6) { animation-delay: 300ms; }
    @keyframes card-in { from { opacity: 0; transform: translateY(16px); } }
  }
`;
document.head.appendChild(style);

/* ---------- Boot ---------- */

async function boot() {
  applyMeta(readMetaCache());
  syncControls();
  // The chapter skeleton is already in the HTML and stays up until the products arrive.
  metaReady = loadMeta();
  await loadProducts();
}

boot();
