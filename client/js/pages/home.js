import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/home.css';
import 'swiper/css';
import 'swiper/css/pagination';

import Swiper from 'swiper';
import { Navigation, Pagination } from 'swiper/modules';
import { mountLayout } from '../components/layout.js';
import { api, fetchAllProducts } from '../api.js';
import { h, ICONS } from '../format.js';
import { createProductCard } from '../components/product-card.js';
import { prefersReducedMotion } from '../theme.js';

mountLayout('home');

const state = { currency: 'ر.ي' };

/* ---------- Hero text from settings ---------- */

function applySettings(settings) {
  if (!settings) return;
  state.currency = settings.currency || state.currency;
  const storyImage = document.querySelector('[data-story-image]');
  if (storyImage && settings.storyProduct?.image) {
    storyImage.src = settings.storyProduct.image;
    storyImage.alt = `عباية ${settings.storyProduct.name} من متجر وتين`;
  }
  const map = {
    '[data-hero-kicker]': settings.heroKicker,
    '[data-hero-title]': settings.heroTitle,
    '[data-hero-subtitle]': settings.heroSubtitle,
  };
  for (const [selector, value] of Object.entries(map)) {
    const node = document.querySelector(selector);
    if (node && value) node.textContent = value;
  }
}

/* ---------- Featured slider ---------- */

let featuredSwiper = null;

async function initFeatured() {
  const wrapper = document.getElementById('featured-wrapper');
  const swiperEl = document.getElementById('featured-swiper');
  const stage = document.getElementById('featured-stage');
  if (!wrapper || !swiperEl) return;

  try {
    const items = await fetchAllProducts({ featured: true });
    if (!items.length) {
      stage.replaceChildren(
        h('div', { class: 'featured__error' }, h('p', {}, 'لا توجد منتجات مميزة حالياً.')),
      );
      return;
    }
    wrapper.replaceChildren(
      ...items.map((product) =>
        h('div', { class: 'swiper-slide' }, createProductCard(product, { currency: state.currency })),
      ),
    );
    if (featuredSwiper) featuredSwiper.destroy(true, true);
    featuredSwiper = new Swiper(swiperEl, {
      modules: [Navigation, Pagination],
      slidesPerView: 2.05,
      spaceBetween: 12,
      watchOverflow: true,
      navigation: { nextEl: '#featured-next', prevEl: '#featured-prev' },
      pagination: { el: '.featured__pagination', clickable: true },
      breakpoints: {
        560: { slidesPerView: 2.2, spaceBetween: 16 },
        700: { slidesPerView: 2.5, spaceBetween: 18 },
        900: { slidesPerView: 3, spaceBetween: 22 },
        1200: { slidesPerView: 4, spaceBetween: 24 },
      },
    });
    if (window.__refreshMotion) window.__refreshMotion();
  } catch (err) {
    stage.replaceChildren(
      h(
        'div',
        { class: 'featured__error' },
        h('p', {}, err?.message || 'تعذر تحميل المجموعة المميزة'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            onclick: () => {
              stage.replaceChildren();
              initFeatured();
            },
          },
          'إعادة المحاولة',
        ),
      ),
    );
  }
}

/* ---------- Testimonials ---------- */

function createTestimonialCard(item) {
  const name = item.customerName || 'عميلة';
  const initial = name.trim().charAt(0) || 'و';
  const stars = Array.from({ length: 5 }, () =>
    h('span', {
      html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/></svg>',
    }),
  );
  return h(
    'article',
    { class: 'testimonial' },
    h('span', { class: 'testimonial__quote', html: ICONS.quote }),
    h('p', { class: 'testimonial__body' }, item.body),
    h(
      'footer',
      { class: 'testimonial__footer' },
      h('span', { class: 'testimonial__avatar', 'aria-hidden': 'true' }, initial),
      h('span', { class: 'testimonial__name' }, name),
      h('span', { class: 'testimonial__stars', 'aria-label': 'تقييم 5 من 5' }, stars),
    ),
  );
}

async function initTestimonials() {
  const section = document.getElementById('testimonials');
  const grid = document.getElementById('testimonials-grid');
  if (!section || !grid) return;
  try {
    const data = await api('/api/testimonials');
    if (!data.items?.length) return;
    grid.replaceChildren(...data.items.map(createTestimonialCard));
    section.hidden = false;
    if (window.__refreshMotion) window.__refreshMotion();
  } catch {
    /* testimonials are optional; keep the section hidden */
  }
}

/* ---------- Motion (GSAP + Lenis) ---------- */

async function initMotion() {
  if (prefersReducedMotion()) return;
  try {
    const [{ gsap }, { ScrollTrigger }, splitModule, { default: Lenis }] = await Promise.all([
      import('gsap'),
      import('gsap/ScrollTrigger'),
      import('gsap/SplitText'),
      import('lenis'),
    ]);
    const SplitText = splitModule.SplitText || splitModule.default;
    gsap.registerPlugin(ScrollTrigger, SplitText);

    const lenis = new Lenis({ duration: 1.05, smoothWheel: true, wheelMultiplier: 0.95 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);

    // Anchor links scroll smoothly with Lenis
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href');
        if (!href || href.length < 2) return;
        const target = document.querySelector(href);
        if (!target) return;
        event.preventDefault();
        lenis.scrollTo(target, { offset: -72, duration: 1.1 });
      });
    });

    // Hero intro
    const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.75 } });
    tl.from('.hero__kicker', { y: 18, opacity: 0 })
      .from('.hero__brand', { y: 34, opacity: 0, duration: 0.65 }, '-=0.4')
      .from('.hero__title', { y: 22, opacity: 0 }, '-=0.4')
      .from('.hero__divider', { scaleX: 0, opacity: 0, transformOrigin: 'right center' }, '-=0.4')
      .from('.hero__subtitle', { y: 16, opacity: 0 }, '-=0.45')
      .from('.hero__actions > *', { y: 14, opacity: 0, stagger: 0.09 }, '-=0.45')
      .from('.hero__scroll', { opacity: 0, duration: 0.5 }, '-=0.2');

    // Story title: split by words only (Arabic letters stay connected)
    const storyTitle = document.getElementById('story-title');
    if (storyTitle) {
      const split = SplitText.create(storyTitle, { type: 'words' });
      gsap.from(split.words, {
        y: 26,
        opacity: 0,
        duration: 0.65,
        stagger: 0.07,
        ease: 'power2.out',
        scrollTrigger: { trigger: storyTitle, start: 'top 86%', once: true },
      });
    }

    gsap.from('.story__frame', {
      scale: 0.93,
      opacity: 0.35,
      duration: 1.15,
      ease: 'power2.out',
      scrollTrigger: { trigger: '.story__media', start: 'top 82%', once: true },
    });
    gsap.from('.story__medallion', {
      scale: 0.7,
      opacity: 0,
      duration: 0.7,
      ease: 'back.out(1.6)',
      scrollTrigger: { trigger: '.story__media', start: 'top 62%', once: true },
    });

    // Generic scroll reveals (skip hidden elements so they never get stuck invisible)
    const revealElements = gsap.utils.toArray('[data-reveal]').filter(
      (el) => el.offsetParent !== null && !el.closest('.story__content'),
    );
    revealElements.forEach((el) => {
      gsap.from(el, {
        y: 26,
        opacity: 0,
        duration: 0.7,
        ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 90%', once: true },
      });
    });

    window.__refreshMotion = () => ScrollTrigger.refresh();
    setTimeout(() => ScrollTrigger.refresh(), 800);
  } catch (err) {
    console.warn('Motion setup skipped:', err);
  }
}

/* ---------- 3D hero (loaded after content) ---------- */

function initThree() {
  if (prefersReducedMotion()) return;
  // Save data on weak mobile connections: keep the light static hero image instead of the 3D scene.
  const conn = navigator.connection;
  if (conn && (conn.saveData || /^(slow-2g|2g|3g)$/.test(conn.effectiveType || ''))) return;
  const canvas = document.getElementById('hero-canvas');
  if (!canvas) return;
  try {
    const probe = document.createElement('canvas');
    const supported = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!supported) return;
  } catch {
    return;
  }
  import('../three/hero.js')
    .then(({ initHero }) => initHero(canvas))
    .then(() => {
      document.getElementById('hero')?.classList.add('is-live');
    })
    .catch((err) => {
      console.warn('3D hero unavailable, using static fallback:', err?.message || err);
    });
}

/* ---------- Boot ---------- */

async function boot() {
  api('/api/settings/public')
    .then(applySettings)
    .catch(() => {})
    .finally(() => {
      initFeatured();
    });
  initTestimonials();
  initMotion();

  const startThree = () => initThree();
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(startThree, { timeout: 1800 });
  } else {
    setTimeout(startThree, 700);
  }
}

boot();
