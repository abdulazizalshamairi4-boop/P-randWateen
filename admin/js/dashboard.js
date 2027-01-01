import { adminApi, adminUpload } from './api.js?v=4';
import { uploadFile, UploadError } from './rapidfile-sdk.js?v=4';
import { initAdminTheme } from './theme.js?v=3';
import {
  h,
  formatPrice,
  formatDate,
  STATUSES,
  STATUS_LABELS,
  ICONS,
  showToast,
  openModal,
  confirmDialog,
  field,
  input,
  textarea,
  select,
  setButtonLoading,
} from './utils.js?v=4';

initAdminTheme();

/* Brand logo: fall back to the text wordmark when a logo file is missing. */
(function setupBrandLogo() {
  const brand = document.querySelector('.admin-sidebar .brand');
  if (!brand) return;
  const light = brand.querySelector('.brand-logo--light');
  const dark = brand.querySelector('.brand-logo--dark');
  const fallback = brand.querySelector('.brand-fallback');
  const useFallback = () => {
    if (light) light.style.display = 'none';
    if (dark) dark.style.display = 'none';
    if (fallback) fallback.hidden = false;
  };
  for (const img of [light, dark]) {
    if (!img) continue;
    img.addEventListener('error', useFallback);
    if (img.complete && img.naturalWidth === 0) useFallback();
  }
})();

const viewRoot = document.getElementById('view-root');
const viewTitle = document.getElementById('view-title');
const navButtons = [...document.querySelectorAll('.admin-nav button')];
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');

const VIEW_TITLES = {
  overview: 'نظرة عامة',
  products: 'المنتجات',
  orders: 'الطلبات',
  categories: 'التصنيفات',
  collections: 'المجموعات (الحكايات)',
  testimonials: 'آراء العميلات',
  reviews: 'تقييمات العميلات',
  settings: 'الإعدادات',
};

const state = {
  view: 'overview',
  admin: null,
  currency: 'ر.ي',
  categories: [],
  collections: [],
  products: [],
  orders: {
    items: [],
    page: 1,
    totalPages: 1,
    total: 0,
    filters: { q: '', status: '', from: '', to: '' },
  },
  ordersRefs: null,
};

/* ---------- Helpers ---------- */

function setTitle(title) {
  viewTitle.textContent = title;
  document.title = `${title} | لوحة تحكم وتين`;
}

function loadingPanel(text = 'جارٍ التحميل…') {
  viewRoot.replaceChildren(h('div', { class: 'panel' }, h('p', { class: 'muted' }, text)));
}

function errorPanel(err, retry) {
  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'panel stack' },
      h(
        'div',
        { class: 'notice notice--danger', role: 'alert' },
        h('span', { html: ICONS.alert }),
        h('span', {}, err?.message || 'تعذر تحميل البيانات'),
      ),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-primary', onclick: retry }, 'إعادة المحاولة')),
    ),
  );
}

function emptyRow(colspan, text) {
  return h('tr', {}, h('td', { colspan: String(colspan), class: 'table-empty' }, text));
}

function statusBadge(status) {
  const cls =
    status === 'new'
      ? 'badge--primary'
      : status === 'cancelled'
        ? 'badge--danger'
        : status === 'delivered'
          ? 'badge--success'
          : status === 'confirmed' || status === 'preparing' || status === 'shipped'
            ? 'badge--accent'
            : '';
  return h('span', { class: `badge ${cls}` }, STATUS_LABELS[status] || status);
}

function closeSidebar() {
  sidebar.classList.remove('is-open');
  sidebarToggle.setAttribute('aria-expanded', 'false');
  document.querySelector('.admin-sidebar__backdrop')?.remove();
}

sidebarToggle.addEventListener('click', () => {
  const open = !sidebar.classList.contains('is-open');
  sidebar.classList.toggle('is-open', open);
  sidebarToggle.setAttribute('aria-expanded', String(open));
  if (open) {
    const backdrop = h('div', {
      class: 'admin-sidebar__backdrop',
      onclick: closeSidebar,
    });
    document.body.appendChild(backdrop);
  } else {
    document.querySelector('.admin-sidebar__backdrop')?.remove();
  }
});

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    closeSidebar();
    setView(btn.dataset.view);
  });
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  try {
    await adminApi('/api/admin/logout', { method: 'POST' });
  } catch {
    /* redirect anyway */
  }
  try { localStorage.removeItem('wateen_token'); } catch { /* ignore */ }
  window.location.replace('/login.html');
});

function setActiveNav(view) {
  navButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.view === view));
}

const VIEW_RENDERERS = {
  overview: renderOverview,
  products: renderProducts,
  orders: renderOrders,
  categories: renderCategories,
  collections: renderCollections,
  testimonials: renderTestimonials,
  reviews: renderReviews,
  settings: renderSettings,
};

async function setView(view) {
  if (!VIEW_RENDERERS[view]) return;
  state.view = view;
  setActiveNav(view);
  setTitle(VIEW_TITLES[view]);
  await VIEW_RENDERERS[view]();
  viewRoot.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

/* =================== OVERVIEW =================== */

async function renderOverview() {
  loadingPanel('جارٍ تحميل الإحصائيات…');
  let stats;
  try {
    stats = await adminApi('/api/admin/stats');
  } catch (err) {
    errorPanel(err, renderOverview);
    return;
  }
  state.currency = stats.currency || state.currency;

  // Nav badge for new orders
  const ordersBtn = navButtons.find((b) => b.dataset.view === 'orders');
  let badge = ordersBtn.querySelector('.nav-badge');
  if (stats.newOrders > 0) {
    if (!badge) {
      badge = h('span', { class: 'nav-badge' });
      ordersBtn.appendChild(badge);
    }
    badge.textContent = String(stats.newOrders);
  } else if (badge) {
    badge.remove();
  }

  const statCards = [
    {
      label: 'طلبات اليوم',
      value: String(stats.todayOrders),
      sub: `إجمالي الطلبات: ${stats.totalOrders}`,
    },
    {
      label: 'طلبات جديدة بانتظار التأكيد',
      value: String(stats.newOrders),
      accent: stats.newOrders > 0,
      sub: 'راجعيها من قسم الطلبات',
    },
    {
      label: 'مبيعات الشهر',
      value: formatPrice(stats.monthSales, stats.currency),
      accent: true,
      sub: `عدد الطلبات: ${stats.monthOrders}`,
    },
    {
      label: 'منتجات نشطة',
      value: String(stats.activeProducts),
      sub: `إجمالي المبيعات: ${formatPrice(stats.totalSales, stats.currency)}`,
    },
  ];

  const topTable = h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table table--top' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', {}, 'المنتج'),
          h('th', {}, 'المقاس'),
          h('th', {}, 'الكمية'),
          h('th', {}, 'القيمة'),
        ),
      ),
      h(
        'tbody',
        {},
        stats.topProducts.length
          ? stats.topProducts.map((p) =>
              h(
                'tr',
                {},
                h('td', { class: 'cell-main' }, p.product_name),
                h('td', {}, p.size),
                h('td', {}, String(p.qty)),
                h('td', {}, formatPrice(p.revenue, stats.currency)),
              ),
            )
          : emptyRow(4, 'لا مبيعات بعد. ستظهر أكثر العبايات طلباً هنا.'),
      ),
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'stat-grid' },
      statCards.map((c) =>
        h(
          'div',
          { class: 'stat-card' },
          h('span', { class: 'stat-card__label' }, c.label),
          h('span', { class: `stat-card__value${c.accent ? ' stat-card__value--accent' : ''}` }, c.value),
          c.sub ? h('span', { class: 'stat-card__sub' }, c.sub) : null,
        ),
      ),
    ),
    h(
      'div',
      { class: 'panel panel--flush' },
      h(
        'div',
        { class: 'panel__head' },
        h('h2', {}, 'الأكثر طلباً'),
        h(
          'button',
          { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => renderOverview() },
          'تحديث',
        ),
      ),
      topTable,
    ),
  );
}

/* =================== PRODUCTS =================== */

async function fetchProductMeta() {
  const [productsRes, catsRes, colsRes] = await Promise.all([
    adminApi('/api/admin/products'),
    adminApi('/api/admin/categories'),
    adminApi('/api/admin/collections'),
  ]);
  state.products = productsRes.items || [];
  state.categories = catsRes.items || [];
  state.collections = colsRes.items || [];
}

async function renderProducts() {
  loadingPanel('جارٍ تحميل المنتجات…');
  try {
    await fetchProductMeta();
  } catch (err) {
    errorPanel(err, renderProducts);
    return;
  }
  drawProductsView();
}

function drawProductsView() {
  const head = h(
    'div',
    { class: 'view-head' },
    h(
      'div',
      {},
      h('p', { class: 'view-head__lead' }, 'أضيفي العبايات وعدّلي أسعارها ومقاساتها وصورها. الحذف هنا يُخفي المنتج من المتجر دون حذف طلباته.'),
    ),
    h(
      'div',
      { class: 'view-head__actions' },
      h(
        'button',
        { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => renderProducts() },
        'تحديث',
      ),
      h(
        'button',
        { type: 'button', class: 'btn btn-primary', onclick: () => openProductModal(null) },
        h('span', { html: ICONS.plus }),
        'إضافة منتج',
      ),
    ),
  );

  const rows = state.products.map((p) => {
    const firstImage = p.images?.[0]?.path;
    return h(
      'tr',
      {},
      h(
        'td',
        {},
        h(
          'div',
          { class: 'cell-product' },
          h(
            'span',
            { class: 'table-thumb' },
            h('img', { src: firstImage || '/favicon.svg', alt: '', loading: 'lazy' }),
          ),
          h(
            'div',
            {},
            h('span', { class: 'cell-main' }, p.name),
            h('span', { class: 'cell-sub' }, `/product.html?slug=${p.slug}`),
          ),
        ),
      ),
      h('td', {}, p.category?.name || '—'),
      h(
        'td',
        {},
        p.salePrice != null
          ? h(
              'div',
              {},
              h('span', { class: 'cell-main' }, formatPrice(p.salePrice, state.currency)),
              h('span', { class: 'cell-sub', style: { textDecoration: 'line-through' } }, formatPrice(p.price, state.currency)),
            )
          : formatPrice(p.price, state.currency),
      ),
      h(
        'td',
        {},
        h(
          'span',
          { class: 'cell-sub' },
          `${p.variants.filter((v) => v.isActive).length} مقاس`,
        ),
      ),
      h(
        'td',
        {},
        p.isFeatured ? h('span', { class: 'badge badge--accent' }, 'مميز') : h('span', { class: 'badge' }, 'عادي'),
      ),
      h(
        'td',
        {},
        p.isActive ? h('span', { class: 'badge badge--success' }, 'نشط') : h('span', { class: 'badge badge--danger' }, 'مخفي'),
      ),
      h(
        'td',
        {},
        h(
          'div',
          { class: 'cell-actions' },
          h(
            'button',
            {
              type: 'button',
              class: 'icon-btn',
              'aria-label': `تعديل ${p.name}`,
              title: 'تعديل',
              html: ICONS.edit,
              onclick: () => openProductModal(p),
            },
          ),
          p.isActive
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'mini-icon-btn mini-icon-btn--danger',
                  'aria-label': `إخفاء ${p.name}`,
                  title: 'إخفاء من المتجر',
                  html: ICONS.trash,
                  onclick: async () => {
                    const ok = await confirmDialog({
                      title: 'إخفاء المنتج',
                      message: `سيُخفى «${p.name}» من المتجر، وتبقى طلباته السابقة كما هي. هل تريدين المتابعة؟`,
                      confirmLabel: 'إخفاء',
                      danger: true,
                    });
                    if (!ok) return;
                    try {
                      await adminApi(`/api/admin/products/${p.id}`, { method: 'DELETE' });
                      showToast('تم إخفاء المنتج من المتجر');
                      await fetchProductMeta();
                      drawProductsView();
                    } catch (err) {
                      showToast(err?.message || 'تعذر إخفاء المنتج', 'error');
                    }
                  },
                },
              )
            : null,
        ),
      ),
    );
  });

  const table = h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table table--products' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', {}, 'المنتج'),
          h('th', {}, 'التصنيف'),
          h('th', {}, 'السعر'),
          h('th', {}, 'المقاسات'),
          h('th', {}, 'مميز'),
          h('th', {}, 'الحالة'),
          h('th', {}, 'إجراءات'),
        ),
      ),
      h('tbody', {}, rows.length ? rows : emptyRow(7, 'لا توجد منتجات بعد. ابدئي بإضافة أول عباية.')),
    ),
  );

  viewRoot.replaceChildren(
    head,
    h('div', { class: 'panel panel--flush' }, table),
  );
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif'];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_LOCAL_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_LOCAL_VIDEO_BYTES = 10 * 1024 * 1024;

function mediaMime(file, kind) {
  const extension = String(file.name || '').toLowerCase().split('.').pop();
  if (kind === 'image') {
    if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
    if (extension === 'png') return 'image/png';
    if (extension === 'webp') return 'image/webp';
    if (extension === 'avif') return 'image/avif';
    if (extension === 'heic') return 'image/heic';
    if (extension === 'heif') return 'image/heif';
    const mime = String(file.type || '').toLowerCase();
    return mime === 'image/jpg' || mime === 'image/pjpeg' ? 'image/jpeg' : mime;
  }
  if (extension === 'mp4') return 'video/mp4';
  if (extension === 'webm') return 'video/webm';
  if (extension === 'mov') return 'video/quicktime';
  const mime = String(file.type || '').toLowerCase();
  return VIDEO_TYPES.includes(mime) ? mime : '';
}

/** Runs an upload step once more after a temporary failure. */
async function withOneRetry(fn, shouldRetry) {
  try {
    return await fn();
  } catch (err) {
    if (!shouldRetry(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, 900));
    return fn();
  }
}

/** True for errors that may pass when the same request is sent again. */
function isTemporaryError(err) {
  const status = err?.status;
  return status === 0 || status === 429 || status === 502 || status === 503 || status === 504;
}

/**
 * Copies a picked file (<= 20 MB) into memory right away while Android still grants
 * read access. Falls back to FileReader when arrayBuffer() fails; larger videos keep
 * their live <input> File handle so mobile RAM is not doubled.
 */
function readWithFileReader(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsArrayBuffer(file);
  });
}

async function rememberPickedFile(file) {
  if (!file || file.size > 20 * 1024 * 1024) return file;
  let buffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    try {
      buffer = await readWithFileReader(file);
    } catch {
      return file;
    }
  }
  const name = file.name || (String(file.type || '').startsWith('video/') ? 'video' : 'image');
  return new File([buffer], name, {
    type: file.type || 'application/octet-stream',
    lastModified: file.lastModified || Date.now(),
  });
}

/** Returns null when readable, or the browser error name when the file cannot be read. */
async function readFileErrorName(file) {
  try {
    await file.slice(0, 1).arrayBuffer();
    return null;
  } catch (err) {
    return err?.name || 'NotReadableError';
  }
}

/**
 * Uploads one file straight to Rapidfile when configured, with real progress.
 * Returns { storage: 'rapidfile', url } or { storage: 'local', limits } when the caller must use the server upload.
 */
async function uploadMediaDirect(file, kind, mime, onProgress) {
  const signRequest = {
    kind,
    name: file.name || (kind === 'image' ? 'image' : 'video'),
    size: file.size,
    type: mime || '',
  };
  const sign = await withOneRetry(
    () => adminApi('/api/admin/uploads/sign', { method: 'POST', body: signRequest }),
    isTemporaryError,
  );
  if (sign?.storage !== 'rapidfile') {
    return { storage: 'local', limits: sign?.limits || null };
  }
  try {
    let useInitialSign = true;
    const uploaded = await uploadFile(file, {
      // Reuse the first signature, and request a fresh one on every retry.
      getUpload: async () => {
        if (useInitialSign) {
          useInitialSign = false;
          return sign;
        }
        return adminApi('/api/admin/uploads/sign', { method: 'POST', body: signRequest });
      },
      onProgress: ({ percent }) => onProgress(Math.min(100, Math.round(percent))),
      concurrency: kind === 'video' ? 1 : 2,
      retries: 2,
    });
    if (!uploaded?.url) throw new Error('تعذر تجهيز رابط الملف بعد الرفع');
    return { storage: 'rapidfile', url: uploaded.url };
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('تم إلغاء الرفع');
    const readErr = await readFileErrorName(file);
    if (readErr) {
      throw new Error(`تعذر قراءة الملف من الجهاز (${readErr}). أعيدي اختيار الملف أو اختاريه من «الملفات».`);
    }
    if (!(err instanceof UploadError && err.status === 413)) {
      // Some mobile networks block the storage host, or the direct upload keeps dropping.
      // Send the file through our server instead.
      try {
        const form = new FormData();
        form.append('kind', kind);
        form.append('file', file, file.name || (kind === 'image' ? 'image' : 'video'));
        const proxied = await withOneRetry(
          () => adminUpload('/api/admin/uploads/forward', form, (percent) =>
            onProgress(Math.min(100, Math.round(percent))),
          ),
          (proxyErr) => proxyErr?.status === 0 && navigator.onLine,
        );
        if (proxied?.url) return { storage: 'rapidfile', url: proxied.url };
      } catch (proxyErr) {
        if (proxyErr?.status === 413) throw new Error('حجم الملف أكبر من الحد المسموح.');
        if (proxyErr?.status === 0 && err instanceof UploadError && err.status > 0) {
          throw new Error(err.message || proxyErr.message);
        }
        if (proxyErr?.message) throw proxyErr;
      }
    }
    if (err instanceof UploadError) {
      if (err.status === 0) throw new Error('انقطع الاتصال أثناء رفع الملف. تحققي من الشبكة ثم حاولي مرة أخرى.');
      if (err.status === 413) throw new Error('حجم الملف أكبر من الحد المسموح.');
      if (err.status === 429) throw new Error('خدمة رفع الملفات مشغولة. انتظري قليلاً ثم حاولي مرة أخرى.');
      if (err.status >= 500) throw new Error('خدمة رفع الملفات غير متاحة مؤقتاً. حاولي مرة أخرى.');
      throw new Error(err.message || 'تعذر رفع الملف');
    }
    throw err;
  }
}

async function compressImage(file) {
  // Upload the image exactly as selected: no resizing, no conversion, no re-encoding.
  return file;
}

function openProductModal(product) {
  let editing = product ? { ...product } : null;

  const nameInput = input({ value: product?.name || '', maxlength: '120', placeholder: 'مثال: عباية وَرْد الدمشق' });
  const slugInput = input({ value: product?.slug || '', maxlength: '120', placeholder: 'ward-al-dimashq', dir: 'ltr' });
  const categorySelect = select(
    {},
    state.categories.map((c) => ({
      value: String(c.id),
      label: c.name,
      selected: product ? c.id === product.category.id : false,
    })),
  );
  const collectionSelect = select(
    {},
    [
      { value: '', label: 'بدون مجموعة', selected: !product?.collectionId },
      ...state.collections.map((c) => ({
        value: String(c.id),
        label: c.title,
        selected: product?.collectionId === c.id,
      })),
    ],
  );
  const priceInput = input({ type: 'number', min: '0', step: '1', value: product ? String(product.price) : '', placeholder: '42000' });
  const saleInput = input({ type: 'number', min: '0', step: '1', value: product?.salePrice != null ? String(product.salePrice) : '', placeholder: 'اتركيه فارغاً بدون تخفيض' });
  const fabricInput = input({ value: product?.fabric || '', maxlength: '300', placeholder: 'مثال: كريب حريري خفيف' });
  const descriptionInput = textarea({ maxlength: '4000', rows: '3', placeholder: 'وصف قصير يظهر في صفحة المنتج' });
  descriptionInput.value = product?.description || '';
  const careInput = textarea({ maxlength: '1000', rows: '2', placeholder: 'تعليمات العناية بالقماش' });
  careInput.value = product?.care || '';
  const featuredCheck = h('input', { type: 'checkbox', ...(product?.isFeatured ? { checked: true } : {}) });
  const offerCheck = h('input', { type: 'checkbox', ...(product?.isOffer ? { checked: true } : {}) });
  const storyCheck = h('input', { type: 'checkbox', ...(product?.isStory ? { checked: true } : {}) });
  const activeCheck = h('input', { type: 'checkbox', ...(product?.isActive === false ? {} : { checked: true }) });
  const cardMediaSelect = select({}, [
    { value: 'image', label: 'الصورة', selected: (product?.cardMedia || 'image') === 'image' },
    { value: 'video', label: 'الفيديو', selected: product?.cardMedia === 'video' },
  ]);

  const variantsBox = h('div', { class: 'variants-editor' });
  let variantRows = [];

  function addVariantRow(variant = {}) {
    const sizeIn = input({
      value: variant.size || '',
      placeholder: '22/57',
      maxlength: '20',
      dir: 'ltr',
      'aria-label': 'المقاس بالأرقام',
    });
    const rowEl = h(
      'div',
      { class: 'variant-row' },
      sizeIn,
      h('button', {
        type: 'button',
        class: 'mini-icon-btn mini-icon-btn--danger',
        'aria-label': 'حذف هذا المقاس',
        title: 'حذف',
        html: ICONS.trash,
      }),
    );
    const row = { id: variant.id, rowEl, sizeIn };
    rowEl.querySelector('button').addEventListener('click', () => {
      variantRows = variantRows.filter((r) => r !== row);
      rowEl.remove();
    });
    variantRows.push(row);
    variantsBox.appendChild(rowEl);
  }

  if (product?.variants?.length) product.variants.forEach((v) => addVariantRow(v));
  else addVariantRow();

  const variantsSection = h(
    'div',
    { class: 'section-block' },
    h('h3', {}, 'المقاسات الرقمية'),
    variantsBox,
    h(
      'button',
      { type: 'button', class: 'btn btn-soft btn-sm', onclick: () => addVariantRow({}) },
      h('span', { html: ICONS.plus }),
      'إضافة مقاس',
    ),
    h('span', { class: 'hint' }, 'أدخلي المقاس بالأرقام، مثل 22/57 أو 24/58.'),
  );

  const imagesSection = h('div', { class: 'section-block' });
  const imagesSectionWrap = h('div', { class: 'section-block' }, imagesSection);
  const videoSection = h('div', { class: 'section-block' });
  let pendingFiles = [];
  let pendingVideo = null;
  let uploadingImages = false;
  let uploadingVideo = false;
  let preparingImages = false;
  let preparingVideo = false;
  let imagePickSeq = 0;
  let videoPickSeq = 0;
  const MAX_IMAGES_PER_PRODUCT = 12;

  function detectedFileType(file, imageUpload) {
    const extension = file.name?.toLowerCase().split('.').pop();
    if (imageUpload) {
      if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
      if (extension === 'png') return 'image/png';
      if (extension === 'webp') return 'image/webp';
      if (extension === 'avif') return 'image/avif';
      if (extension === 'heic') return 'image/heic';
      if (extension === 'heif') return 'image/heif';
    }
    if (extension === 'mp4') return 'video/mp4';
    if (extension === 'webm') return 'video/webm';
    if (extension === 'mov') return 'video/quicktime';

    const mime = String(file.type || '').toLowerCase();
    if (imageUpload && mime.startsWith('image/')) {
      return mime === 'image/jpg' || mime === 'image/pjpeg' ? 'image/jpeg' : mime;
    }
    if (!imageUpload && VIDEO_TYPES.includes(mime)) return mime;
    if (!imageUpload && ['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'].includes(mime)) {
      return mime === 'application/octet-stream' ? '' : mime;
    }
    return '';
  }

  const imageProgress = h('progress', { class: 'upload-progress', max: '100', value: '0', hidden: true, 'aria-label': 'تقدم رفع الصور' });
  const imageProgressText = h('span', { class: 'hint', hidden: true });
  const videoProgress = h('progress', { class: 'upload-progress', max: '100', value: '0', hidden: true, 'aria-label': 'تقدم رفع الفيديو' });
  const videoProgressText = h('span', { class: 'hint', hidden: true });
  async function uploadPendingImages(btn, { throwOnError = false, showSuccess = true, refresh = true } = {}) {
    if (uploadingImages || preparingImages || !pendingFiles.length) return;
    if (!editing) {
      showToast('احفظي المنتج أولاً، وستُرفع الصور المختارة تلقائياً', 'error');
      return;
    }
    uploadingImages = true;
    renderImagesSection();
    if (btn) setButtonLoading(btn, true, 'جارٍ الرفع…', 'رفع الصور المختارة');
    imageProgress.hidden = false;
    imageProgressText.hidden = false;
    imageProgress.value = 0;
    imageProgressText.textContent = 'جارٍ رفع الصور: 0٪';
    const files = [...pendingFiles];
    try {
      for (const [index, file] of files.entries()) {
        imageProgressText.textContent = `جارٍ تجهيز الصورة ${index + 1} من ${files.length}…`;
        const compressed = await compressImage(file);
        const direct = await uploadMediaDirect(compressed, 'image', mediaMime(compressed, 'image'), (percent) => {
          imageProgress.value = percent;
          imageProgressText.textContent = `جارٍ رفع الصورة ${index + 1} من ${files.length}: ${percent}٪`;
        });
        let res;
        if (direct.storage === 'rapidfile') {
          imageProgress.value = 100;
          imageProgressText.textContent = `جارٍ حفظ الصورة ${index + 1} من ${files.length}…`;
          res = await withOneRetry(
            () => adminApi(`/api/admin/products/${editing.id}/images`, {
              method: 'POST',
              body: { url: direct.url },
            }),
            isTemporaryError,
          );
        } else {
          if (compressed.size > (direct.limits?.image || MAX_LOCAL_IMAGE_BYTES)) {
            throw new Error('حجم الصورة يتجاوز الحد المسموح (5 ميجابايت)');
          }
          const formData = new FormData();
          formData.append('images', compressed);
          res = await adminUpload(
            `/api/admin/products/${editing.id}/images`,
            formData,
            (percent) => {
              imageProgress.value = percent;
              imageProgressText.textContent = `جارٍ رفع الصورة ${index + 1} من ${files.length}: ${percent}٪`;
            },
          );
        }
        editing = res.product;
        pendingFiles = files.slice(index + 1);
      }
      pendingFiles = [];
      imageInput.value = '';
      if (showSuccess) showToast('تم رفع الصور بنجاح');
      if (refresh) refreshProductsBackdrop();
    } catch (err) {
      if (throwOnError) throw err;
      showToast(err?.message || 'تعذر رفع الصور', 'error');
    } finally {
      uploadingImages = false;
      imageProgress.hidden = true;
      imageProgressText.hidden = true;
      if (btn) setButtonLoading(btn, false, 'جارٍ الرفع…', 'رفع الصور المختارة');
      renderImagesSection();
    }
  }

  async function uploadPendingVideo({ throwOnError = false, showSuccess = true, refresh = true } = {}) {
    if (uploadingVideo || preparingVideo || !pendingVideo) return;
    if (!editing) {
      const error = new Error('احفظي المنتج أولاً، وسيُرفع الفيديو بعد الحفظ');
      if (throwOnError) throw error;
      showToast(error.message, 'error');
      return;
    }

    uploadingVideo = true;
    renderVideoSection();
    videoProgress.hidden = false;
    videoProgressText.hidden = false;
    videoProgress.value = 0;
    videoProgressText.textContent = 'جارٍ رفع الفيديو: 0٪';
    try {
      const file = pendingVideo;
      if (file.size > MAX_VIDEO_BYTES) {
        throw new Error('حجم الفيديو يتجاوز الحد المسموح (50 ميجابايت)');
      }
      const direct = await uploadMediaDirect(file, 'video', mediaMime(file, 'video'), (percent) => {
        videoProgress.value = percent;
        videoProgressText.textContent = `جارٍ رفع الفيديو: ${percent}٪`;
      });
      let res;
      if (direct.storage === 'rapidfile') {
        videoProgress.value = 100;
        videoProgressText.textContent = 'جارٍ حفظ الفيديو…';
        res = await withOneRetry(
          () => adminApi(`/api/admin/products/${editing.id}/video`, {
            method: 'POST',
            body: { url: direct.url, muted: false },
          }),
          isTemporaryError,
        );
      } else {
        if (file.size > (direct.limits?.video || MAX_LOCAL_VIDEO_BYTES)) {
          throw new Error('حجم الفيديو يتجاوز الحد المسموح على هذا الخادم (10 ميجابايت)');
        }
        const formData = new FormData();
        formData.append('video', file);
        formData.append('muted', 'false');
        videoProgressText.textContent = 'جارٍ رفع الفيديو: 0٪';
        res = await adminUpload(
          `/api/admin/products/${editing.id}/video`,
          formData,
          (percent) => {
            videoProgress.value = percent;
            videoProgressText.textContent = `جارٍ رفع الفيديو: ${percent}٪`;
          },
        );
      }
      editing = res.product;
      pendingVideo = null;
      videoInput.value = '';
      if (showSuccess) showToast('تم رفع الفيديو بنجاح');
      if (refresh) refreshProductsBackdrop();
    } catch (err) {
      if (throwOnError) throw err;
      showToast(err?.message || 'تعذر رفع الفيديو', 'error');
    } finally {
      uploadingVideo = false;
      videoProgress.hidden = true;
      videoProgressText.hidden = true;
      renderVideoSection();
    }
  }

  // Keep file inputs mounted in the modal so Android Chrome never drops live File handles.
  const imagesGridWrap = h('div');
  const imagesPendingWrap = h('div');
  const imageInput = h('input', {
    type: 'file',
    accept: `${ALLOWED_IMAGE_TYPES.join(',')},.jpg,.jpeg,.png,.webp,.avif,.heic,.heif`,
    multiple: true,
    'aria-label': 'اختيار صور من الجهاز',
    onchange: async (event) => {
      const seq = ++imagePickSeq;
      const picked = [...(event.target.files || [])];
      if (!picked.length) return;
      if (picked.some((f) => !ALLOWED_IMAGE_TYPES.includes(detectedFileType(f, true)))) {
        showToast('الصور المسموحة: JPEG/JPG, PNG, WebP, AVIF أو HEIC/HEIF فقط', 'error');
        pendingFiles = [];
        imageInput.value = '';
        renderImagesSection();
        return;
      }
      if (picked.some((f) => f.size > MAX_IMAGE_BYTES)) {
        showToast('حجم الصورة يتجاوز الحد المسموح (20 ميجابايت)', 'error');
        pendingFiles = [];
        imageInput.value = '';
        renderImagesSection();
        return;
      }
      if ((editing?.images?.length || 0) + picked.length > MAX_IMAGES_PER_PRODUCT) {
        showToast(`الحد الأقصى ${MAX_IMAGES_PER_PRODUCT} صورة للمنتج الواحد`, 'error');
        pendingFiles = [];
        imageInput.value = '';
        renderImagesSection();
        return;
      }
      preparingImages = true;
      pendingFiles = picked;
      renderImagesSection();
      const copied = await Promise.all(picked.map(rememberPickedFile));
      if (seq !== imagePickSeq) return;
      pendingFiles = copied;
      preparingImages = false;
      renderImagesSection();
    },
  });
  const imageUploadBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      onclick: (event) => uploadPendingImages(event.currentTarget),
    },
    'رفع الصور المختارة',
  );
  const imageClearBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      hidden: true,
      onclick: () => {
        imagePickSeq += 1;
        preparingImages = false;
        pendingFiles = [];
        imageInput.value = '';
        renderImagesSection();
      },
    },
    'مسح الاختيار',
  );
  imagesSection.replaceChildren(
    h('h3', {}, 'صور المنتج'),
    imagesGridWrap,
    imagesPendingWrap,
    h('div', { class: 'upload-row' }, imageInput, imageUploadBtn, imageClearBtn),
    imageProgress,
    imageProgressText,
    h(
      'span',
      { class: 'hint' },
      'JPEG/JPG أو PNG أو WebP أو AVIF أو HEIC/HEIF، حتى 20 ميجابايت للصورة. تُرفع الصورة كما هي دون ضغط في المتصفح.',
    ),
  );

  function renderImagesSection() {
    const images = editing?.images || [];
    imagesGridWrap.replaceChildren(
      images.length
        ? h(
            'div',
            { class: 'image-manager' },
            images.map((img) =>
              h(
                'div',
                { class: 'image-tile' },
                h('img', { src: img.path, alt: '', loading: 'lazy' }),
                h('button', {
                  type: 'button',
                  class: 'image-tile__remove',
                  'aria-label': 'حذف الصورة',
                  title: 'حذف الصورة',
                  html: ICONS.close,
                  onclick: async () => {
                    try {
                      const res = await adminApi(`/api/admin/products/${editing.id}/images/${img.id}`, { method: 'DELETE' });
                      editing = res.product;
                      showToast('تم حذف الصورة');
                      renderImagesSection();
                      refreshProductsBackdrop();
                    } catch (err) {
                      showToast(err?.message || 'تعذر حذف الصورة', 'error');
                    }
                  },
                }),
              ),
            ),
          )
        : h(
            'p',
            { class: 'hint' },
            editing
              ? 'لا توجد صور بعد. اختاري صوراً من جهازك ثم اضغطي «رفع الصور المختارة».'
              : 'اختاري صوراً من جهازك الآن، وستُرفع تلقائياً بعد حفظ المنتج.',
          ),
    );
    imagesPendingWrap.replaceChildren(
      pendingFiles.length
        ? h(
            'p',
            { class: 'hint' },
            preparingImages
              ? `جارٍ تجهيز ${pendingFiles.length} ${pendingFiles.length === 1 ? 'صورة' : 'صور'}…`
              : `تم اختيار ${pendingFiles.length} ${pendingFiles.length === 1 ? 'صورة' : 'صور'}: ${pendingFiles.map((f) => f.name).join('، ')}${
                  editing ? '' : ' — احفظي المنتج لتُرفع تلقائياً.'
                }`,
          )
        : '',
    );
    imageInput.disabled = uploadingImages;
    imageUploadBtn.disabled = uploadingImages || preparingImages || !pendingFiles.length;
    imageUploadBtn.textContent = uploadingImages
      ? 'جارٍ الرفع…'
      : preparingImages
        ? 'جارٍ التجهيز…'
        : 'رفع الصور المختارة';
    imageClearBtn.hidden = !pendingFiles.length || uploadingImages;
    imageClearBtn.disabled = uploadingImages;
  }

  const videoPreviewWrap = h('div');
  const videoPendingWrap = h('div');
  const videoInput = h('input', {
    type: 'file',
    accept: 'video/mp4,video/webm,video/quicktime,.mov',
    'aria-label': 'اختيار فيديو المنتج',
    onchange: async (event) => {
      const seq = ++videoPickSeq;
      const file = event.target.files?.[0];
      if (!file) return;
      if (!VIDEO_TYPES.includes(detectedFileType(file, false))) {
        pendingVideo = null;
        videoInput.value = '';
        showToast('الفيديوهات المسموحة: MP4 أو WebM أو MOV فقط', 'error');
        renderVideoSection();
        return;
      }
      if (file.size > MAX_VIDEO_BYTES) {
        pendingVideo = null;
        videoInput.value = '';
        showToast('حجم الفيديو يتجاوز الحد المسموح (50 ميجابايت)', 'error');
        renderVideoSection();
        return;
      }
      // Keep the live <input> handle for larger videos so mobile RAM is not doubled.
      if (file.size <= 5 * 1024 * 1024) {
        preparingVideo = true;
        pendingVideo = file;
        renderVideoSection();
        const copied = await rememberPickedFile(file);
        if (seq !== videoPickSeq) return;
        pendingVideo = copied;
        preparingVideo = false;
      } else {
        pendingVideo = file;
        preparingVideo = false;
      }
      renderVideoSection();
    },
  });
  const videoUploadBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      onclick: () => uploadPendingVideo(),
    },
    'رفع الفيديو',
  );
  const videoClearBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      hidden: true,
      onclick: () => {
        videoPickSeq += 1;
        preparingVideo = false;
        pendingVideo = null;
        videoInput.value = '';
        renderVideoSection();
      },
    },
    'مسح الاختيار',
  );
  const videoRemoveBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      hidden: true,
      onclick: async () => {
        try {
          const res = await adminApi(`/api/admin/products/${editing.id}/video`, { method: 'DELETE' });
          editing = res.product;
          showToast('تم حذف الفيديو');
          renderVideoSection();
          refreshProductsBackdrop();
        } catch (err) {
          showToast(err?.message || 'تعذر حذف الفيديو', 'error');
        }
      },
    },
    'حذف الفيديو',
  );
  videoSection.replaceChildren(
    h('h3', {}, 'فيديو المنتج'),
    videoPreviewWrap,
    videoInput,
    videoPendingWrap,
    h('div', { class: 'upload-row' }, videoUploadBtn, videoClearBtn, videoRemoveBtn),
    videoProgress,
    videoProgressText,
  );

  function renderVideoSection() {
    const video = editing?.video;
    videoPreviewWrap.replaceChildren(
      video
        ? h('video', {
            class: 'admin-video-preview',
            src: video.path,
            controls: true,
            playsinline: true,
            muted: video.muted,
            preload: 'metadata',
          })
        : h('p', { class: 'hint' }, 'اختياري: أضيفي فيديو للمنتج بصيغة MP4 أو WebM أو MOV، حتى 50 ميجابايت.'),
    );
    videoPendingWrap.replaceChildren(
      pendingVideo
        ? h(
            'span',
            { class: 'hint' },
            preparingVideo
              ? 'جارٍ تجهيز الفيديو…'
              : `الفيديو المحدد: ${pendingVideo.name}${editing ? '' : ' — سيُرفع بعد حفظ المنتج.'}`,
          )
        : '',
    );
    videoInput.disabled = uploadingVideo;
    videoUploadBtn.disabled = uploadingVideo || preparingVideo || !pendingVideo || !editing;
    videoUploadBtn.textContent = uploadingVideo
      ? 'جارٍ رفع الفيديو…'
      : preparingVideo
        ? 'جارٍ التجهيز…'
        : 'رفع الفيديو';
    videoClearBtn.hidden = !pendingVideo || uploadingVideo;
    videoClearBtn.disabled = uploadingVideo;
    videoRemoveBtn.hidden = !video;
    videoRemoveBtn.disabled = uploadingVideo;
  }

  const errorNotice = h('div', { class: 'notice notice--danger', role: 'alert', hidden: true });
  function modalError(msg) {
    errorNotice.replaceChildren(h('span', { html: ICONS.alert }), h('span', {}, msg));
    errorNotice.hidden = false;
    errorNotice.scrollIntoView({ block: 'nearest' });
  }
  function modalClearError() {
    errorNotice.hidden = true;
  }

  let saving = false;
  const saveBtn = h(
    'button',
    { type: 'button', class: 'btn btn-primary' },
    h('span', { class: 'button-spinner', 'aria-hidden': 'true', hidden: true }),
    h('span', { 'data-label': '' }, editing ? 'حفظ التعديلات' : 'إنشاء المنتج'),
  );
  const saveSpinner = saveBtn.querySelector('.button-spinner');

  function collectPayload() {
    const payload = {
      name: nameInput.value.trim(),
      slug: slugInput.value.trim() || null,
      categoryId: Number(categorySelect.value),
      collectionId: collectionSelect.value ? Number(collectionSelect.value) : null,
      description: descriptionInput.value.trim(),
      fabric: fabricInput.value.trim(),
      care: careInput.value.trim(),
      price: Number(priceInput.value),
      salePrice: saleInput.value === '' ? null : Number(saleInput.value),
      isFeatured: featuredCheck.checked,
      isOffer: offerCheck.checked,
      isStory: storyCheck.checked,
      isActive: activeCheck.checked,
      cardMedia: cardMediaSelect.value,
      sizes: variantRows.map((r) => r.sizeIn.value.trim()).filter(Boolean),
    };
    return payload;
  }

  saveBtn.addEventListener('click', async () => {
    modalClearError();
    if (preparingImages || preparingVideo) {
      return modalError('انتظري لحظة حتى يكتمل تجهيز الملف المختار ثم أعيدي المحاولة.');
    }
    const payload = collectPayload();
    if (!payload.name || payload.name.length < 2) return modalError('اسم المنتج قصير جداً');
    if (!Number.isFinite(payload.price) || payload.price < 0) return modalError('أدخلي سعراً صحيحاً');
    if (payload.salePrice != null && !(payload.salePrice < payload.price)) return modalError('سعر التخفيض يجب أن يكون أقل من السعر الأصلي');
    if (payload.isOffer && payload.salePrice == null) return modalError('أدخلي سعر التخفيض قبل تفعيل العروض');
    if (!payload.sizes.length) return modalError('أضيفي مقاساً رقمياً واحداً على الأقل');
    if (payload.sizes.some((size) => !/^\d+(?:\/\d+)*$/.test(size))) {
      return modalError('اكتبي المقاس بالأرقام والفاصل / فقط، مثل 22/57');
    }
    if (new Set(payload.sizes).size !== payload.sizes.length) return modalError('لا يمكن تكرار المقاس نفسه');
    const isNew = !editing;
    let closeAfterSave = false;
    saving = true;
    setButtonLoading(saveBtn, true, 'جارٍ الحفظ…', isNew ? 'إنشاء المنتج' : 'حفظ التعديلات');
    saveSpinner.hidden = false;
    saveBtn.setAttribute('aria-busy', 'true');
    try {
      const res = isNew
        ? await adminApi('/api/admin/products', { method: 'POST', body: payload })
        : await adminApi(`/api/admin/products/${editing.id}`, { method: 'PUT', body: payload });
      editing = res.product;
      saveBtn.querySelector('[data-label]').textContent = 'حفظ التعديلات';
      slugInput.value = editing.slug;
      renderImagesSection();
      if (pendingFiles.length) {
        await uploadPendingImages(null, { throwOnError: true, showSuccess: false, refresh: false });
      }
      if (pendingVideo) {
        await uploadPendingVideo({ throwOnError: true, showSuccess: false, refresh: false });
      }
      closeAfterSave = true;
    } catch (err) {
      modalError(err?.message || 'تعذر حفظ المنتج');
    } finally {
      saving = false;
      setButtonLoading(saveBtn, false, 'جارٍ الحفظ…', editing ? 'حفظ التعديلات' : 'إنشاء المنتج');
      saveSpinner.hidden = true;
      saveBtn.removeAttribute('aria-busy');
    }
    if (closeAfterSave) {
      refreshProductsBackdrop();
      showToast(isNew ? 'تم إنشاء المنتج بنجاح' : 'تم حفظ التعديلات بنجاح');
      modal.close();
    }
  });

  async function refreshProductsBackdrop() {
    try {
      await fetchProductMeta();
      if (state.view === 'products') drawProductsView();
    } catch {
      /* keep modal working even if table refresh fails */
    }
  }

  renderImagesSection();
  renderVideoSection();

  const content = h(
    'div',
    { class: 'stack' },
    errorNotice,
    h(
      'div',
      { class: 'form-grid' },
      field('اسم المنتج', nameInput, { span2: true }),
      field('التصنيف', categorySelect),
      field('المجموعة (الفصل)', collectionSelect),
      field('السعر (بالعملة الحالية)', priceInput, { hint: 'رقم صحيح دون كسور' }),
      field('سعر التخفيض (اختياري)', saleInput, {
        hint: 'اتركيه فارغاً إذا لم يكن هناك تخفيض. يجب إدخال سعر تخفيض لتفعيل العرض.',
      }),
      field('القماش', fabricInput, { span2: true }),
      field('الوصف', descriptionInput, { span2: true }),
      field('العناية بالقماش', careInput, { span2: true }),
      field('الرابط المختصر (Slug)', slugInput, {
        span2: true,
        hint: 'اتركيه فارغاً ليُنشأ تلقائياً. أحرف إنجليزية صغيرة وأرقام وشرطات فقط.',
      }),
    ),
    h(
      'div',
      { class: 'inline-actions' },
      h('label', { class: 'checkbox' }, featuredCheck, 'منتج مميز (يظهر في المجموعة المميزة)'),
      h('label', { class: 'checkbox' }, offerCheck, 'إظهار المنتج في عروض وتخفيضات'),
      h('label', { class: 'checkbox' }, storyCheck, 'صورة المنتج في حكايتنا (يحل محل الاختيار السابق)'),
      h('label', { class: 'checkbox' }, activeCheck, 'ظاهر في المتجر'),
    ),
    variantsSection,
    imagesSectionWrap,
    videoSection,
    h(
      'div',
      { class: 'section-block' },
      h('h3', {}, 'وسائط بطاقة المنتج'),
      field('ما تظهره البطاقة', cardMediaSelect, {
        hint: 'عند وجود صور وفيديو معًا في المنتج تظهر البطاقة الوسائط المختارة هنا. إذا لم توجد صور يظهر الفيديو تلقائيًا، وإذا لم يوجد فيديو تظهر الصورة.',
      }),
    ),
  );

  const modal = openModal({
    title: product ? `تعديل: ${product.name}` : 'إضافة منتج جديد',
    content,
    size: 'lg',
    canClose: () => !saving && !uploadingImages && !uploadingVideo && !preparingImages && !preparingVideo,
    footer: [
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, 'إغلاق'),
      saveBtn,
    ],
  });
  return modal;
}

/* =================== ORDERS =================== */

async function renderOrders() {
  setTitle(VIEW_TITLES.orders);
  const filters = state.orders.filters;

  const searchInput = input({ type: 'search', placeholder: 'ابحثي برقم الطلب أو الاسم أو الهاتف…', value: filters.q, maxlength: '80' });
  const statusSelect = select(
    {},
    [
      { value: '', label: 'كل الحالات', selected: !filters.status },
      ...STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s], selected: filters.status === s })),
    ],
  );
  const fromInput = input({ type: 'date', value: filters.from, 'aria-label': 'من تاريخ' });
  const toInput = input({ type: 'date', value: filters.to, 'aria-label': 'إلى تاريخ' });

  const exportLink = h(
    'a',
    { class: 'btn btn-outline btn-sm', href: '/api/admin/orders/export.csv', download: '' },
    h('span', { html: ICONS.download }),
    'تصدير CSV',
  );

  const tbody = h('tbody', {}, emptyRow(7, 'جارٍ تحميل الطلبات…'));
  const pagination = h('div', { class: 'pagination' });

  function syncExportHref() {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.q) params.set('q', filters.q);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    const qs = params.toString();
    exportLink.href = `/api/admin/orders/export.csv${qs ? `?${qs}` : ''}`;
  }

  const ordersTable = h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table table--orders' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', {}, 'رقم الطلب'),
          h('th', {}, 'التاريخ'),
          h('th', {}, 'العميلة'),
          h('th', {}, 'المدينة'),
          h('th', {}, 'الإجمالي'),
          h('th', {}, 'الحالة'),
          h('th', {}, 'العناصر'),
        ),
      ),
      tbody,
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'view-head' },
      h('p', { class: 'view-head__lead' }, 'حدّثي حالة الطلب بعد الاتفاق مع العميلة عبر واتساب. لا يوجد خصم أو تتبع للمخزون.'),
      h(
        'div',
        { class: 'view-head__actions' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => loadOrders() }, 'تحديث'),
        exportLink,
      ),
    ),
    h(
      'div',
      { class: 'panel' },
      h(
        'div',
        { class: 'toolbar' },
        field('بحث', searchInput),
        field('الحالة', statusSelect, { hint: '' }),
        field('من تاريخ', fromInput),
        field('إلى تاريخ', toInput),
      ),
      ordersTable,
      pagination,
    ),
  );

  state.ordersRefs = { tbody, pagination, syncExportHref };

  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.orders.filters.q = searchInput.value.trim();
      state.orders.page = 1;
      loadOrders();
    }, 320);
  });
  statusSelect.addEventListener('change', () => {
    state.orders.filters.status = statusSelect.value;
    state.orders.page = 1;
    loadOrders();
  });
  fromInput.addEventListener('change', () => {
    state.orders.filters.from = fromInput.value;
    state.orders.page = 1;
    loadOrders();
  });
  toInput.addEventListener('change', () => {
    state.orders.filters.to = toInput.value;
    state.orders.page = 1;
    loadOrders();
  });

  syncExportHref();
  await loadOrders();
}

async function loadOrders() {
  const refs = state.ordersRefs;
  if (!refs) return;
  const { tbody, pagination } = refs;
  const f = state.orders.filters;
  const params = new URLSearchParams();
  if (f.status) params.set('status', f.status);
  if (f.q) params.set('q', f.q);
  if (f.from) params.set('from', f.from);
  if (f.to) params.set('to', f.to);
  if (state.orders.page > 1) params.set('page', String(state.orders.page));
  refs.syncExportHref();

  tbody.replaceChildren(emptyRow(7, 'جارٍ تحميل الطلبات…'));
  try {
    const data = await adminApi(`/api/admin/orders${params.toString() ? `?${params}` : ''}`);
    state.orders.items = data.items;
    state.orders.page = data.page;
    state.orders.totalPages = data.totalPages;
    state.orders.total = data.total;
    drawOrdersRows();
    drawOrdersPagination();
  } catch (err) {
    tbody.replaceChildren(emptyRow(7, err?.message || 'تعذر تحميل الطلبات'));
  }
}

function drawOrdersRows() {
  const refs = state.ordersRefs;
  if (!refs) return;
  const { tbody } = refs;
  const orders = state.orders.items;
  if (!orders.length) {
    tbody.replaceChildren(emptyRow(7, 'لا توجد طلبات مطابقة. ستظهر طلبات العميلات هنا فور وصولها.'));
    return;
  }

  const rows = orders.map((order) => {
    const statusSelect = select(
      { class: 'select status-select', 'aria-label': `حالة الطلب ${order.order_no}` },
      STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s], selected: order.status === s })),
    );
    statusSelect.addEventListener('change', async () => {
      const newStatus = statusSelect.value;
      const prev = order.status;
      statusSelect.disabled = true;
      try {
        const res = await adminApi(`/api/admin/orders/${order.id}/status`, {
          method: 'PATCH',
          body: { status: newStatus },
        });
        Object.assign(order, res.order);
        drawOrdersRows();
        showToast(`تم تحديث حالة الطلب إلى «${STATUS_LABELS[newStatus]}»`);
      } catch (err) {
        statusSelect.value = prev;
        showToast(err?.message || 'تعذر تحديث حالة الطلب', 'error');
      } finally {
        statusSelect.disabled = false;
      }
    });

    const itemsList = h(
      'details',
      {},
      h('summary', { style: { cursor: 'pointer', fontFamily: 'var(--font-heading)', fontSize: '0.8rem', color: 'var(--primary)' } }, `${order.items.length} عنصر`),
      h(
        'ul',
        { class: 'order-items-list', style: { marginBlockStart: '0.4rem' } },
        order.items.map((it) =>
          h(
            'li',
            {},
            h('span', {}, `${it.product_name} (${it.size}) ×${it.qty}`),
            h('span', {}, formatPrice(it.unit_price * it.qty, order.currency)),
          ),
        ),
      ),
    );

    return h(
      'tr',
      {},
      h('td', { class: 'cell-main', dir: 'ltr', style: { textAlign: 'right' } }, order.order_no),
      h('td', {}, formatDate(order.created_at)),
      h(
        'td',
        {},
        h('span', { class: 'cell-main' }, order.customer_name),
        h('span', { class: 'cell-sub', dir: 'ltr' }, order.phone),
      ),
      h(
        'td',
        {},
        h('span', {}, order.city),
        h('span', { class: 'cell-sub' }, order.address.length > 40 ? `${order.address.slice(0, 40)}…` : order.address),
      ),
      h('td', { class: 'cell-main' }, formatPrice(order.total, order.currency)),
      h('td', {}, statusSelect),
      h('td', {}, itemsList),
    );
  });
  tbody.replaceChildren(...rows);
}

function drawOrdersPagination() {
  const refs = state.ordersRefs;
  if (!refs) return;
  const { pagination } = refs;
  const { page, totalPages, total } = state.orders;

  const prevBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      disabled: page <= 1,
      onclick: () => {
        state.orders.page = Math.max(1, page - 1);
        loadOrders();
      },
    },
    'السابق',
  );
  const nextBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      disabled: page >= totalPages,
      onclick: () => {
        state.orders.page = Math.min(totalPages, page + 1);
        loadOrders();
      },
    },
    'التالي',
  );
  pagination.replaceChildren(
    prevBtn,
    h('span', {}, `صفحة ${page} من ${totalPages} • ${total} طلب`),
    nextBtn,
  );
}

/* =================== CATEGORIES =================== */

async function renderCategories() {
  loadingPanel('جارٍ تحميل التصنيفات…');
  try {
    const res = await adminApi('/api/admin/categories');
    state.categories = res.items || [];
  } catch (err) {
    errorPanel(err, renderCategories);
    return;
  }

  const rows = state.categories.map((c) =>
    h(
      'tr',
      {},
      h('td', { class: 'cell-main' }, c.name),
      h('td', { dir: 'ltr', style: { textAlign: 'right' } }, c.slug),
      h('td', {}, String(c.sort)),
      h('td', {}, String(c.product_count ?? 0)),
      h(
        'td',
        {},
        h(
          'div',
          { class: 'cell-actions' },
          h('button', {
            type: 'button',
            class: 'mini-icon-btn',
            'aria-label': `تعديل ${c.name}`,
            title: 'تعديل',
            html: ICONS.edit,
            onclick: () => openCategoryModal(c),
          }),
          h('button', {
            type: 'button',
            class: 'mini-icon-btn mini-icon-btn--danger',
            'aria-label': `حذف ${c.name}`,
            title: 'حذف',
            html: ICONS.trash,
            onclick: async () => {
              const ok = await confirmDialog({
                title: 'حذف التصنيف',
                message: `سيُحذف تصنيف «${c.name}». لا يمكن الحذف إذا كان يحتوي منتجات.`,
                confirmLabel: 'حذف',
                danger: true,
              });
              if (!ok) return;
              try {
                await adminApi(`/api/admin/categories/${c.id}`, { method: 'DELETE' });
                showToast('تم حذف التصنيف');
                renderCategories();
              } catch (err) {
                showToast(err?.message || 'تعذر حذف التصنيف', 'error');
              }
            },
          }),
        ),
      ),
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'view-head' },
      h('p', { class: 'view-head__lead' }, 'التصنيفات تظهر كأزرار تصفية أعلى صفحة المنتجات وفي بطاقات المنتجات.'),
      h(
        'div',
        { class: 'view-head__actions' },
        h(
          'button',
          { type: 'button', class: 'btn btn-primary', onclick: () => openCategoryModal(null) },
          h('span', { html: ICONS.plus }),
          'إضافة تصنيف',
        ),
      ),
    ),
    h(
      'div',
      { class: 'panel panel--flush' },
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'table table--categories' },
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, 'الاسم'), h('th', {}, 'الرابط المختصر'), h('th', {}, 'الترتيب'), h('th', {}, 'عدد المنتجات'), h('th', {}, 'إجراءات')),
          ),
          h('tbody', {}, rows.length ? rows : emptyRow(5, 'لا توجد تصنيفات بعد.')),
        ),
      ),
    ),
  );
}

function openCategoryModal(category) {
  const nameInput = input({ value: category?.name || '', maxlength: '60', placeholder: 'مثال: سهرة' });
  const slugInput = input({ value: category?.slug || '', maxlength: '60', placeholder: 'evening', dir: 'ltr' });
  const sortInput = input({ type: 'number', min: '0', step: '1', value: String(category?.sort ?? 0) });
  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, h('span', { 'data-label': '' }, category ? 'حفظ التعديلات' : 'إضافة'));
  const errorBox = h('div', { class: 'notice notice--danger', role: 'alert', hidden: true });

  const modal = openModal({
    title: category ? `تعديل التصنيف: ${category.name}` : 'إضافة تصنيف',
    content: h(
      'div',
      { class: 'stack' },
      errorBox,
      field('الاسم', nameInput, { hint: 'كما يظهر للعميلات، مثال: سهرة' }),
      field('الرابط المختصر (Slug)', slugInput, { hint: 'أحرف إنجليزية صغيرة وأرقام وشرطات، مثال: evening' }),
      field('ترتيب الظهور', sortInput, { hint: 'الأرقام الأصغر تظهر أولاً' }),
    ),
    footer: [
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, 'إلغاء'),
      saveBtn,
    ],
  });

  saveBtn.addEventListener('click', async () => {
    errorBox.hidden = true;
    const payload = {
      name: nameInput.value.trim(),
      slug: slugInput.value.trim(),
      sort: Number(sortInput.value) || 0,
    };
    setButtonLoading(saveBtn, true, 'جارٍ الحفظ…', category ? 'حفظ التعديلات' : 'إضافة');
    try {
      if (category) await adminApi(`/api/admin/categories/${category.id}`, { method: 'PUT', body: payload });
      else await adminApi('/api/admin/categories', { method: 'POST', body: payload });
      showToast(category ? 'تم حفظ التصنيف' : 'تمت إضافة التصنيف');
      modal.close();
      renderCategories();
    } catch (err) {
      errorBox.replaceChildren(h('span', { html: ICONS.alert }), h('span', {}, err?.message || 'تعذر الحفظ'));
      errorBox.hidden = false;
    } finally {
      setButtonLoading(saveBtn, false, 'جارٍ الحفظ…', category ? 'حفظ التعديلات' : 'إضافة');
    }
  });
}

/* =================== COLLECTIONS =================== */

async function renderCollections() {
  loadingPanel('جارٍ تحميل المجموعات…');
  try {
    const res = await adminApi('/api/admin/collections');
    state.collections = res.items || [];
  } catch (err) {
    errorPanel(err, renderCollections);
    return;
  }

  const rows = state.collections.map((c) =>
    h(
      'tr',
      {},
      h(
        'td',
        {},
        h(
          'span',
          { class: 'table-thumb' },
          c.cover_image ? h('img', { src: c.cover_image, alt: '', loading: 'lazy' }) : h('span', { class: 'muted small' }, '—'),
        ),
      ),
      h('td', { class: 'cell-main' }, c.title),
      h('td', { style: { maxWidth: '320px' } }, h('span', { class: 'cell-sub', style: { fontSize: '0.82rem' } }, c.story ? (c.story.length > 110 ? `${c.story.slice(0, 110)}…` : c.story) : '—')),
      h('td', {}, String(c.sort)),
      h('td', {}, String(c.product_count ?? 0)),
      h(
        'td',
        {},
        h(
          'div',
          { class: 'cell-actions' },
          h('button', {
            type: 'button',
            class: 'mini-icon-btn',
            'aria-label': `تعديل ${c.title}`,
            title: 'تعديل',
            html: ICONS.edit,
            onclick: () => openCollectionModal(c),
          }),
          h('button', {
            type: 'button',
            class: 'mini-icon-btn mini-icon-btn--danger',
            'aria-label': `حذف ${c.title}`,
            title: 'حذف',
            html: ICONS.trash,
            onclick: async () => {
              const ok = await confirmDialog({
                title: 'حذف المجموعة',
                message: `ستُحذف مجموعة «${c.title}» من صفحة المنتجات. المنتجات التابعة لها تبقى في المتجر لكن دون غلاف فصل.`,
                confirmLabel: 'حذف',
                danger: true,
              });
              if (!ok) return;
              try {
                await adminApi(`/api/admin/collections/${c.id}`, { method: 'DELETE' });
                showToast('تم حذف المجموعة');
                renderCollections();
              } catch (err) {
                showToast(err?.message || 'تعذر حذف المجموعة', 'error');
              }
            },
          }),
        ),
      ),
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'view-head' },
      h('p', { class: 'view-head__lead' }, 'كل مجموعة هي «فصل» بعنوان وحكاية قصيرة وصورة غلاف تظهر في صفحة العبايات.'),
      h(
        'div',
        { class: 'view-head__actions' },
        h(
          'button',
          { type: 'button', class: 'btn btn-primary', onclick: () => openCollectionModal(null) },
          h('span', { html: ICONS.plus }),
          'إضافة مجموعة',
        ),
      ),
    ),
    h(
      'div',
      { class: 'panel panel--flush' },
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'table table--collections' },
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, 'الغلاف'), h('th', {}, 'العنوان'), h('th', {}, 'الحكاية'), h('th', {}, 'الترتيب'), h('th', {}, 'عدد المنتجات'), h('th', {}, 'إجراءات')),
          ),
          h('tbody', {}, rows.length ? rows : emptyRow(6, 'لا توجد مجموعات بعد.')),
        ),
      ),
    ),
  );
}

function openCollectionModal(collection) {
  let editing = collection;
  const titleInput = input({ value: collection?.title || '', maxlength: '100', placeholder: 'مثال: أثر الحرير' });
  const storyInput = textarea({ maxlength: '3000', rows: '4', placeholder: 'قصة قصيرة تُقرأ في غلاف الفصل' });
  storyInput.value = collection?.story || '';
  const sortInput = input({ type: 'number', min: '0', step: '1', value: String(collection?.sort ?? 0) });
  const coverInput = input({ value: collection?.cover_image || '', maxlength: '300', placeholder: '/uploads/...', dir: 'ltr' });
  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, h('span', { 'data-label': '' }, collection ? 'حفظ التعديلات' : 'إضافة'));
  const errorBox = h('div', { class: 'notice notice--danger', role: 'alert', hidden: true });

  const coverBlock = h('div', { class: 'section-block' });

  function renderCoverBlock() {
    if (!editing) {
      coverBlock.replaceChildren(
        h('h3', {}, 'صورة الغلاف'),
        h('p', { class: 'hint' }, 'أضيفي المجموعة أولاً، ثم يمكنكِ رفع صورة الغلاف هنا.'),
      );
      return;
    }
    const files = { list: [] };
    coverBlock.replaceChildren(
      h('h3', {}, 'صورة الغلاف'),
      editing.cover_image
        ? h(
            'div',
            { class: 'image-tile', style: { width: '150px', height: '92px', borderRadius: '14px' } },
            h('img', { src: editing.cover_image, alt: 'غلاف المجموعة' }),
          )
        : h('p', { class: 'hint' }, 'لا توجد صورة غلاف بعد.'),
      h(
        'div',
        { class: 'upload-row' },
        h('input', {
          type: 'file',
          accept: `${ALLOWED_IMAGE_TYPES.join(',')},.jpg,.jpeg,.png,.webp,.avif,.heic,.heif`,
          'aria-label': 'اختيار صورة الغلاف',
          onchange: async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const extension = file.name.toLowerCase().split('.').pop();
            const mime = file.type.toLowerCase();
            const normalizedMime = mime === 'image/jpg' || mime === 'image/pjpeg' ? 'image/jpeg' : mime;
            const allowedByExtension = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic', 'heif'].includes(extension);
            if (!ALLOWED_IMAGE_TYPES.includes(normalizedMime) && !allowedByExtension) {
              files.list = [];
              showToast('الصور المسموحة: JPEG/JPG, PNG, WebP, AVIF أو HEIC/HEIF فقط', 'error');
            } else if (file.size > MAX_IMAGE_BYTES) {
              files.list = [];
              showToast('حجم الصورة يتجاوز الحد المسموح (20 ميجابايت)', 'error');
            } else {
              // Keep the bytes now while the browser still has read access to them.
              files.list = [await rememberPickedFile(file)];
            }
          },
        }),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            onclick: async (event) => {
              if (!files.list.length) {
                showToast('اختاري صورة أولاً', 'error');
                return;
              }
              const btn = event.currentTarget;
              setButtonLoading(btn, true, 'جارٍ الرفع…', 'رفع الغلاف');
              try {
                const compressedFile = await compressImage(files.list[0]);
                const direct = await uploadMediaDirect(compressedFile, 'image', mediaMime(compressedFile, 'image'), () => {});
                let res;
                if (direct.storage === 'rapidfile') {
                  res = await adminApi(`/api/admin/collections/${editing.id}/cover`, {
                    method: 'POST',
                    body: { url: direct.url },
                  });
                } else {
                  const formData = new FormData();
                  formData.append('cover', compressedFile);
                  res = await adminApi(`/api/admin/collections/${editing.id}/cover`, { method: 'POST', body: formData });
                }
                editing = res.collection;
                coverInput.value = editing.cover_image || '';
                showToast('تم رفع صورة الغلاف');
                renderCoverBlock();
              } catch (err) {
                showToast(err?.message || 'تعذر رفع الصورة', 'error');
              } finally {
                setButtonLoading(btn, false, 'جارٍ الرفع…', 'رفع الغلاف');
              }
            },
          },
          'رفع الغلاف',
        ),
      ),
      h('span', { class: 'hint' }, 'تُرفع الصورة كما هي دون ضغط في المتصفح (حتى 20 ميجابايت).'),
    );
  }
  renderCoverBlock();

  const modal = openModal({
    title: collection ? `تعديل المجموعة: ${collection.title}` : 'إضافة مجموعة',
    content: h(
      'div',
      { class: 'stack' },
      errorBox,
      field('عنوان المجموعة (الفصل)', titleInput),
      field('الحكاية', storyInput, { hint: 'تظهر داخل غلاف الفصل في صفحة المنتجات' }),
      field('ترتيب الظهور', sortInput),
      field('مسار صورة الغلاف', coverInput, { hint: 'اختياري — يمكنكِ رفعه من الأسفل بعد الحفظ' }),
      coverBlock,
    ),
    size: 'lg',
    footer: [
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, 'إغلاق'),
      saveBtn,
    ],
  });

  saveBtn.addEventListener('click', async () => {
    errorBox.hidden = true;
    const payload = {
      title: titleInput.value.trim(),
      story: storyInput.value.trim(),
      coverImage: coverInput.value.trim() || null,
      sort: Number(sortInput.value) || 0,
    };
    setButtonLoading(saveBtn, true, 'جارٍ الحفظ…', editing ? 'حفظ التعديلات' : 'إضافة');
    try {
      const res = editing
        ? await adminApi(`/api/admin/collections/${editing.id}`, { method: 'PUT', body: payload })
        : await adminApi('/api/admin/collections', { method: 'POST', body: payload });
      editing = res.collection;
      showToast(collection ? 'تم حفظ المجموعة' : 'تمت إضافة المجموعة');
      saveBtn.querySelector('[data-label]').textContent = 'حفظ التعديلات';
      renderCoverBlock();
      renderCollections().catch(() => {});
    } catch (err) {
      errorBox.replaceChildren(h('span', { html: ICONS.alert }), h('span', {}, err?.message || 'تعذر الحفظ'));
      errorBox.hidden = false;
    } finally {
      setButtonLoading(saveBtn, false, 'جارٍ الحفظ…', editing ? 'حفظ التعديلات' : 'إضافة');
    }
  });
}

/* =================== TESTIMONIALS =================== */

async function renderTestimonials() {
  loadingPanel('جارٍ تحميل الآراء…');
  let items;
  try {
    const res = await adminApi('/api/admin/testimonials');
    items = res.items || [];
  } catch (err) {
    errorPanel(err, renderTestimonials);
    return;
  }

  const rows = items.map((t) =>
    h(
      'tr',
      {},
      h('td', { class: 'cell-main' }, t.customer_name),
      h('td', { style: { maxWidth: '420px' } }, t.body),
      h(
        'td',
        {},
        t.is_visible
          ? h('span', { class: 'badge badge--success' }, 'ظاهر')
          : h('span', { class: 'badge' }, 'مخفي'),
      ),
      h(
        'td',
        {},
        h(
          'div',
          { class: 'cell-actions' },
          h('button', {
            type: 'button',
            class: 'mini-icon-btn',
            'aria-label': 'تعديل الرأي',
            title: 'تعديل',
            html: ICONS.edit,
            onclick: () => openTestimonialModal(t),
          }),
          h('button', {
            type: 'button',
            class: 'mini-icon-btn mini-icon-btn--danger',
            'aria-label': 'حذف الرأي',
            title: 'حذف',
            html: ICONS.trash,
            onclick: async () => {
              const ok = await confirmDialog({
                title: 'حذف الرأي',
                message: 'سيُحذف هذا الرأي نهائياً من المتجر. هل تريدين المتابعة؟',
                confirmLabel: 'حذف',
                danger: true,
              });
              if (!ok) return;
              try {
                await adminApi(`/api/admin/testimonials/${t.id}`, { method: 'DELETE' });
                showToast('تم حذف الرأي');
                renderTestimonials();
              } catch (err) {
                showToast(err?.message || 'تعذر حذف الرأي', 'error');
              }
            },
          }),
        ),
      ),
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'view-head' },
      h('p', { class: 'view-head__lead' }, 'الآراء الظاهرة تظهر في قسم «آراء العميلات» بالصفحة الرئيسية.'),
      h(
        'div',
        { class: 'view-head__actions' },
        h(
          'button',
          { type: 'button', class: 'btn btn-primary', onclick: () => openTestimonialModal(null) },
          h('span', { html: ICONS.plus }),
          'إضافة رأي',
        ),
      ),
    ),
    h(
      'div',
      { class: 'panel panel--flush' },
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'table table--testimonials' },
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, 'العميلة'), h('th', {}, 'نص الرأي'), h('th', {}, 'الحالة'), h('th', {}, 'إجراءات')),
          ),
          h('tbody', {}, rows.length ? rows : emptyRow(4, 'لا توجد آراء بعد.')),
        ),
      ),
    ),
  );
}

function openTestimonialModal(testimonial) {
  const nameInput = input({ value: testimonial?.customer_name || '', maxlength: '80', placeholder: 'مثال: أمل — صنعاء' });
  const bodyInput = textarea({ maxlength: '600', rows: '4', placeholder: 'نص رأي العميلة' });
  bodyInput.value = testimonial?.body || '';
  const visibleCheck = h('input', { type: 'checkbox', ...(testimonial && !testimonial.is_visible ? {} : { checked: true }) });
  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, h('span', { 'data-label': '' }, testimonial ? 'حفظ التعديلات' : 'إضافة'));
  const errorBox = h('div', { class: 'notice notice--danger', role: 'alert', hidden: true });

  const modal = openModal({
    title: testimonial ? 'تعديل الرأي' : 'إضافة رأي',
    content: h(
      'div',
      { class: 'stack' },
      errorBox,
      field('اسم العميلة', nameInput, { hint: 'مثال: أمل — صنعاء' }),
      field('نص الرأي', bodyInput),
      h('label', { class: 'checkbox' }, visibleCheck, 'ظاهر في الصفحة الرئيسية'),
    ),
    footer: [
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, 'إلغاء'),
      saveBtn,
    ],
  });

  saveBtn.addEventListener('click', async () => {
    errorBox.hidden = true;
    const payload = {
      customerName: nameInput.value.trim(),
      body: bodyInput.value.trim(),
      isVisible: visibleCheck.checked,
    };
    setButtonLoading(saveBtn, true, 'جارٍ الحفظ…', testimonial ? 'حفظ التعديلات' : 'إضافة');
    try {
      if (testimonial) await adminApi(`/api/admin/testimonials/${testimonial.id}`, { method: 'PUT', body: payload });
      else await adminApi('/api/admin/testimonials', { method: 'POST', body: payload });
      showToast(testimonial ? 'تم حفظ الرأي' : 'تمت إضافة الرأي');
      modal.close();
      renderTestimonials();
    } catch (err) {
      errorBox.replaceChildren(h('span', { html: ICONS.alert }), h('span', {}, err?.message || 'تعذر الحفظ'));
      errorBox.hidden = false;
    } finally {
      setButtonLoading(saveBtn, false, 'جارٍ الحفظ…', testimonial ? 'حفظ التعديلات' : 'إضافة');
    }
  });
}

/* =================== PRODUCT REVIEWS =================== */

function reviewStars(rating) {
  const n = Math.max(0, Math.min(5, Number(rating) || 0));
  return h(
    'span',
    { class: 'review-stars', 'aria-label': `التقييم ${n} من 5`, title: `${n} من 5` },
    '★'.repeat(n) + '☆'.repeat(5 - n),
  );
}

async function renderReviews() {
  loadingPanel('جارٍ تحميل التقييمات…');
  let items;
  try {
    const res = await adminApi('/api/admin/reviews');
    items = res.items || [];
  } catch (err) {
    errorPanel(err, renderReviews);
    return;
  }

  const rows = items.map((r) =>
    h(
      'tr',
      {},
      h('td', { class: 'cell-main' }, r.userName || '—'),
      h('td', {}, r.productName || '—'),
      h('td', {}, reviewStars(r.rating)),
      h('td', { style: { maxWidth: '420px' } }, r.body || '—'),
      h('td', {}, formatDate(r.createdAt)),
      h(
        'td',
        {},
        h(
          'div',
          { class: 'cell-actions' },
          h('button', {
            type: 'button',
            class: 'mini-icon-btn mini-icon-btn--danger',
            'aria-label': 'حذف التقييم',
            title: 'حذف',
            html: ICONS.trash,
            onclick: async () => {
              const ok = await confirmDialog({
                title: 'حذف التقييم',
                message: 'سيُحذف هذا التقييم نهائياً من صفحة العباية. هل تريدين المتابعة؟',
                confirmLabel: 'حذف',
                danger: true,
              });
              if (!ok) return;
              try {
                await adminApi(`/api/admin/reviews/${r.id}`, { method: 'DELETE' });
                showToast('تم حذف التقييم');
                renderReviews();
              } catch (err) {
                showToast(err?.message || 'تعذر حذف التقييم', 'error');
              }
            },
          }),
        ),
      ),
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'view-head' },
      h(
        'p',
        { class: 'view-head__lead' },
        'تقييمات العميلات على العبايات كما تظهر في صفحات المنتجات. الحذف يزيل التقييم من المتجر.',
      ),
    ),
    h(
      'div',
      { class: 'panel panel--flush' },
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'table table--reviews' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              h('th', {}, 'العميلة'),
              h('th', {}, 'العباية'),
              h('th', {}, 'النجوم'),
              h('th', {}, 'التعليق'),
              h('th', {}, 'التاريخ'),
              h('th', {}, 'إجراءات'),
            ),
          ),
          h('tbody', {}, rows.length ? rows : emptyRow(6, 'لا توجد تقييمات بعد.')),
        ),
      ),
    ),
  );
}

/* =================== SETTINGS =================== */

async function renderSettings() {
  loadingPanel('جارٍ تحميل الإعدادات…');
  let settings;
  try {
    const res = await adminApi('/api/admin/settings');
    settings = res.settings;
  } catch (err) {
    errorPanel(err, renderSettings);
    return;
  }
  state.currency = settings.currency || state.currency;

  const whatsappInput = input({ value: settings.whatsapp_number || '', maxlength: '15', dir: 'ltr', inputmode: 'numeric', placeholder: '9677xxxxxxx' });
  const currencyInput = input({ value: settings.currency || '', maxlength: '10', placeholder: 'ر.ي' });
  const kickerInput = input({ value: settings.hero_kicker || '', maxlength: '60' });
  const titleInput = input({ value: settings.hero_title || '', maxlength: '100' });
  const subtitleInput = textarea({ maxlength: '300', rows: '2' });
  subtitleInput.value = settings.hero_subtitle || '';
  const announcementInput = input({ value: settings.announcement || '', maxlength: '160' });

  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, h('span', { 'data-label': '' }, 'حفظ الإعدادات'));

  saveBtn.addEventListener('click', async () => {
    const payload = {
      whatsapp_number: whatsappInput.value.trim(),
      currency: currencyInput.value.trim(),
      hero_kicker: kickerInput.value.trim(),
      hero_title: titleInput.value.trim(),
      hero_subtitle: subtitleInput.value.trim(),
      announcement: announcementInput.value.trim(),
    };
    setButtonLoading(saveBtn, true, 'جارٍ الحفظ…', 'حفظ الإعدادات');
    try {
      const res = await adminApi('/api/admin/settings', { method: 'PUT', body: payload });
      state.currency = res.settings.currency || state.currency;
      showToast('تم حفظ الإعدادات');
    } catch (err) {
      showToast(err?.message || 'تعذر حفظ الإعدادات', 'error');
    } finally {
      setButtonLoading(saveBtn, false, 'جارٍ الحفظ…', 'حفظ الإعدادات');
    }
  });

  const settingsPanel = h(
    'div',
    { class: 'panel' },
    h('div', { class: 'panel__head' }, h('h2', {}, 'إعدادات المتجر')),
    h(
      'div',
      { class: 'form-grid' },
      field('رقم واتساب (بالأرقام الدولية دون +)', whatsappInput, {
        hint: 'مثال لليمن: 9677xxxxxxx. تُرسل الطلبات إلى هذا الرقم.',
      }),
      field('العملة', currencyInput, { hint: 'تظهر بجانب الأسعار وفي رسالة واتساب، مثال: ر.ي' }),
      field('نص الشريط التعريفي', announcementInput, { hint: 'يظهر أعلى الصفحة الرئيسية' }),
      field('العبارة الصغيرة في الهيرو', kickerInput, { span2: true }),
      field('عنوان الهيرو', titleInput, { span2: true }),
      field('النص التعريفي في الهيرو', subtitleInput, { span2: true }),
    ),
    h('div', { class: 'inline-actions', style: { marginBlockStart: '1.1rem' } }, saveBtn),
  );

  const currentPw = input({ type: 'password', autocomplete: 'current-password', maxlength: '200' });
  const newPw = input({ type: 'password', autocomplete: 'new-password', maxlength: '200' });
  const confirmPw = input({ type: 'password', autocomplete: 'new-password', maxlength: '200' });
  const changeBtn = h('button', { type: 'button', class: 'btn btn-outline' }, h('span', { 'data-label': '' }, 'تغيير كلمة المرور'));

  changeBtn.addEventListener('click', async () => {
    if (!currentPw.value || !newPw.value) {
      showToast('أدخلي كلمة المرور الحالية والجديدة', 'error');
      return;
    }
    if (newPw.value.length < 8) {
      showToast('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل', 'error');
      return;
    }
    if (newPw.value !== confirmPw.value) {
      showToast('تأكيد كلمة المرور غير مطابق', 'error');
      return;
    }
    setButtonLoading(changeBtn, true, 'جارٍ التغيير…', 'تغيير كلمة المرور');
    try {
      const res = await adminApi('/api/admin/password', {
        method: 'POST',
        body: { currentPassword: currentPw.value, newPassword: newPw.value },
      });
      if (res?.token) { try { localStorage.setItem('wateen_token', res.token); } catch { /* ignore */ } }
      currentPw.value = '';
      newPw.value = '';
      confirmPw.value = '';
      showToast('تم تغيير كلمة المرور، وأُنهيت الجلسات الأخرى');
    } catch (err) {
      showToast(err?.message || 'تعذر تغيير كلمة المرور', 'error');
    } finally {
      setButtonLoading(changeBtn, false, 'جارٍ التغيير…', 'تغيير كلمة المرور');
    }
  });

  const recoveryInput = input({ type: 'password', autocomplete: 'new-password', maxlength: '200', placeholder: '8 أحرف على الأقل' });
  const recoveryBtn = h('button', { type: 'button', class: 'btn btn-outline' }, h('span', { 'data-label': '' }, 'حفظ رمز الاستعادة'));
  recoveryBtn.addEventListener('click', async () => {
    const code = recoveryInput.value.trim();
    if (code.length < 8) {
      showToast('رمز الاستعادة يجب أن يكون 8 أحرف على الأقل', 'error');
      return;
    }
    setButtonLoading(recoveryBtn, true, 'جارٍ الحفظ…', 'حفظ رمز الاستعادة');
    try {
      await adminApi('/api/admin/recovery-code', { method: 'POST', body: { recoveryCode: code } });
      recoveryInput.value = '';
      showToast('تم حفظ رمز الاستعادة. احفظيه في مكان آمن');
    } catch (err) {
      showToast(err?.message || 'تعذر حفظ رمز الاستعادة', 'error');
    } finally {
      setButtonLoading(recoveryBtn, false, 'جارٍ الحفظ…', 'حفظ رمز الاستعادة');
    }
  });

  const passwordPanel = h(
    'div',
    { class: 'panel' },
    h('div', { class: 'panel__head' }, h('h2', {}, 'تغيير كلمة المرور')),
    h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted small' }, 'استخدمي 8 أحرف على الأقل. عند التغيير تُلغى كل الجلسات الأخرى تلقائياً.'),
      field('كلمة المرور الحالية', currentPw),
      field('كلمة المرور الجديدة', newPw, { hint: '8 أحرف على الأقل' }),
      field('تأكيد كلمة المرور الجديدة', confirmPw),
      h('div', {}, changeBtn),
    ),
    h(
      'div',
      { class: 'stack', style: { marginBlockStart: '1.2rem', paddingBlockStart: '1.2rem', borderBlockStart: '1px solid var(--border)' } },
      h('h2', {}, 'رمز استعادة كلمة المرور'),
      h('p', { class: 'muted small' }, 'إذا نسيت كلمة المرور، اكتب هذا الرمز في صفحة «استعادة كلمة المرور» لتعيين كلمة مرور جديدة. احفظه في مكان آمن خارج الهاتف.'),
      field('رمز الاستعادة الجديد', recoveryInput, { hint: '8 أحرف على الأقل. يمكنك تغييره في أي وقت.' }),
      h('div', {}, recoveryBtn),
      h('a', { class: 'link-btn', href: '/admin/reset-password.html' }, 'فتح صفحة استعادة كلمة المرور'),
    ),
  );

  viewRoot.replaceChildren(
    h(
      'div',
      { class: 'view-head' },
      h('p', { class: 'view-head__lead' }, 'تظهر هذه الإعدادات مباشرة في المتجر: رقم واتساب الطلبات، العملة، ونصوص الهيرو.'),
    ),
    h('div', { class: 'two-col' }, settingsPanel, passwordPanel),
  );
}

/* =================== BOOT =================== */

async function boot() {
  let me;
  try {
    me = await adminApi('/api/admin/me');
  } catch (err) {
    // 401 is handled by adminApi (clears the admin token and opens the login page).
    if (err?.status === 401) return;
    errorPanel(err, boot);
    return;
  }
  state.admin = me.admin;
  document.getElementById('admin-user').textContent = me.admin?.username || '';
  try {
    const res = await adminApi('/api/admin/settings');
    state.currency = res.settings.currency || state.currency;
  } catch {
    /* keep default currency */
  }
  await setView('overview');
}

boot();
