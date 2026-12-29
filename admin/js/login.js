import { adminApi } from './api.js?v=3';
import { initAdminTheme } from './theme.js?v=3';
import { showToast, setButtonLoading } from './utils.js?v=3';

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

const credentialsForm = document.getElementById('credentials-form');
const credentialsSubmit = document.getElementById('credentials-submit');

credentialsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  if (!username || !password) {
    showError('أدخلي اسم المستخدم وكلمة المرور.');
    return;
  }
  setButtonLoading(credentialsSubmit, true, 'جارٍ التحقق…', 'متابعة');
  try {
    const data = await adminApi('/api/admin/login', { method: 'POST', body: { identifier: username, password } });
    document.getElementById('password').value = '';
    if (data?.token) { try { localStorage.setItem('wateen_token', data.token); } catch { /* ignore */ } }
    window.location.replace('/admin/dashboard.html');
  } catch (err) {
    showError(err?.message || 'تعذر تسجيل الدخول');
  } finally {
    setButtonLoading(credentialsSubmit, false, 'جارٍ التحقق…', 'متابعة');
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
