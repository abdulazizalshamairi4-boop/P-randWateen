const NETWORK_MESSAGE = 'تعذر الاتصال بالخادم. تأكدي من اتصالك بالإنترنت ثم حاولي مرة أخرى.';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || 'تعذر تنفيذ الطلب');
    this.name = 'ApiError';
    this.status = status;
    this.code = code || 'ERROR';
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
      if (attempt < retries) await wait(350);
    }
  }
  throw new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
}

async function parseResponse(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function api(path, { method = 'GET', body, retry = true } = {}) {
  const headers = { Accept: 'application/json' };
  const isRead = ['GET', 'HEAD'].includes(method);
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const token = storedToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetchSafe(
    path,
    {
      method,
      headers,
      body: payload,
      credentials: 'same-origin',
    },
    { retries: isRead ? 1 : 0 },
  );
  const data = await parseResponse(res);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.code || 'ERROR', data?.error?.message || 'تعذر تنفيذ الطلب');
  }
  return data;
}

export async function uploadApi(path, formData, retry = true) {
  const headers = { Accept: 'application/json' };
  const token = storedToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetchSafe(path, {
    method: 'POST',
    body: formData,
    credentials: 'same-origin',
    headers,
  });
  const data = await parseResponse(res);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.code || 'ERROR', data?.error?.message || 'تعذر رفع الصورة');
  }
  return data;
}

export async function fetchAllProducts(params = {}) {
  const items = [];
  let page = 1;
  let totalPages = 1;
  do {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '' && value !== false) {
        query.set(key, value === true ? '1' : String(value));
      }
    }
    query.set('page', String(page));
    const data = await api(`/api/products?${query.toString()}`);
    items.push(...data.items);
    totalPages = data.totalPages || 1;
    page += 1;
  } while (page <= totalPages && page <= 20);
  return items;
}
