import '../../css/fonts.css';
import '../../css/tokens.css';
import '../../css/base.css';
import '../../css/components.css';
import '../../css/pages/auth.css';

import { mountLayout } from '../components/layout.js';
import { api } from '../api.js';
import { h, ICONS } from '../format.js';
import { showToast } from '../toast.js';
import { getAuthUser, setAuthUser, logout, safeNext, loginUrl } from '../auth.js';

mountLayout('login');

const root = document.getElementById('auth-root');
const params = new URLSearchParams(window.location.search);
const nextParam = safeNext(params.get('next') || '', '');
let mode = params.get('mode') === 'register' ? 'register' : 'login';
let busy = false;

function destination(fallback, role = 'user') {
  const fallbackPath = fallback || (role === 'admin' ? '/admin/dashboard.html' : '/account.html');
  const candidate = nextParam || fallbackPath;
  if (candidate.startsWith('/login.html') || candidate.startsWith('/register.html')) return fallbackPath;
  // Admins go to the dashboard, customers never land in the admin area.
  if (role === 'admin' && !candidate.startsWith('/admin')) return fallbackPath;
  if (role === 'user' && candidate.startsWith('/admin')) return fallbackPath;
  return candidate;
}

function go(url) {
  window.location.replace(url);
}

function setUrlMode(nextMode) {
  const q = new URLSearchParams(window.location.search);
  if (nextMode === 'register') q.set('mode', 'register');
  else q.delete('mode');
  const qs = q.toString();
  window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
}

function noticeBox(className = 'notice notice--danger') {
  return h('div', { class: className, role: 'alert', hidden: true });
}

function showNotice(box, message) {
  box.replaceChildren(h('span', { html: ICONS.alert }), h('span', {}, message));
  box.hidden = false;
}

function hideNotice(box) {
  box.hidden = true;
}

function makeField({ id, label, type = 'text', placeholder = '', autocomplete = 'off', inputmode, maxlength, hint = '', dir = '', toggle = false }) {
  const input = h('input', {
    class: 'input',
    id,
    name: id,
    type,
    placeholder,
    autocomplete,
    ...(inputmode ? { inputmode } : {}),
    ...(maxlength ? { maxlength: String(maxlength) } : {}),
    ...(dir ? { dir } : {}),
    'aria-describedby': `${id}-error`,
  });
  const error = h('span', { class: 'field-error', id: `${id}-error`, 'aria-live': 'polite' });
  let control = input;
  if (toggle) {
    const btn = h('button', {
      type: 'button',
      class: 'password-toggle',
      'aria-label': 'إظهار كلمة المرور',
      'aria-pressed': 'false',
      title: 'إظهار كلمة المرور',
      html: ICONS.eye,
      tabindex: '-1',
    });
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? ICONS.eyeOff : ICONS.eye;
      btn.setAttribute('aria-pressed', String(show));
      const label = show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور';
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      input.focus();
    });
    control = h('div', { class: 'password-field' }, input, btn);
  }
  const wrapper = h(
    'div',
    { class: 'field' },
    h('label', { for: id }, label),
    control,
    hint ? h('span', { class: 'field-hint' }, hint) : null,
    error,
  );
  return { wrapper, input, error };
}

function setError(field, message) {
  field.error.textContent = message || '';
  if (message) field.input.setAttribute('aria-invalid', 'true');
  else field.input.removeAttribute('aria-invalid');
}

function setLoading(button, loading, loadingText, idleText) {
  button.disabled = loading;
  button.classList.toggle('is-loading', loading);
  button.textContent = loading ? loadingText : idleText;
}

async function withBusy(button, loadingText, idleText, fn) {
  if (busy) return;
  busy = true;
  setLoading(button, true, loadingText, idleText);
  try {
    await fn();
  } finally {
    busy = false;
    if (button.isConnected) setLoading(button, false, loadingText, idleText);
  }
}

/* ---------------- Tabs ---------------- */

function buildTabs() {
  const loginTab = h(
    'button',
    {
      type: 'button',
      class: 'auth-tab',
      role: 'tab',
      'aria-selected': String(mode === 'login'),
      onclick: () => switchMode('login'),
    },
    'تسجيل الدخول',
  );
  const registerTab = h(
    'button',
    {
      type: 'button',
      class: 'auth-tab',
      role: 'tab',
      'aria-selected': String(mode === 'register'),
      onclick: () => switchMode('register'),
    },
    'إنشاء حساب',
  );
  return h('div', { class: 'auth-tabs', role: 'tablist', 'aria-label': 'الدخول أو إنشاء حساب' }, loginTab, registerTab);
}

function switchMode(nextMode) {
  mode = nextMode;
  setUrlMode(mode);
  render();
}

/* ---------------- Login form ---------------- */

function renderLogin(initialError = '') {
  const identifier = makeField({
    id: 'login-identifier',
    label: 'البريد الإلكتروني',
    type: 'text',
    placeholder: 'أدخل بريدك الإلكتروني هنا',
    autocomplete: 'username',
    maxlength: 120,
  });
  const password = makeField({
    id: 'login-password',
    label: 'كلمة المرور',
    type: 'password',
    placeholder: '••••••••',
    autocomplete: 'current-password',
    maxlength: 200,
    toggle: true,
  });
  const notice = noticeBox();
  if (initialError) showNotice(notice, initialError);
  const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block auth-submit' }, 'تسجيل الدخول');

  const form = h(
    'form',
    { class: 'auth-form', novalidate: true },
    notice,
    identifier.wrapper,
    password.wrapper,
    submit,
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    hideNotice(notice);
    const idValue = identifier.input.value.trim();
    const passValue = password.input.value;
    if (!idValue) {
      setError(identifier, 'أدخل بريدك الإلكتروني');
      identifier.input.focus();
      return;
    }
    setError(identifier, '');
    if (!passValue) {
      setError(password, 'أدخل كلمة المرور');
      password.input.focus();
      return;
    }
    setError(password, '');

    withBusy(submit, 'جارٍ تسجيل الدخول…', 'تسجيل الدخول', async () => {
      try {
        const data = await api('/api/auth/login', {
          method: 'POST',
          body: { identifier: idValue, password: passValue },
        });
        password.input.value = '';
        setAuthUser(data.user, data.token);
        showToast('تم تسجيل الدخول بنجاح');
        go(destination(data.redirect || '/account.html', data.role === 'admin' ? 'admin' : 'user'));
      } catch (err) {
        showNotice(notice, err?.message || 'تعذر تسجيل الدخول');
      }
    });
  });

  const card = h(
    'div',
    { class: 'auth-card' },
    buildTabs(),
    h('h2', { class: 'auth-card__title' }, 'تسجيل الدخول'),
    h('p', { class: 'auth-card__lead' }, 'ادخل إلى حسابك لإتمام الطلب وتتبعه وتقييم العبايات.'),
    form,
    h(
      'p',
      { class: 'auth-forgot-row' },
      h('a', { class: 'auth-forgot', href: '/admin/reset-password.html' }, 'نسيت كلمة المرور؟'),
    ),
    h(
      'p',
      { class: 'auth-alt' },
      'ليس لديك حساب؟ ',
      h('button', { type: 'button', onclick: () => switchMode('register') }, 'أنشئ حساباً جديداً'),
    ),
    h('p', { class: 'auth-trust' }, h('span', { html: ICONS.lock }), 'بياناتك محفوظة ومشفرة ولا نشاركها مع أحد.'),
  );
  root.replaceChildren(card);
  setTimeout(() => identifier.input.focus(), 30);
}

/* ---------------- Register form ---------------- */

function renderRegister() {
  const name = makeField({
    id: 'reg-name',
    label: 'الاسم الكامل',
    placeholder: 'مثال: أمل محمد',
    autocomplete: 'name',
    maxlength: 80,
  });
  const email = makeField({
    id: 'reg-email',
    label: 'البريد الإلكتروني',
    type: 'email',
    placeholder: 'أدخل بريدك الإلكتروني هنا',
    autocomplete: 'email',
    inputmode: 'email',
    maxlength: 120,
    dir: 'ltr',
  });
  const phone = makeField({
    id: 'reg-phone',
    label: 'رقم الهاتف / واتساب (اختياري)',
    type: 'tel',
    placeholder: '77xxxxxxx',
    autocomplete: 'tel',
    inputmode: 'tel',
    maxlength: 20,
    dir: 'ltr',
  });
  const password = makeField({
    id: 'reg-password',
    label: 'كلمة المرور',
    type: 'password',
    placeholder: '8 أحرف على الأقل',
    autocomplete: 'new-password',
    maxlength: 200,
    hint: '8 أحرف على الأقل.',
    toggle: true,
  });
  const confirm = makeField({
    id: 'reg-confirm',
    label: 'تأكيد كلمة المرور',
    type: 'password',
    placeholder: 'أعد كتابة كلمة المرور',
    autocomplete: 'new-password',
    maxlength: 200,
    toggle: true,
  });
  const notice = noticeBox();
  const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block auth-submit' }, 'إنشاء الحساب');

  const form = h(
    'form',
    { class: 'auth-form', novalidate: true },
    notice,
    name.wrapper,
    email.wrapper,
    phone.wrapper,
    password.wrapper,
    confirm.wrapper,
    submit,
  );

  function validate() {
    let ok = true;
    const nameValue = name.input.value.trim();
    if (nameValue.length < 2) {
      setError(name, 'أدخل الاسم الكامل (حرفان على الأقل)');
      ok = false;
    } else setError(name, '');
    const emailValue = email.input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailValue)) {
      setError(email, 'أدخل بريداً إلكترونياً صحيحاً');
      ok = false;
    } else setError(email, '');
    const phoneValue = phone.input.value.trim();
    if (phoneValue && !/^[0-9+\-\s]{7,20}$/.test(phoneValue)) {
      setError(phone, 'رقم الهاتف غير صالح');
      ok = false;
    } else setError(phone, '');
    if (password.input.value.length < 8) {
      setError(password, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      ok = false;
    } else setError(password, '');
    if (confirm.input.value !== password.input.value) {
      setError(confirm, 'كلمتا المرور غير متطابقتين');
      ok = false;
    } else setError(confirm, '');
    return ok;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    hideNotice(notice);
    if (!validate()) return;
    withBusy(submit, 'جارٍ إنشاء الحساب…', 'إنشاء الحساب', async () => {
      try {
        const body = {
          name: name.input.value.trim(),
          email: email.input.value.trim(),
          phone: phone.input.value.trim(),
          password: password.input.value,
        };
        const data = await api('/api/auth/register', { method: 'POST', body });
        setAuthUser(data.user, data.token);
        showToast('تم إنشاء حسابك بنجاح');
        go(destination(data.redirect || '/account.html', 'user'));
      } catch (err) {
        showNotice(notice, err?.message || 'تعذر إنشاء الحساب');
      }
    });
  });

  const card = h(
    'div',
    { class: 'auth-card auth-card--wide' },
    buildTabs(),
    h('h2', { class: 'auth-card__title' }, 'إنشاء حساب جديد'),
    h('p', { class: 'auth-card__lead' }, 'أنشئ حسابك لتتمكن من الشراء وتتبع الطلبات وتقييم المنتجات.'),
    form,
    h(
      'p',
      { class: 'auth-alt' },
      'لديك حساب بالفعل؟ ',
      h('button', { type: 'button', onclick: () => switchMode('login') }, 'سجّل الدخول'),
    ),
  );
  root.replaceChildren(card);
  setTimeout(() => name.input.focus(), 30);
}

/* ---------------- Already signed in ---------------- */

function renderAlready(user) {
  const isAdmin = user.type === 'admin' && user.role === 'admin';
  const fallback = isAdmin ? '/admin/dashboard.html' : '/account.html';
  const target = destination(fallback, isAdmin ? 'admin' : 'user');
  const logoutBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-block' }, 'تسجيل الخروج بحساب آخر');
  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    await logout();
    showToast('تم تسجيل الخروج');
    renderLogin();
  });

  const card = h(
    'div',
    { class: 'auth-card' },
    h(
      'div',
      { class: 'auth-already' },
      h('span', { class: 'auth-already__avatar', html: isAdmin ? ICONS.shield : ICONS.user }),
      h('h2', { class: 'auth-card__title' }, 'أنت مسجّل الدخول بالفعل'),
      h('span', { class: 'auth-already__name' }, isAdmin ? user.username : user.name),
      h('span', { class: 'auth-already__email', dir: 'ltr' }, user.email || user.username),
      h('a', { class: 'btn btn-primary btn-lg', href: target }, 'متابعة إلى حسابي'),
      h('a', { class: 'btn btn-outline', href: isAdmin ? '/index.html' : '/products.html' }, isAdmin ? 'زيارة المتجر' : 'متابعة التسوق'),
      logoutBtn,
    ),
  );
  root.replaceChildren(card);
}

/* ---------------- Render ---------------- */

function render(initialError = '') {
  if (mode === 'register') renderRegister();
  else renderLogin(initialError);
}

async function boot() {
  const existing = await getAuthUser();
  if (existing) {
    // Arriving from checkout: send shoppers straight back if that is their destination.
    const adminArea = nextParam.startsWith('/admin');
    if (nextParam && existing.type === 'user' && !adminArea) {
      go(nextParam);
      return;
    }
    if (nextParam && existing.type === 'admin' && adminArea) {
      try {
        const token = (function () { try { return localStorage.getItem('wateen_token'); } catch { return null; } })();
        const res = await fetch('/api/admin/me', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        });
        if (res.ok) {
          go(nextParam);
          return;
        }
        // The stored admin session is no longer valid: clear it and show the form.
        setAuthUser(null);
        renderLogin('انتهت الجلسة. سجّل الدخول من جديد.');
        return;
      } catch {
        renderLogin('تعذر الاتصال بالخادم. تحقق من اتصالك ثم حاول مرة أخرى.');
        return;
      }
    }
    renderAlready(existing);
    return;
  }
  render();
}

boot();

export { loginUrl };
