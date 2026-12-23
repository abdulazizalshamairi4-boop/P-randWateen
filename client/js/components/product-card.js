import { h, ICONS, formatPrice } from '../format.js';
import { isFavorite, toggleFavorite } from '../favorites.js';
import { showToast } from '../toast.js';
import { prefersReducedMotion } from '../theme.js';

const BADGE_LABELS = { soldout: 'نفد' };

/** Offers are shown only in the category named «عروض». */
export function isOffersCategory(category) {
  const name = String(category?.name || '').trim();
  const slug = String(category?.slug || '').trim().toLowerCase();
  return name === 'عروض' || ['offers', 'orood', 'offer', 'sales'].includes(slug);
}

const TILT_MAX = 8;

/** Adds a light 3D tilt (max 8deg) for fine pointers only. */
export function attachTilt(card) {
  if (prefersReducedMotion()) return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (!fine.matches) return;

  let frame = null;
  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = null;
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    card.style.setProperty('--ty', '0px');
  };
  card.addEventListener('pointermove', (event) => {
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const ry = (px * 2 * TILT_MAX).toFixed(2);
      const rx = (-py * 2 * TILT_MAX).toFixed(2);
      card.style.setProperty('--rx', `${rx}deg`);
      card.style.setProperty('--ry', `${ry}deg`);
      card.style.setProperty('--ty', '-4px');
    });
  });
  card.addEventListener('pointerleave', reset);
  card.addEventListener('pointercancel', reset);
  card.addEventListener('blur', reset, true);
}

export function createProductCard(product, { currency = 'ر.ي', showFavorite = true } = {}) {
  const href = `/product.html?slug=${encodeURIComponent(product.slug)}`;
  const images = product.images || [];
  const front = images[0] || '/favicon.svg';
  const back = images[1] || front;
  const soldOut = !product.inStock;
  const hasSale = product.salePrice != null;
  const finalPrice = hasSale ? product.salePrice : product.price;
  const showSaleTag = hasSale && isOffersCategory(product.category);
  const salePercent =
    showSaleTag && product.price > 0 ? Math.round((1 - product.salePrice / product.price) * 100) : 0;
  const soldOutBadge = product.badge === 'soldout';

  const media = h(
    'a',
    { class: 'product-media', href, 'aria-label': product.name, tabindex: '-1' },
    h('img', {
      class: 'img-front',
      src: front,
      alt: `عباية ${product.name}`,
      loading: 'lazy',
      decoding: 'async',
      width: '600',
      height: '800',
    }),
    images[1]
      ? h('img', {
          class: 'img-back',
          src: back,
          alt: '',
          'aria-hidden': 'true',
          loading: 'lazy',
          decoding: 'async',
          width: '600',
          height: '800',
        })
      : null,
  );

  let favBtn = null;
  if (showFavorite) {
    const pressed = isFavorite(product.id);
    favBtn = h('button', {
      type: 'button',
      class: 'fav-btn',
      'aria-pressed': String(pressed),
      'aria-label': pressed ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`,
      html: ICONS.heart,
    });
    favBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const added = toggleFavorite(product.id);
      favBtn.setAttribute('aria-pressed', String(added));
      favBtn.setAttribute(
        'aria-label',
        added ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`,
      );
      favBtn.classList.remove('is-pulsing');
      // restart the pulse animation
      void favBtn.offsetWidth;
      favBtn.classList.add('is-pulsing');
      showToast(added ? 'أُضيفت العباية إلى المفضلة' : 'أُزيلت العباية من المفضلة');
    });
  }

  const swatches =
    product.colors?.length > 0
      ? h(
          'div',
          { class: 'swatches', 'aria-hidden': 'true' },
          product.colors.slice(0, 5).map((c) =>
            h('span', {
              class: 'swatch-dot',
              style: { backgroundColor: c.colorHex || 'var(--soft)' },
              title: c.color,
            }),
          ),
        )
      : null;

  const card = h(
    'article',
    {
      class: `product-card${soldOut ? ' product-card--soldout' : ''}`,
      dataset: { productId: String(product.id) },
    },
    media,
    showSaleTag
      ? h(
          'span',
          { class: 'product-discount', 'aria-label': 'خصم', title: 'عرض خاص' },
          salePercent > 0 ? `خصم ${salePercent}%` : 'خصم',
        )
      : null,
    soldOutBadge ? h('span', { class: 'product-badge product-badge--soldout' }, BADGE_LABELS.soldout) : null,
    favBtn,
    h(
      'div',
      { class: 'product-info' },
      h('a', { class: 'product-name', href }, product.name),
      product.ratingCount > 0
        ? h(
            'div',
            { class: 'card-rating', 'aria-label': `التقييم ${product.ratingAvg} من 5` },
            h('span', { class: 'card-rating__star', html: ICONS.starFill }),
            h('span', { class: 'card-rating__avg' }, Number(product.ratingAvg).toFixed(1)),
            h('span', { class: 'card-rating__count' }, `(${product.ratingCount})`),
          )
        : null,
      h(
        'div',
        { class: 'price-row' },
        h('span', { class: `price-now${hasSale ? ' price-now--sale' : ''}` }, formatPrice(finalPrice, currency)),
        hasSale ? h('span', { class: 'price-old' }, formatPrice(product.price, currency)) : null,
      ),
      swatches,
    ),
  );

  attachTilt(card);
  return card;
}

export function createSkeletonCard() {
  return h(
    'div',
    { class: 'skeleton-card', 'aria-hidden': 'true' },
    h('div', { class: 'skeleton sk-media' }),
    h('div', { class: 'skeleton sk-line' }),
    h('div', { class: 'skeleton sk-line short' }),
  );
}

export function renderSkeletons(container, count = 8) {
  container.replaceChildren(...Array.from({ length: count }, () => createSkeletonCard()));
}
