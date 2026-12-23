export function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'dark' ? '#1C1719' : '#FBF7F2');
  try {
    localStorage.setItem('wateen_theme', next);
  } catch {
    /* storage blocked */
  }
  syncToggles();
  return next;
}

function syncToggles() {
  const dark = getTheme() === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', dark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي');
    btn.setAttribute('title', dark ? 'الوضع النهاري' : 'الوضع الليلي');
    btn.setAttribute('aria-pressed', String(dark));
  });
}

export function initAdminTheme() {
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-theme-toggle]');
    if (btn) toggleTheme();
  });
  syncToggles();
}
