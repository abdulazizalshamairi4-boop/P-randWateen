import { adminApi } from './api.js?v=4';
import { initAdminTheme } from './theme.js?v=3';
import { showToast, setButtonLoading } from './utils.js?v=4';

initAdminTheme();

const errorBox = document.getElementById('login-error');

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function clearError() {
  errorBox.hidden = true;
  errorBox.textContent = '';
}

const passwordInput = document.getElementById('password');
const passwordToggle = document.getElementById('password-toggle');
const EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 5.2A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 4.2M6.5 6.6A17 17 0 0 0 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>';
if (passwordToggle && passwordInput) {
  passwordToggle.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    passwordToggle.innerHTML = show ? EYE_OFF_SVG : EYE_SVG;
    passwordToggle.setAttribute('aria-pressed', String(show));
    const label = show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور';
    passwordToggle.setAttribute('aria-label', label);
    passwordToggle.setAttribute('title', label);
    passwordInput.focus();
  });
}

const credentialsForm = document.getElementById('credentials-form');
const credentialsSubmit = document.getElementById('credentials-submit');

credentialsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  if (!username || !password) {
    showError('أدخل بريدك الإلكتروني وكلمة المرور.');
    return;
  }
  setButtonLoading(credentialsSubmit, true, 'جارٍ التحقق…', 'تسجيل الدخول');
  try {
    const data = await adminApi('/api/admin/login', { method: 'POST', body: { identifier: username, password } });
    document.getElementById('password').value = '';
    if (data?.token) { try { localStorage.setItem('wateen_token', data.token); } catch { /* ignore */ } }
    const role = data?.role;
    window.location.replace(role === 'admin' || !role ? '/admin/dashboard.html' : (data?.redirect || '/account.html'));
  } catch (err) {
    showError(err?.message || 'تعذر تسجيل الدخول');
  } finally {
    setButtonLoading(credentialsSubmit, false, 'جارٍ التحقق…', 'تسجيل الدخول');
  }
});

// If already signed in, go straight to the dashboard.
(async function init() {
  try {
    const token = (function () { try { return localStorage.getItem('wateen_token'); } catch { return null; } })();
    const res = await fetch('/api/admin/me', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (res.ok) {
      window.location.replace('/admin/dashboard.html');
      return;
    }
  } catch {
    /* ignore */
  }
  document.getElementById('username')?.focus();
})();
