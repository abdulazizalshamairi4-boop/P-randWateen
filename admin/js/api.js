const NETWORK_MESSAGE = 'تعذر الاتصال بالخادم. تحقق من الاتصال ثم حاول مرة أخرى.';

export class AdminApiError extends Error {
  constructor(status, code, message) {
    super(message || 'تعذر تنفيذ الطلب');
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code || 'ERROR';
  }
}

function storedToken() {
  try {
    return localStorage.getItem('wateen_token');
  } catch {
    return null;
  }
}

async function fetchSafe(url, options, { retries = 0 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fetch(url, options);
    } catch (error) {
      lastError = error;
      if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  throw new AdminApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
}

async function parse(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isAdminToken(token) {
  try {
    const payload = JSON.parse(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.t === 'admin';
  } catch {
    return false;
  }
}

function handleAuthFailure(res, data) {
  if (res.status === 401 && !String(data?.error?.code || '').startsWith('INVALID_CODE')) {
    // Only drop an admin token here; a customer session stays signed in to the store.
    try {
      const token = localStorage.getItem('wateen_token');
      if (token && isAdminToken(token)) localStorage.removeItem('wateen_token');
    } catch { /* ignore */ }
    if (window.location.pathname !== '/admin/login.html' && window.location.pathname !== '/login.html') {
      window.location.replace('/login.html?next=%2Fadmin%2Fdashboard.html');
    }
  }
}

export async function adminApi(path, { method = 'GET', body, retry = true } = {}) {
  const headers = { Accept: 'application/json' };
  let payload;
  const isForm = body instanceof FormData;
  if (body !== undefined) {
    if (isForm) payload = body;
    else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const token = storedToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetchSafe(
    path,
    { method, headers, body: payload, credentials: 'same-origin' },
    { retries: ['GET', 'HEAD'].includes(method) ? 1 : 0 },
  );
  const data = await parse(res);
  if (!res.ok) {
    handleAuthFailure(res, data);
    throw new AdminApiError(res.status, data?.error?.code || 'ERROR', data?.error?.message || 'تعذر تنفيذ الطلب');
  }
  return data;
}
