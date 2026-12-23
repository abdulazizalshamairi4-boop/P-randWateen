const KEY = 'wateen_theme';

export function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme, { persist = true } = {}) {
  const value = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', value);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', value === 'dark' ? '#1C1719' : '#FBF7F2');
  if (persist) {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* storage can be blocked */
    }
  }
  document.dispatchEvent(new CustomEvent('wateen:theme-changed', { detail: { theme: value } }));
  return value;
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  return applyTheme(next);
}

export function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Keeps the theme toggle buttons (label + pressed state) in sync with the current theme. */
export function initThemeToggles() {
  const sync = () => {
    const dark = getTheme() === 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-label', dark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي');
      btn.setAttribute('title', dark ? 'الوضع النهاري' : 'الوضع الليلي');
      btn.setAttribute('aria-pressed', String(dark));
    });
  };
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-theme-toggle]');
    if (!btn) return;
    toggleTheme();
    sync();
  });
  document.addEventListener('wateen:theme-changed', sync);
  sync();
}
