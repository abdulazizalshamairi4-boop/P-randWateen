import { api } from './api.js';

let cached = null;
let pending = null;

/** Returns the signed-in account ({type:'user'|'admin', ...}) or null. */
export async function getAuthUser({ force = false } = {}) {
  if (cached && !force) return cached;
  if (!pending || force) {
    pending = api('/api/auth/me')
      .then((data) => {
        cached = data?.user || null;
        return cached;
      })
      .catch(() => {
        cached = null;
        return null;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

export function setAuthUser(user, token) {
  cached = user || null;
  if (token) {
    try { localStorage.setItem('wateen_token', token); } catch { /* ignore */ }
  }
  if (!user) {
    try { localStorage.removeItem('wateen_token'); } catch { /* ignore */ }
  }
  window.dispatchEvent(new CustomEvent('wateen:auth-changed', { detail: { user: cached } }));
}

export async function refreshAuth() {
  const user = await getAuthUser({ force: true });
  window.dispatchEvent(new CustomEvent('wateen:auth-changed', { detail: { user } }));
  return user;
}

export async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {
    /* clear client state anyway */
  }
  try { localStorage.removeItem('wateen_token'); } catch { /* ignore */ }
  setAuthUser(null);
}

/** Only allow same-site relative paths as a post-login destination. */
export function safeNext(value, fallback = '/') {
  if (typeof value !== 'string') return fallback;
  const next = value.trim();
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  return next;
}

/** Current page path + query, used to return shoppers to where they were. */
export function currentPath() {
  return safeNext(`${window.location.pathname}${window.location.search}`, '/');
}

export function loginUrl(next, mode = 'login') {
  const params = new URLSearchParams();
  if (next) params.set('next', next);
  if (mode === 'register') params.set('mode', 'register');
  const qs = params.toString();
  return `/login.html${qs ? `?${qs}` : ''}`;
}

export function starIcons(average, size = 16) {
  const rounded = Math.round(Number(average) || 0);
  const stars = Array.from({ length: 5 }, (_, i) => i + 1);
  return stars;
}
