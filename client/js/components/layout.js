import { h, ICONS, embroideryDivider } from '../format.js';
import { initThemeToggles } from '../theme.js';
import { getFavoritesCount } from '../favorites.js';
import { getCartCount } from '../cart.js';
import { api } from '../api.js';
import { getAuthUser, logout, loginUrl, currentPath } from '../auth.js';
import { showToast } from '../toast.js';

const NAV_LINKS = [
  { key: 'home', label: 'الرئيسية', href: '/index.html', icon: 'home' },
  { key: 'products', label: 'العبايات', href: '/products.html', icon: 'grid' },
  { key: 'favorites', label: 'المفضلة', href: '/favorites.html', icon: 'heart' },
  { key: 'checkout', label: 'السلة', href: '/checkout.html', icon: 'bag' },
];

const TAB_LINKS = [
  { key: 'home', label: 'الرئيسية', href: '/index.html', icon: 'home' },
  { key: 'products', label: 'العبايات', href: '/products.html', icon: 'grid' },
  { key: 'favorites', label: 'المفضلة', href: '/favorites.html', icon: 'heart', badge: 'fav' },
  { key: 'checkout', label: 'السلة', href: '/checkout.html', icon: 'bag', badge: 'cart' },
  { key: 'account', label: 'حسابي', href: '/account.html', icon: 'user' },
];

/* ---------- Instant page skeleton shown the moment a tab is pressed ---------- */

let navSkeleton = null;

function skeletonCard() {
  return h(
    'div',
    { class: 'skeleton-card' },
    h('div', { class: 'skeleton sk-media' }),
    h('div', { class: 'skeleton sk-line' }),
    h('div', { class: 'skeleton sk-line short' }),
  );
}

function skeletonGrid() {
  return h('div', { class: 'nav-skeleton__grid' }, Array.from({ length: 4 }, () => skeletonCard()));
}

function skeletonFeatured() {
  return h(
    'div',
    { class: 'nav-skeleton__featured' },
    Array.from({ length: 3 }, () =>
      h(
        'div',
        { class: 'nav-skeleton__slide' },
        h('div', { class: 'skeleton nav-skeleton__slide-img' }),
        h('div', { class: 'skeleton nav-skeleton__slide-line' }),
      ),
    ),
  );
}

function skeletonDetail() {
  return h(
    'div',
    { class: 'nav-skeleton__detail' },
    h('div', { class: 'skeleton nav-skeleton__gallery' }),
    h(
      'div',
      { class: 'nav-skeleton__info' },
      h('div', { class: 'skeleton nav-skeleton__ln nav-skeleton__ln--md' }),
      h('div', { class: 'skeleton nav-skeleton__ln nav-skeleton__ln--lg' }),
      h('div', { class: 'skeleton nav-skeleton__ln nav-skeleton__ln--md' }),
      h('div', { class: 'skeleton nav-skeleton__ln nav-skeleton__ln--sm' }),
      h('div', { class: 'skeleton nav-skeleton__ln nav-skeleton__ln--sm' }),
      h('div', { class: 'skeleton nav-skeleton__btn' }),
    ),
  );
}

function skeletonKindFor(pathname) {
  if (pathname === '/products.html') return 'chapter';
  if (pathname === '/' || pathname === '/index.html') return 'home';
  if (pathname === '/favorites.html') return 'grid';
  if (pathname === '/product.html') return 'product';
  return 'panel';
}

function makeNavSkeleton(kind) {
  if (kind === 'panel') {
    return h(
      'div',
      { class: 'nav-skeleton__panels' },
      h('div', { class: 'skeleton nav-skeleton__panel' }),
      h('div', { class: 'skeleton nav-skeleton__panel' }),
    );
  }
  if (kind === 'chapter') {
    return [h('div', { class: 'skeleton nav-skeleton__cover' }), skeletonGrid()];
  }
  if (kind === 'home') {
    return [
      h('div', { class: 'skeleton nav-skeleton__hero' }),
      h('div', { class: 'skeleton nav-skeleton__line' }),
      skeletonFeatured(),
    ];
  }
  if (kind === 'product') {
    return [skeletonDetail()];
  }
  return [h('div', { class: 'skeleton nav-skeleton__line' }), skeletonGrid()];
}

function showNavSkeleton(kind) {
  if (!navSkeleton) {
    navSkeleton = h('div', { class: 'nav-skeleton', id: 'nav-skeleton', 'aria-hidden': 'true' });
    document.body.appendChild(navSkeleton);
  }
  const content = makeNavSkeleton(kind);
  navSkeleton.replaceChildren(...(Array.isArray(content) ? content : [content]));
  navSkeleton.classList.add('is-visible');
}

function hideNavSkeleton() {
  navSkeleton?.classList.remove('is-visible');
}

function setActiveLink(link) {
  const group = link.classList.contains('tab-item') ? '.tab-item' : '.main-nav a.nav-link';
  document.querySelectorAll(`${group}[aria-current='page']`).forEach((el) => el.removeAttribute('aria-current'));
  link.setAttribute('aria-current', 'page');
}

function handleInstantNav(event) {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.('a.tab-item, .main-nav a.nav-link');
  if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
  const href = link.getAttribute('href');
  if (!href || href.startsWith('#')) return;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return;
  event.preventDefault();
  // A second press while the skeleton is up must not restart a navigation in progress.
  if (navSkeleton?.classList.contains('is-visible')) return;
  setActiveLink(link);
  showNavSkeleton(skeletonKindFor(url.pathname));
  // Let the browser paint the skeleton and the active tab first, then go to the page.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.location.href = url.href;
    });
  });
}

function logoImages() {
  // Two logo files live in client/public: one for the light theme and one for the dark theme.
  // If a file is missing, the text wordmark is shown instead.
  const mark = h('span', { class: 'brand-mark brand-fallback', hidden: true }, 'وتين');
  const light = h('img', {
    class: 'brand-logo brand-logo--light',
    src: '/logo-light.webp',
    alt: 'وتين',
    width: '190',
    height: '52',
    decoding: 'async',
  });
  const dark = h('img', {
    class: 'brand-logo brand-logo--dark',
    src: '/logo-dark.webp',
    alt: '',
    'aria-hidden': 'true',
    width: '190',
    height: '52',
    decoding: 'async',
  });
  const fallback = () => {
    light.style.display = 'none';
    dark.style.display = 'none';
    mark.hidden = false;
  };
  light.addEventListener('error', fallback);
  dark.addEventListener('error', fallback);
  return [light, dark, mark];
}

function buildHeader(page, ctx) {
  const nav = h(
    'nav',
    { class: 'main-nav', id: 'main-nav', 'aria-label': 'التنقل الرئيسي' },
    NAV_LINKS.map((link) =>
      h(
        'a',
        {
          href: link.href,
          class: 'nav-link',
          ...(link.key === page ? { 'aria-current': 'page' } : {}),
        },
        h('span', { class: 'nav-link__icon', html: ICONS[link.icon] }),
        h('span', { class: 'nav-link__label' }, link.label),
        link.key === 'favorites'
          ? h('span', { class: 'nav-count', 'data-fav-count': '', hidden: true })
          : null,
        link.key === 'checkout'
          ? h('span', { class: 'nav-count', 'data-cart-count': '', hidden: true })
          : null,
      ),
    ),
  );

  const themeBtn = h('button', {
    type: 'button',
    class: 'icon-btn theme-toggle',
    'data-theme-toggle': '',
    'aria-label': 'التبديل إلى الوضع الليلي',
    html: ICONS.sun + ICONS.moon,
  });

  const favLink = h(
    'a',
    { class: 'icon-btn header-fav', href: '/favorites.html', 'aria-label': 'المفضلة' },
    h('span', { html: ICONS.heart }),
    h('span', { class: 'count-badge', 'data-fav-count': '', hidden: true }),
  );

  const cartLink = h(
    'a',
    { class: 'icon-btn header-cart', href: '/checkout.html', 'aria-label': 'سلة التسوق' },
    h('span', { html: ICONS.bag }),
    h('span', { class: 'count-badge', 'data-cart-count': '', hidden: true }),
  );

  /* ----- Account menu ----- */
  const accountToggle = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn account-toggle',
      id: 'account-toggle',
      'aria-haspopup': 'true',
      'aria-expanded': 'false',
      'aria-controls': 'account-menu',
      'aria-label': 'الحساب',
    },
    h('span', { html: ICONS.user }),
    h('span', { class: 'account-dot', hidden: true }),
  );
  const accountMenu = h('div', {
    class: 'account-menu',
    id: 'account-menu',
    role: 'menu',
    hidden: true,
  });
  const accountWrap = h('div', { class: 'account' }, accountToggle, accountMenu);

  function menuItem(item) {
    if (item.type === 'logout') {
      const btn = h(
        'button',
        { type: 'button', class: 'account-menu__item account-menu__item--logout', role: 'menuitem', onclick: ctx.onLogout },
        h('span', { class: 'account-menu__icon', html: ICONS[item.icon || 'logout'] }),
        h('span', {}, item.label),
      );
      return btn;
    }
    return h(
      'a',
      {
        class: `account-menu__item${item.accent ? ' account-menu__item--accent' : ''}`,
        href: item.href,
        role: 'menuitem',
      },
      h('span', { class: 'account-menu__icon', html: ICONS[item.icon] }),
      h('span', {}, item.label),
    );
  }

  function renderAccount(user) {
    const wasOpen = accountWrap.classList.contains('is-open');
    accountToggle.classList.toggle('is-authed', Boolean(user));
    accountToggle.querySelector('.account-dot').hidden = !user;
    accountToggle.setAttribute(
      'aria-label',
      user ? `الحساب — ${user.name || user.username}` : 'الحساب: تسجيل الدخول أو إنشاء حساب',
    );

    const next = currentPath();
    let items;
    let head = null;
    if (!user) {
      items = [
        { href: loginUrl(next), icon: 'login', label: 'تسجيل الدخول' },
        { href: loginUrl(next, 'register'), icon: 'userPlus', label: 'إنشاء حساب' },
      ];
    } else {
      const isAdmin = user.type === 'admin' && user.role === 'admin';
      head = h(
        'div',
        { class: 'account-menu__head' },
        h('span', { class: 'account-menu__avatar', html: isAdmin ? ICONS.shield : ICONS.user }),
        h(
          'div',
          { class: 'account-menu__who' },
          h('strong', {}, isAdmin ? user.username : user.name),
          h('span', { dir: 'ltr' }, isAdmin ? user.email || 'مدير المتجر' : user.email),
        ),
      );
      items = [
        ...(isAdmin ? [{ href: '/admin/dashboard.html', icon: 'dashboard', label: 'لوحة الإدارة', accent: true }] : []),
        { href: '/favorites.html', icon: 'heart', label: 'مفضلتي' },
        { href: '/account.html?tab=orders', icon: 'orders', label: 'طلباتي' },
        { href: '/account.html', icon: 'user', label: 'حسابي' },
        { type: 'logout', label: 'تسجيل الخروج' },
      ];
    }

    accountMenu.replaceChildren(
      ...(head ? [head] : []),
      h('div', { class: 'account-menu__list' }, items.map(menuItem)),
    );
    if (wasOpen) accountMenu.hidden = false;

    // Bottom tab bar account link follows auth state.
    const tabAccount = document.getElementById('tab-account');
    if (tabAccount) {
      tabAccount.href = user ? '/account.html' : loginUrl(currentPath());
      tabAccount.setAttribute('aria-label', user ? 'حسابي' : 'تسجيل الدخول');
    }
  }

  function closeAccount() {
    accountWrap.classList.remove('is-open');
    accountToggle.setAttribute('aria-expanded', 'false');
    accountMenu.hidden = true;
  }
  function openAccount() {
    closeMenu();
    accountWrap.classList.add('is-open');
    accountToggle.setAttribute('aria-expanded', 'true');
    accountMenu.hidden = false;
  }
  accountToggle.addEventListener('click', (event) => {
    event.stopPropagation();
    if (accountWrap.classList.contains('is-open')) closeAccount();
    else openAccount();
  });

  const menuBtn = h('button', {
    type: 'button',
    class: 'icon-btn menu-toggle',
    'aria-expanded': 'false',
    'aria-controls': 'main-nav',
    'aria-label': 'فتح القائمة',
    html: ICONS.menu,
  });

  const header = h(
    'header',
    { class: 'site-header', id: 'site-header' },
    h(
      'div',
      { class: 'header-inner' },
      h(
        'a',
        { class: 'brand', href: '/index.html', 'aria-label': 'وتين — الصفحة الرئيسية' },
        logoImages(),
      ),
      nav,
      h('div', { class: 'header-actions' }, themeBtn, favLink, cartLink, accountWrap, menuBtn),
    ),
  );

  function closeMenu() {
    nav.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-label', 'فتح القائمة');
    menuBtn.innerHTML = ICONS.menu;
  }
  menuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    closeAccount();
    const open = nav.classList.toggle('is-open');
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
    menuBtn.innerHTML = open ? ICONS.close : ICONS.menu;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMenu();
    closeAccount();
  });
  document.addEventListener('click', (event) => {
    const path = event.composedPath();
    if (accountWrap.classList.contains('is-open') && !path.includes(accountWrap)) closeAccount();
    if (nav.classList.contains('is-open') && !nav.contains(event.target) && !path.includes(menuBtn)) {
      closeMenu();
    }
  });

  ctx.renderAccount = renderAccount;
  renderAccount(null);
  return header;
}

function buildTabBar(page, ctx) {
  return h(
    'nav',
    { class: 'tab-bar', id: 'tab-bar', 'aria-label': 'التنقل السريع' },
    h(
      'div',
      { class: 'tab-bar__inner' },
      TAB_LINKS.map((link) => {
        const active = link.key === page || (link.key === 'account' && page === 'login');
        return h(
          'a',
          {
            class: `tab-item tab-item--${link.key}`,
            href: link.href,
            ...(link.key === 'account' ? { id: 'tab-account' } : {}),
            ...(active ? { 'aria-current': 'page' } : {}),
          },
          h(
            'span',
            { class: 'tab-item__icon' },
            h('span', { class: 'tab-item__glyph', html: ICONS[link.icon] }),
            link.badge === 'fav'
              ? h('span', { class: 'tab-item__badge', 'data-fav-count': '', hidden: true })
              : null,
            link.badge === 'cart'
              ? h('span', { class: 'tab-item__badge', 'data-cart-count': '', hidden: true })
              : null,
          ),
          h('span', { class: 'tab-item__label' }, link.label),
        );
      }),
    ),
  );
}

function buildFooter() {
  const year = new Date().getFullYear();
  const waLink = h(
    'a',
    { class: 'footer-whatsapp', href: '#', target: '_blank', rel: 'noopener noreferrer', hidden: true },
    h('span', { html: ICONS.whatsapp }),
    'تواصلي معنا عبر واتساب',
  );
  const footer = h(
    'footer',
    { class: 'site-footer', id: 'site-footer' },
    h(
      'div',
      { class: 'container' },
      h(
        'div',
        { class: 'footer-grid' },
        h(
          'div',
          { class: 'footer-brand' },
          h(
            'a',
            { class: 'brand', href: '/index.html', 'aria-label': 'وتين — الصفحة الرئيسية' },
            logoImages(),
          ),
          h('p', {}, 'عبايات جاهزة بمقاسات مدروسة وخامات منتقاة، تُحاك لتصل إليكِ حيث كنتِ.'),
        ),
        h(
          'div',
          {},
          h('h3', { class: 'footer-title' }, 'تصفحي'),
          h(
            'div',
            { class: 'footer-links' },
            h('a', { href: '/index.html' }, 'الرئيسية'),
            h('a', { href: '/products.html' }, 'كل العبايات'),
            h('a', { href: '/products.html?category=evening' }, 'عبايات السهرة'),
            h('a', { href: '/favorites.html' }, 'مفضلتي'),
            h('a', { href: '/account.html?tab=orders' }, 'طلباتي'),
          ),
        ),
        h(
          'div',
          { class: 'footer-contact-col' },
          h('h3', { class: 'footer-title' }, 'تواصلي معنا'),
          waLink,
        ),
      ),
      h(
        'div',
        { class: 'footer-bottom' },
        h('span', {}, `© ${year} وتين. جميع الحقوق محفوظة.`),
        h('span', {}, 'صُنع بعناية لتجربة تسوّق هادئة.'),
      ),
    ),
  );

  api('/api/settings/public')
    .then((settings) => {
      if (settings?.whatsappNumber) {
        waLink.href = `https://wa.me/${String(settings.whatsappNumber).replace(/\D/g, '')}`;
        waLink.hidden = false;
      }
    })
    .catch(() => {});

  return footer;
}

function updateBadges() {
  const favCount = getFavoritesCount();
  const cartCount = getCartCount();
  document.querySelectorAll('[data-fav-count]').forEach((el) => {
    el.textContent = String(favCount);
    el.hidden = favCount === 0;
  });
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    el.textContent = String(cartCount);
    el.hidden = cartCount === 0;
  });
}

/**
 * Injects the shared header, footer, bottom tab bar and wires theme, auth menu and live badges.
 */
export function mountLayout(page) {
  const headerSlot = document.getElementById('site-header');
  const footerSlot = document.getElementById('site-footer');
  const ctx = { renderAccount: null };

  if (headerSlot) headerSlot.replaceWith(buildHeader(page, ctx));
  if (footerSlot) footerSlot.replaceWith(buildFooter());
  if (!document.getElementById('tab-bar')) document.body.appendChild(buildTabBar(page, ctx));

  document.addEventListener('click', handleInstantNav);
  window.addEventListener('pageshow', (event) => {
    // Coming back with the back button can restore the page from memory with the skeleton still up.
    if (event.persisted) hideNavSkeleton();
  });

  initThemeToggles();
  updateBadges();
  window.addEventListener('wateen:cart-changed', updateBadges);
  window.addEventListener('wateen:favorites-changed', updateBadges);
  window.addEventListener('storage', (event) => {
    if (event.key === 'wateen_cart' || event.key === 'wateen_favorites') updateBadges();
  });

  ctx.onLogout = async () => {
    await logout();
    showToast('تم تسجيل الخروج');
    const path = window.location.pathname;
    if (path.startsWith('/account') || path.startsWith('/admin')) {
      window.location.href = '/index.html';
    }
  };

  window.addEventListener('wateen:auth-changed', (event) => {
    ctx.renderAccount(event.detail?.user || null);
  });
  getAuthUser().then((user) => ctx.renderAccount(user));

  const header = document.getElementById('site-header');
  const onScroll = () => {
    header?.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

export { embroideryDivider };
