import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/product.css';
import 'photoswipe/style.css';

import PhotoSwipe from 'photoswipe';
import { mountLayout } from '../components/layout.js';
import { api, ApiError } from '../api.js';
import { h, ICONS, formatPrice, formatDate } from '../format.js';
import { createProductCard } from '../components/product-card.js';
import { addToCart } from '../cart.js';
import { isFavorite, toggleFavorite } from '../favorites.js';
import { showToast } from '../toast.js';
import { prefersReducedMotion } from '../theme.js';
import { getAuthUser, loginUrl } from '../auth.js';

mountLayout('product');

const root = document.getElementById('product-root');
const breadcrumbs = document.getElementById('breadcrumbs');
const relatedSection = document.getElementById('related-section');
const relatedGrid = document.getElementById('related-grid');
const slug = new URLSearchParams(window.location.search).get('slug') || '';

/* ---------- Lightbox ---------- */

function loadImageDimensions(src, alt) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ src, width: img.naturalWidth || 1000, height: img.naturalHeight || 1350, alt });
    img.onerror = () => resolve({ src, width: 1000, height: 1350, alt });
    img.src = src;
  });
}

async function openLightbox(images, index, title) {
  try {
    const dataSource = await Promise.all(
      images.map((src, i) => loadImageDimensions(src, `${title} — صورة ${i + 1}`)),
    );
    const pswp = new PhotoSwipe({
      dataSource,
      index,
      pswpModule: PhotoSwipe,
      bgOpacity: 0.92,
      showHideAnimationType: prefersReducedMotion() ? 'none' : 'zoom',
      initialZoomLevel: 'fit',
      secondaryZoomLevel: 1.8,
      maxZoomLevel: 3,
    });
    pswp.init();
  } catch {
    showToast('تعذر فتح معرض الصور', 'error');
  }
}

/* ---------- States ---------- */

function renderSkeleton() {
  root.replaceChildren(
    h(
      'div',
      { class: 'detail-skeleton', 'aria-hidden': 'true' },
      h('div', { class: 'skeleton sk-gallery' }),
      h(
        'div',
        { class: 'sk-info' },
        h('div', { class: 'skeleton sk-line md' }),
        h('div', { class: 'skeleton sk-line lg' }),
        h('div', { class: 'skeleton sk-line md' }),
        h('div', { class: 'skeleton sk-line sm' }),
        h('div', { class: 'skeleton sk-line sm' }),
        h('div', { class: 'skeleton sk-block' }),
      ),
    ),
  );
}

function renderError(message, onRetry) {
  root.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.alert }),
      h('h1', { style: { fontSize: '1.4rem' } }, 'تعذر تحميل تفاصيل العباية'),
      h('p', {}, message || 'حدث خطأ في الاتصال. حاولي مرة أخرى.'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: onRetry }, 'إعادة المحاولة'),
    ),
  );
}

function renderNotFound() {
  root.replaceChildren(
    h(
      'div',
      { class: 'state-box' },
      h('span', { class: 'state-box__icon', html: ICONS.search }),
      h('h1', { style: { fontSize: '1.4rem' } }, 'العباية غير موجودة'),
      h('p', {}, 'ربما حُذفت هذه العباية أو تغيّر رابطها. تصفحي بقية الفصول.'),
      h('a', { class: 'btn btn-primary', href: '/products.html' }, 'العودة إلى العبايات'),
    ),
  );
}

function setBreadcrumb(product) {
  breadcrumbs.replaceChildren(
    h('a', { href: '/index.html' }, 'الرئيسية'),
    h('span', { 'aria-hidden': 'true' }, '/'),
    h('a', { href: '/products.html' }, 'العبايات'),
    h('span', { 'aria-hidden': 'true' }, '/'),
    h('a', { href: `/products.html?category=${encodeURIComponent(product.category.slug)}` }, product.category.name),
    h('span', { 'aria-hidden': 'true' }, '/'),
    h('span', { 'aria-current': 'page' }, product.name),
  );
}

/* ---------- Product view ---------- */

function renderProduct({ product, related, currency, reviews, user }) {
  setBreadcrumb(product);
  document.title = `${product.name} | وتين`;

  const images = product.images?.length ? product.images : ['/favicon.svg'];
  const variants = product.variants || [];
  const findVariant = (color, size) => variants.find((v) => v.color === color && v.size === size);
  const availableSizesFor = (color) =>
    product.sizes.filter((s) => (findVariant(color, s.size)?.stock || 0) > 0);

  const hasSale = product.salePrice != null;
  const finalPrice = hasSale ? product.salePrice : product.price;

  const state = {
    imageIndex: 0,
    color: product.colors.find((c) => c.inStock)?.color || product.colors[0]?.color || '',
    size: '',
    qty: 1,
  };
  const firstAvailable = availableSizesFor(state.color)[0]?.size || '';
  state.size = firstAvailable;

  /* ----- Gallery ----- */
  const mainImg = h('img', {
    src: images[0],
    alt: `عباية ${product.name} — الصورة 1`,
    width: '1000',
    height: '1350',
    decoding: 'async',
  });
  const galleryMain = h(
    'button',
    {
      type: 'button',
      class: 'gallery__main',
      'aria-label': 'تكبير صورة العباية',
    },
    mainImg,
    h('span', { class: 'gallery__zoom-hint' }, h('span', { html: ICONS.zoom }), 'اضغطي للتكبير'),
  );
  galleryMain.addEventListener('click', () => openLightbox(images, state.imageIndex, product.name));

  const thumbs = h(
    'div',
    { class: 'gallery__thumbs', role: 'group', 'aria-label': 'صور العباية' },
    images.map((src, i) =>
      h(
        'button',
        {
          type: 'button',
          class: `gallery__thumb${i === 0 ? ' is-active' : ''}`,
          'aria-label': `عرض الصورة ${i + 1}`,
          'aria-pressed': String(i === 0),
          onclick: () => showImage(i),
        },
        h('img', { src, alt: '', loading: 'lazy', decoding: 'async', width: '150', height: '190' }),
      ),
    ),
  );

  function showImage(i) {
    if (i === state.imageIndex || !images[i]) return;
    state.imageIndex = i;
    galleryMain.classList.add('is-switching');
    mainImg.src = images[i];
    mainImg.alt = `عباية ${product.name} — الصورة ${i + 1}`;
    setTimeout(() => galleryMain.classList.remove('is-switching'), 220);
    thumbs.querySelectorAll('.gallery__thumb').forEach((btn, idx) => {
      btn.classList.toggle('is-active', idx === i);
      btn.setAttribute('aria-pressed', String(idx === i));
    });
  }

  const gallery = h('div', { class: 'gallery' }, galleryMain, images.length > 1 ? thumbs : null);

  /* ----- Info ----- */
  const priceBlock = h(
    'div',
    { class: 'price-block' },
    h('span', { class: `price-now${hasSale ? ' price-now--sale' : ''}` }, formatPrice(finalPrice, currency)),
    hasSale ? h('span', { class: 'price-old' }, formatPrice(product.price, currency)) : null,
    hasSale
      ? h('span', { class: 'save-tag' }, `وفّري ${formatPrice(product.price - product.salePrice, currency)}`)
      : null,
  );

  const stockNote = h('span', { class: 'stock-note' });

  /* Colors */
  const chosenColor = h('span', { class: 'chosen' }, state.color);
  const colorRow = h(
    'div',
    { class: 'option-list', role: 'group', 'aria-label': 'اختيار اللون' },
    product.colors.map((c) => {
      const btn = h(
        'button',
        {
          type: 'button',
          class: 'opt-btn opt-btn--color',
          'aria-pressed': String(c.color === state.color),
          disabled: !c.inStock,
          title: c.inStock ? c.color : `${c.color} — غير متوفر حالياً`,
          onclick: () => {
            if (state.color === c.color) return;
            state.color = c.color;
            const avail = availableSizesFor(state.color);
            if (!avail.some((s) => s.size === state.size)) state.size = avail[0]?.size || '';
            state.qty = 1;
            updateAll();
          },
        },
        h('span', {
          class: 'dot',
          style: { backgroundColor: c.colorHex || 'var(--soft)' },
          'aria-hidden': 'true',
        }),
        c.color,
      );
      return btn;
    }),
  );

  /* Sizes */
  const chosenSize = h('span', { class: 'chosen' }, state.size);
  const sizeError = h('span', { class: 'option-error', hidden: true }, 'هذا اللون غير متوفر حالياً بأي مقاس.');
  const sizeRow = h(
    'div',
    { class: 'option-list', role: 'group', 'aria-label': 'اختيار المقاس' },
    product.sizes.map((s) => {
      const btn = h(
        'button',
        {
          type: 'button',
          class: 'opt-btn',
          'aria-pressed': 'false',
          onclick: () => {
            if (state.size === s.size) return;
            state.size = s.size;
            state.qty = 1;
            updateAll();
          },
        },
        s.size,
      );
      return btn;
    }),
  );

  /* Quantity */
  const qtyInput = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: '1',
    max: '20',
    value: '1',
    'aria-label': 'الكمية',
  });
  const qtyMinus = h('button', { type: 'button', 'aria-label': 'تقليل الكمية', html: ICONS.minus });
  const qtyPlus = h('button', { type: 'button', 'aria-label': 'زيادة الكمية', html: ICONS.plus });
  const qtyBox = h('div', { class: 'qty' }, qtyMinus, qtyInput, qtyPlus);

  /* Add to cart */
  const addBtn = h(
    'button',
    { type: 'button', class: 'btn btn-primary btn-lg' },
    h('span', { html: ICONS.bag }),
    h('span', { class: 'add-label' }, 'أضيفي إلى السلة'),
  );

  /* Favorite + share */
  const favBtn = h('button', {
    type: 'button',
    class: 'btn btn-outline fav-toggle',
    'aria-pressed': String(isFavorite(product.id)),
  });
  const shareBtn = h(
    'button',
    { type: 'button', class: 'btn btn-ghost' },
    h('span', { html: ICONS.share }),
    'مشاركة',
  );

  const actions = h(
    'div',
    { class: 'product-actions' },
    qtyBox,
    addBtn,
  );
  const secondary = h('div', { class: 'product-secondary' }, favBtn, shareBtn);

  /* Accordions */
  const accordions = h(
    'div',
    { class: 'product-accordions' },
    h(
      'details',
      { class: 'accordion', open: true },
      h('summary', {}, 'الوصف'),
      h('div', { class: 'accordion__body' }, product.description || 'عباية من مجموعة وتين بقصة أنيقة وخامة مريحة.'),
    ),
    h(
      'details',
      { class: 'accordion' },
      h('summary', {}, 'القماش'),
      h('div', { class: 'accordion__body' }, product.fabric || 'قماش فاخر منتقى بعناية.'),
    ),
    h(
      'details',
      { class: 'accordion' },
      h('summary', {}, 'العناية بالقماش'),
      h('div', { class: 'accordion__body' }, product.care || 'تنظيف جاف أو غسيل يدوي بماء بارد، وكي على حرارة منخفضة.'),
    ),
    h(
      'details',
      { class: 'accordion' },
      h('summary', {}, 'التوصيل والاستبدال'),
      h(
        'div',
        { class: 'accordion__body' },
        'التوصيل متاح لجميع المدن، والدفع عند الاستلام. يمكنكِ الاستبدال خلال 3 أيام من الاستلام إذا كانت العباية بحالتها الأصلية. يُرجى التواصل معنا عبر واتساب لتنسيق الاستبدال.',
      ),
    ),
  );

  const info = h(
    'div',
    { class: 'product-info' },
    h(
      'a',
      { class: 'product-cat', href: `/products.html?category=${encodeURIComponent(product.category.slug)}` },
      `فصل ${product.category.name}`,
    ),
    h('h1', { class: 'product-title' }, product.name),
    h(
      'div',
      { class: 'product-rating-line', id: 'product-rating-line' },
      (reviews?.summary?.count || product.ratingCount)
        ? [
            starsMarkup(reviews?.summary?.avg ?? product.ratingAvg, { size: 17 }),
            h('strong', {}, Number(reviews?.summary?.avg ?? product.ratingAvg).toFixed(1)),
            h('a', { href: '#reviews' }, `${reviews?.summary?.count ?? product.ratingCount} تقييم`),
          ]
        : h('a', { class: 'product-rating-line__empty', href: '#reviews' }, 'كن أول من يقيّم هذه العباية'),
    ),
    priceBlock,
    product.description
      ? h('p', { class: 'product-short' }, product.description)
      : null,
    stockNote,
    product.colors.length
      ? h(
          'div',
          { class: 'option-group' },
          h('span', { class: 'option-label' }, 'اللون:', chosenColor),
          colorRow,
        )
      : null,
    product.sizes.length
      ? h(
          'div',
          { class: 'option-group' },
          h('span', { class: 'option-label' }, 'المقاس:', chosenSize),
          sizeRow,
          sizeError,
        )
      : null,
    actions,
    secondary,
    h(
      'ul',
      { class: 'trust-list' },
      h('li', {}, h('span', { html: ICONS.truck }), 'توصيل لجميع المدن — الدفع عند الاستلام'),
      h('li', {}, h('span', { html: ICONS.ruler }), 'مقاسات جاهزة من S إلى XL — راجعي دليل المقاسات'),
      h('li', {}, h('span', { html: ICONS.sparkles }), 'استبدال خلال 3 أيام من الاستلام'),
    ),
    accordions,
  );

  root.replaceChildren(h('div', { class: 'product-layout' }, gallery, info));

  /* ----- State sync ----- */

  function currentVariant() {
    return findVariant(state.color, state.size);
  }

  function updateAll() {
    const variant = currentVariant();
    const maxQty = variant ? Math.min(20, Math.max(1, variant.stock)) : 1;
    if (state.qty > maxQty) state.qty = maxQty;
    if (state.qty < 1) state.qty = 1;

    chosenColor.textContent = state.color || '—';
    chosenSize.textContent = state.size || '—';

    colorRow.querySelectorAll('.opt-btn').forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', String(product.colors[idx].color === state.color));
    });

    const availableForColor = availableSizesFor(state.color);
    sizeRow.querySelectorAll('.opt-btn').forEach((btn, idx) => {
      const sizeValue = product.sizes[idx].size;
      btn.disabled = !availableForColor.some((s) => s.size === sizeValue);
      btn.setAttribute('aria-pressed', String(sizeValue === state.size));
    });

    const anySize = availableForColor.length > 0;
    sizeError.hidden = anySize || !product.colors.length;

    qtyInput.value = String(state.qty);
    qtyInput.max = String(maxQty);
    qtyMinus.disabled = state.qty <= 1;
    qtyPlus.disabled = state.qty >= maxQty;

    const available = Boolean(variant && variant.stock > 0) && state.qty <= (variant?.stock || 0);
    addBtn.disabled = !available;
    addBtn.style.display = product.inStock ? '' : 'none';
    addBtn.querySelector('.add-label').textContent = available
      ? 'أضيفي إلى السلة'
      : product.inStock
        ? 'اختاري مقاساً متاحاً'
        : 'نفدت الكمية';

    // Stock note
    stockNote.classList.remove('stock-note--low', 'stock-note--out');
    if (!product.inStock) {
      stockNote.classList.add('stock-note--out');
      stockNote.textContent = 'نفدت الكمية حالياً — تواصلي معنا لمعرفة موعد التوفر';
    } else if (!variant || variant.stock <= 0) {
      stockNote.classList.add('stock-note--out');
      stockNote.textContent = 'هذا المقاس غير متوفر بهذا اللون';
    } else if (variant.stock <= 3) {
      stockNote.classList.add('stock-note--low');
      stockNote.textContent = `متبقٍ ${variant.stock} ${variant.stock === 1 ? 'قطعة' : 'قطع'} فقط من هذا المقاس`;
    } else {
      stockNote.textContent = 'متوفر وجاهز للطلب';
    }
  }

  function updateFavorite() {
    const pressed = isFavorite(product.id);
    favBtn.setAttribute('aria-pressed', String(pressed));
    favBtn.setAttribute('aria-label', pressed ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة');
    favBtn.replaceChildren(
      h('span', { html: ICONS.heart }),
      document.createTextNode(pressed ? 'في المفضلة' : 'أضيفي إلى المفضلة'),
    );
  }

  qtyMinus.addEventListener('click', () => {
    state.qty = Math.max(1, state.qty - 1);
    updateAll();
  });
  qtyPlus.addEventListener('click', () => {
    const variant = currentVariant();
    const maxQty = variant ? Math.min(20, Math.max(1, variant.stock)) : 1;
    state.qty = Math.min(maxQty, state.qty + 1);
    updateAll();
  });
  qtyInput.addEventListener('change', () => {
    const variant = currentVariant();
    const maxQty = variant ? Math.min(20, Math.max(1, variant.stock)) : 1;
    const value = Number.parseInt(qtyInput.value, 10);
    state.qty = Number.isFinite(value) ? Math.min(maxQty, Math.max(1, value)) : 1;
    updateAll();
  });

  addBtn.addEventListener('click', () => {
    const variant = currentVariant();
    if (!variant || variant.stock <= 0) return;
    addToCart(variant.id, state.qty);
    addBtn.classList.remove('is-added');
    void addBtn.offsetWidth;
    addBtn.classList.add('is-added');
    showToast('أُضيفت العباية إلى السلة');
  });

  favBtn.addEventListener('click', () => {
    const added = toggleFavorite(product.id);
    updateFavorite();
    showToast(added ? 'أُضيفت العباية إلى المفضلة' : 'أُزيلت العباية من المفضلة');
  });

  shareBtn.addEventListener('click', async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, text: `عباية ${product.name} من وتين`, url });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('تم نسخ رابط المنتج');
      } else {
        window.prompt('انسخي رابط المنتج:', url);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') showToast('تعذرت المشاركة، حاولي مرة أخرى', 'error');
    }
  });

  updateFavorite();
  updateAll();

  /* ----- Related ----- */
  if (related?.length) {
    relatedGrid.replaceChildren(
      ...related.map((item) => createProductCard(item, { currency })),
    );
    relatedSection.hidden = false;
  }

  /* ----- Reviews ----- */
  root.appendChild(buildReviewsSection(product, reviews || { items: [], summary: { count: 0, avg: 0 }, myReview: null }, user));
}

/* ---------- Reviews ---------- */

function starsMarkup(rating, { size = 16 } = {}) {
  const rounded = Math.round(Number(rating) || 0);
  return h(
    'span',
    { class: 'stars', style: { '--star-size': `${size}px` }, 'aria-hidden': 'true' },
    Array.from({ length: 5 }, (_, i) =>
      h('span', { class: `star${i < rounded ? ' is-filled' : ''}`, html: i < rounded ? ICONS.starFill : ICONS.star }),
    ),
  );
}

function buildReviewItem(review) {
  const initial = (review.userName || '؟').trim().charAt(0);
  return h(
    'li',
    { class: 'review-item' },
    h(
      'div',
      { class: 'review-item__head' },
      h('span', { class: 'review-item__avatar', 'aria-hidden': 'true' }, initial),
      h(
        'div',
        { class: 'review-item__who' },
        h('strong', {}, review.userName),
        h('span', {}, formatDate(review.createdAt)),
      ),
      starsMarkup(review.rating, { size: 15 }),
    ),
    review.body ? h('p', { class: 'review-item__body' }, review.body) : null,
  );
}

function buildReviewsSection(product, data, user, mount) {
  const summary = data.summary || { count: 0, avg: 0 };
  const items = data.items || [];
  const reload = async () => {
    try {
      const fresh = await api(`/api/products/${encodeURIComponent(product.slug)}/reviews`);
      const section = buildReviewsSection(product, fresh, user, mount);
      current.replaceWith(section);
    } catch {
      showToast('تعذر تحديث التقييمات', 'error');
    }
  };

  /* Review form / prompts */
  let sideContent;
  if (!user) {
    const next = `/product.html?slug=${encodeURIComponent(product.slug)}`;
    sideContent = h(
      'div',
      { class: 'review-cta' },
      h('span', { class: 'review-cta__icon', html: ICONS.user }),
      h('h3', {}, 'شاركي رأيك في العباية'),
      h('p', {}, 'التقييم متاح لحسابات العميلات. سجّل الدخول أو أنشئ حساباً لتقييم المنتج مرة واحدة.'),
      h('a', { class: 'btn btn-primary btn-block', href: loginUrl(next) }, 'تسجيل الدخول لتقييم المنتج'),
      h('a', { class: 'btn btn-outline btn-block', href: loginUrl(next, 'register') }, 'إنشاء حساب جديد'),
    );
  } else if (user.type === 'admin') {
    sideContent = h(
      'div',
      { class: 'review-cta' },
      h('span', { class: 'review-cta__icon', html: ICONS.shield }),
      h('h3', {}, 'أنت مسجّل كمدير'),
      h('p', {}, 'التقييمات متاحة لحسابات العميلات فقط، حتى تكون الآراء حقيقية من المشتريات.'),
    );
  } else if (data.myReview) {
    sideContent = h(
      'div',
      { class: 'review-cta review-cta--done' },
      h('span', { class: 'review-cta__icon', html: ICONS.check }),
      h('h3', {}, 'شكراً لتقييمك'),
      h('p', {}, `لقد قيّمت هذه العباية بـ ${data.myReview.rating} من 5. يمكنك تقييم كل منتج مرة واحدة فقط.`),
      h('div', { class: 'review-cta__stars' }, starsMarkup(data.myReview.rating, { size: 22 })),
    );
  } else {
    let rating = 0;
    const errorEl = h('span', { class: 'field-error', role: 'alert' });
    const textarea = h('textarea', {
      class: 'textarea',
      id: 'review-body',
      rows: '4',
      maxlength: '600',
      placeholder: 'اكتبي تجربتك مع القماش والمقاس والتطريز… (اختياري)',
      'aria-label': 'نص التقييم',
    });
    const submitBtn = h('button', { type: 'submit', class: 'btn btn-primary btn-block' }, 'إرسال التقييم');
    const starButtons = [1, 2, 3, 4, 5].map((value) =>
      h(
        'button',
        {
          type: 'button',
          class: 'star-pick',
          'aria-label': `تقييم ${value} من 5`,
          'aria-pressed': 'false',
          'data-value': String(value),
          html: ICONS.star,
        },
      ),
    );
    const starWrap = h(
      'div',
      { class: 'star-picker', role: 'group', 'aria-label': 'اختر التقييم من 1 إلى 5' },
      starButtons,
      h('span', { class: 'star-picker__label' }, 'اختر التقييم'),
    );
    function paintStars(value) {
      starButtons.forEach((btn, idx) => {
        const on = idx < value;
        btn.classList.toggle('is-on', on);
        btn.innerHTML = on ? ICONS.starFill : ICONS.star;
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.value) === value));
      });
      starWrap.querySelector('.star-picker__label').textContent =
        value > 0 ? `${value} من 5` : 'اختر التقييم';
    }
    starButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        rating = Number(btn.dataset.value);
        paintStars(rating);
        errorEl.textContent = '';
      });
    });

    const form = h(
      'form',
      { class: 'review-form', novalidate: true },
      h('h3', {}, 'قيّمي هذه العباية'),
      h('p', { class: 'review-form__lead' }, `مرحباً ${user.name}، رأيك يساعد غيرك على الاختيار.`),
      starWrap,
      h('div', { class: 'field' }, h('label', { for: 'review-body' }, 'تعليقك (اختياري)'), textarea),
      errorEl,
      submitBtn,
    );
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!rating) {
        errorEl.textContent = 'اختر التقييم أولاً (من 1 إلى 5 نجوم)';
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = 'جارٍ الإرسال…';
      try {
        const res = await api(`/api/products/${encodeURIComponent(product.slug)}/reviews`, {
          method: 'POST',
          body: { rating, body: textarea.value.trim() },
        });
        showToast('تم إرسال تقييمك، شكراً لك');
        current.replaceWith(buildReviewsSection(product, res, user, mount));
        // Refresh related cards rating summary on the page
        updateRatingBadge(res.summary);
      } catch (err) {
        errorEl.textContent = err?.message || 'تعذر إرسال التقييم';
        if (err?.code === 'ALREADY_REVIEWED') reload();
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'إرسال التقييم';
      }
    });
    sideContent = form;
  }

  /* Rating summary near the title */
  const summaryBox = h(
    'div',
    { class: 'reviews-summary' },
    h('span', { class: 'reviews-summary__avg' }, summary.count ? summary.avg.toFixed(1) : '—'),
    h(
      'div',
      { class: 'reviews-summary__meta' },
      starsMarkup(summary.count ? summary.avg : 0, { size: 20 }),
      h('span', {}, summary.count ? `${summary.count} ${summary.count === 1 ? 'تقييم' : 'تقييمات'} من العميلات` : 'لا توجد تقييمات بعد'),
    ),
  );

  const listEl = items.length
    ? h('ul', { class: 'reviews-list' }, items.map(buildReviewItem))
    : h(
        'div',
        { class: 'reviews-empty' },
        h('span', { class: 'reviews-empty__icon', html: ICONS.star }),
        h('p', {}, 'لم يقم أحد بتقييم هذه العباية بعد. كن أول من يشارك رأيه!'),
      );

  const current = h(
    'section',
    { class: 'reviews-section', id: 'reviews', 'aria-labelledby': 'reviews-title' },
    h(
      'div',
      { class: 'reviews-head' },
      h(
        'div',
        {},
        h('span', { class: 'eyebrow' }, 'آراء حقيقية'),
        h('h2', { class: 'section-title', id: 'reviews-title' }, 'تقييمات العميلات'),
      ),
      summaryBox,
    ),
    h('div', { class: 'reviews-layout' }, h('div', { class: 'reviews-main' }, listEl), h('aside', { class: 'review-side' }, sideContent)),
  );
  return current;
}

/** Keeps the star line under the product title in sync after a new review. */
function updateRatingBadge(summary) {
  const badge = document.getElementById('product-rating-line');
  if (!badge) return;
  badge.replaceChildren(
    starsMarkup(summary.avg, { size: 17 }),
    h('strong', {}, summary.avg.toFixed(1)),
    h('a', { href: '#reviews' }, `${summary.count} ${summary.count === 1 ? 'تقييم' : 'تقييمات'}`),
  );
}

/* ---------- Boot ---------- */

async function load() {
  if (!slug) {
    renderNotFound();
    return;
  }
  renderSkeleton();
  try {
    const [detail, settings, reviews, user] = await Promise.all([
      api(`/api/products/${encodeURIComponent(slug)}`),
      api('/api/settings/public').catch(() => ({ currency: 'ر.ي' })),
      api(`/api/products/${encodeURIComponent(slug)}/reviews`).catch(() => ({ items: [], summary: { count: 0, avg: 0 }, myReview: null })),
      getAuthUser(),
    ]);
    renderProduct({
      product: detail.product,
      related: detail.related || [],
      currency: settings.currency || 'ر.ي',
      reviews,
      user,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      renderNotFound();
      return;
    }
    renderError(err?.message, () => load());
  }
}

load();
