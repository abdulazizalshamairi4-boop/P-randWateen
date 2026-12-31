import { adminApi } from './api.js?v=4';
import { initAdminTheme } from './theme.js?v=3';
import { showToast, setButtonLoading } from './utils.js?v=4';

initAdminTheme();

const form = document.getElementById('reset-form');
const errorBox = document.getElementById('reset-error');
const submit = document.getElementById('reset-submit');
const identifierInput = document.getElementById('reset-identifier');
const codeInput = document.getElementById('reset-code');
const passwordInput = document.getElementById('reset-password');
const confirmInput = document.getElementById('reset-confirm');

const EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 5.2A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 4.2M6.5 6.6A17 17 0 0 0 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>';

document.querySelectorAll('.password-toggle[data-target]').forEach((btn) => {
  const input = document.getElementById(btn.dataset.target);
  if (!input) return;
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = show ? EYE_OFF_SVG : EYE_SVG;
    btn.setAttribute('aria-pressed', String(show));
    const label = show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    input.focus();
  });
});

function setFieldError(input, message) {
  const box = document.getElementById(`${input.id}-error`);
  if (box) box.textContent = message || '';
  if (message) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

function clearErrors() {
  errorBox.hidden = true;
  errorBox.textContent = '';
  [identifierInput, codeInput, passwordInput, confirmInput].forEach((input) => setFieldError(input, ''));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors();
  const identifier = identifierInput.value.trim();
  const recoveryCode = codeInput.value.trim();
  const newPassword = passwordInput.value;
  const confirm = confirmInput.value;

  if (!identifier) {
    setFieldError(identifierInput, 'أدخل بريدك الإلكتروني');
    identifierInput.focus();
    return;
  }
  if (!recoveryCode) {
    setFieldError(codeInput, 'أدخل رمز الاستعادة');
    codeInput.focus();
    return;
  }
  if (newPassword.length < 8) {
    setFieldError(passwordInput, 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل');
    passwordInput.focus();
    return;
  }
  if (confirm !== newPassword) {
    setFieldError(confirmInput, 'كلمتا المرور غير متطابقتين');
    confirmInput.focus();
    return;
  }

  setButtonLoading(submit, true, 'جارٍ التعيين…', 'تعيين كلمة مرور جديدة');
  try {
    await adminApi('/api/auth/reset-password', {
      method: 'POST',
      body: { identifier, recoveryCode, newPassword },
    });
    passwordInput.value = '';
    confirmInput.value = '';
    showToast('تم تعيين كلمة المرور الجديدة. سجّل الدخول بها الآن');
    setTimeout(() => window.location.replace('/login.html'), 900);
  } catch (err) {
    errorBox.textContent = err?.message || 'تعذر تعيين كلمة المرور';
    errorBox.hidden = false;
  } finally {
    setButtonLoading(submit, false, 'جارٍ التعيين…', 'تعيين كلمة مرور جديدة');
  }
});

identifierInput.focus();
