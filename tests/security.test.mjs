/**
 * Security & acceptance tests for Wateen (phase 8 of the spec).
 * Runs against a dedicated server instance with a temporary SQLite database.
 *
 *   node --test tests/
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3210;
const BASE = `http://localhost:${PORT}`;
const DB_PATH = path.join(rootDir, 'server', 'db', 'test-security.db');
const ADMIN_USER = 'admin';
const ADMIN_PASS = 'Test-Admin-Password-2026';

let serverProcess = null;

class Client {
  constructor(base = BASE) {
    this.base = base;
    this.cookies = new Map();
    this.token = null;
  }

  storeCookies(res) {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair] = raw.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async request(method, urlPath, { body, csrf = true, origin = BASE, headers = {}, raw = false, retry = true } = {}) {
    const h = { Accept: 'application/json', ...headers };
    let payload;
    if (body !== undefined) {
      if (body instanceof FormData) {
        payload = body;
      } else {
        h['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
    }
    if (this.token) h['Authorization'] = `Bearer ${this.token}`;
    if (origin) h.Origin = origin;
    if (this.cookies.size) h.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

    const res = await fetch(this.base + urlPath, { method, headers: h, body: payload, redirect: 'manual' });
    this.storeCookies(res);
    if (raw) return res;

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (data?.token) this.token = data.token;
    return { status: res.status, data, headers: res.headers, text };
  }
}

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/settings/public`);
      if (res.ok) return;
    } catch {
      /* not ready yet */
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not start in time');
}

let shopperSeq = 0;

/** Creates a fresh signed-in customer account (for orders, reviews and account tests). */
async function createShopper(prefix = 'shopper') {
  shopperSeq += 1;
  const client = new Client();
  const res = await client.request('POST', '/api/auth/register', {
    body: {
      name: 'عميلة اختبار',
      email: `${prefix}-${shopperSeq}@example.com`,
      phone: '771234567',
      password: 'Shopper-Pass-2026',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return client;
}

let admin = null; // logged-in admin client
let adminSecret = null;
let adminRecoveryCodes = [];
let testProduct = null;

before(async () => {
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
  serverProcess = spawn(process.execPath, ['server/server.js'], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'development',
      DB_PATH,
      APP_ORIGIN: BASE,
      ADMIN_USERNAME: ADMIN_USER,
      ADMIN_PASSWORD: ADMIN_PASS,
      SESSION_SECRET: 'test-session-secret-'.repeat(4),
      CSRF_SECRET: 'test-csrf-secret-'.repeat(4),
      TOTP_ENC_KEY: 'a'.repeat(64),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProcess.stderr.on('data', () => {});
  await waitForServer();
});

after(async () => {
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
  }
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
});

/* ---------------- Public API & headers ---------------- */

test('public catalog API returns products, categories, collections, settings', async () => {
  const client = new Client();
  const list = await client.request('GET', '/api/products');
  assert.equal(list.status, 200);
  assert.ok(list.data.items.length >= 8);
  assert.ok(list.data.items[0].images.length >= 1);
  assert.equal(typeof list.data.items[0].price, 'number');

  const detail = await client.request('GET', '/api/products/ward-al-dimashq');
  assert.equal(detail.status, 200);
  assert.ok(detail.data.product.variants.length > 0);
  assert.ok(detail.data.product.sizes.every((item) => /^\d+(?:\/\d+)*$/.test(item.size)));
  assert.equal('colors' in detail.data.product, false);
  assert.ok(Array.isArray(detail.data.related));

  const cats = await client.request('GET', '/api/categories');
  assert.ok(cats.data.items.some((c) => c.slug === 'evening'));

  const cols = await client.request('GET', '/api/collections');
  assert.ok(cols.data.items.length >= 3);
  assert.ok(cols.data.items[0].story);

  const settings = await client.request('GET', '/api/settings/public');
  assert.equal(settings.data.currency, 'ر.ي');
  assert.equal(typeof settings.data.deliveryFee, 'number');
  assert.equal(settings.data.storyProduct, null);

  const missing = await client.request('GET', '/api/products/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error.code, 'PRODUCT_NOT_FOUND');
});

test('security headers include a strict CSP without unsafe-inline scripts', async () => {
  const client = new Client();
  const res = await client.request('GET', '/', { raw: true, csrf: false });
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  assert.ok(!/script-src[^;]*unsafe-eval/.test(csp));
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

/* ---------------- Access control (AUT-2) ---------------- */

test('admin API without a session returns 401', async () => {
  const guest = new Client();
  const checks = [
    ['GET', '/api/admin/stats'],
    ['GET', '/api/admin/products'],
    ['POST', '/api/admin/products'],
    ['PUT', '/api/admin/products/1'],
    ['DELETE', '/api/admin/products/1'],
    ['GET', '/api/admin/orders'],
    ['PATCH', '/api/admin/orders/1/status'],
    ['GET', '/api/admin/settings'],
    ['PUT', '/api/admin/settings'],
    ['GET', '/api/admin/orders/export.csv'],
    ['GET', '/api/admin/me'],
    ['POST', '/api/admin/password'],
  ];
  for (const [method, urlPath] of checks) {
    // eslint-disable-next-line no-await-in-loop
    const res = await guest.request(method, urlPath, { body: method === 'GET' || method === 'DELETE' ? undefined : {} });
    assert.equal(res.status, 401, `${method} ${urlPath} must be 401`);
  }
  // The dashboard shell may load, but it has no data and is never cached:
  // every admin API above still answers 401 for a guest.
  const page = await guest.request('GET', '/admin/dashboard.html', { raw: true, csrf: false });
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
});

/* ---------------- CSRF ---------------- */

test('state-changing requests require a valid origin', async () => {
  const guest = new Client();
  const payload = {
    customer: { name: 'سارة', phone: '771234567', city: 'صنعاء', address: 'شارع الزبيري', notes: '' },
    items: [{ variantId: 1, qty: 1 }],
  };
  const badOrigin = await guest.request('POST', '/api/orders', { body: payload, origin: 'https://evil.example' });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.data.error.code, 'BAD_ORIGIN');
});

/* ---------------- Admin login + 2FA (AUT-1, AUT-5) ---------------- */

test('admin login requires password and sets a session', async () => {
  admin = new Client();

  const wrong = await admin.request('POST', '/api/admin/login', {
    body: { identifier: ADMIN_USER, password: 'definitely-wrong-password' },
  });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error.code, 'INVALID_CREDENTIALS');

  const login = await admin.request('POST', '/api/admin/login', {
    body: { identifier: ADMIN_USER, password: ADMIN_PASS },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.role, 'admin');
  assert.equal(login.data.user.username, ADMIN_USER);

  const me = await admin.request('GET', '/api/admin/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.admin.username, ADMIN_USER);
});

/* ---------------- Products CRUD & uploads (ADM-2, ADM-3) ---------------- */

test('admin can create, update, hide and re-expose a product; it appears immediately', async () => {
  const create = await admin.request('POST', '/api/admin/products', {
    body: {
      name: 'عباية اختبار الجودة',
      slug: 'test-quality-abaya',
      categoryId: 1,
      collectionId: 1,
      description: 'وصف تجريبي',
      fabric: 'قطن',
      care: 'غسيل يدوي',
      price: 30000,
      salePrice: 28000,
      isFeatured: false,
      isOffer: true,
      isActive: true,
      sizes: ['22/57', '24/58'],
    },
  });
  assert.equal(create.status, 201, JSON.stringify(create.data));
  testProduct = create.data.product;
  assert.equal(testProduct.variants.length, 2);

  const pub = await new Client().request('GET', '/api/products/test-quality-abaya');
  assert.equal(pub.status, 200);
  assert.equal(pub.data.product.salePrice, 28000);
  assert.deepEqual(pub.data.product.sizes.map((item) => item.size), ['22/57', '24/58']);
  assert.equal(pub.data.product.isOffer, true);
  assert.equal('colors' in pub.data.product, false);
  const offers = await new Client().request('GET', '/api/products?offers=1');
  assert.ok(offers.data.items.some((item) => item.id === testProduct.id));

  const letterSize = await admin.request('POST', '/api/admin/products', {
    body: {
      name: 'مقاس غير رقمي',
      categoryId: 1,
      collectionId: null,
      price: 100,
      salePrice: null,
      sizes: ['M'],
    },
  });
  assert.equal(letterSize.status, 400);

  // invalid price / sale price / category / extra fields
  const badSale = await admin.request('PUT', `/api/admin/products/${testProduct.id}`, {
    body: {
      name: 'x'.repeat(5),
      slug: 'test-quality-abaya',
      categoryId: 1,
      collectionId: null,
      description: '',
      fabric: '',
      care: '',
      price: 100,
      salePrice: 200,
      isFeatured: false,
      isActive: true,
      sizes: ['22/57'],
    },
  });
  assert.equal(badSale.status, 400);

  const badCat = await admin.request('POST', '/api/admin/products', {
    body: {
      name: 'منتج بلا تصنيف',
      categoryId: 9999,
      collectionId: null,
      price: 100,
      salePrice: null,
      sizes: ['22/57'],
    },
  });
  assert.equal(badCat.status, 400);
  assert.equal(badCat.data.error.code, 'INVALID_CATEGORY');

  const hidden = await admin.request('DELETE', `/api/admin/products/${testProduct.id}`);
  assert.equal(hidden.status, 200);
  const afterHide = await new Client().request('GET', '/api/products/test-quality-abaya');
  assert.equal(afterHide.status, 404);

  const edit = await admin.request('PUT', `/api/admin/products/${testProduct.id}`, {
    body: {
      name: 'عباية اختبار الجودة',
      slug: 'test-quality-abaya',
      categoryId: 1,
      collectionId: null,
      description: 'وصف محدث',
      fabric: 'قطن',
      care: 'غسيل يدوي',
      price: 31000,
      salePrice: null,
      isFeatured: true,
      isStory: true,
      isActive: true,
      isOffer: false,
      sizes: testProduct.variants.map((v) => v.size),
    },
  });
  assert.equal(edit.status, 200);
  testProduct = edit.data.product;
  assert.equal(testProduct.isActive, true);
  assert.equal(testProduct.isFeatured, true);
  assert.equal(testProduct.isStory, true);
  const pub2 = await new Client().request('GET', '/api/products/test-quality-abaya');
  assert.equal(pub2.status, 200);
});

test('image upload accepts real images, rejects fake files, and deletes images', async () => {
  const png = fs.readFileSync(path.join(rootDir, 'seed-assets', 'p1.jpg')); // JPEG bytes with varied multipart MIME types
  const form = new FormData();
  form.append('images', new Blob([png], { type: 'image/png' }), 'sample.png');
  form.append('images', new Blob([png], { type: 'image/pjpeg' }), 'sample-second.jpg');
  form.append('images', new Blob([png], { type: 'image/jpg' }), 'sample-third.jpg');
  const upload = await admin.request('POST', `/api/admin/products/${testProduct.id}/images`, { body: form });
  assert.equal(upload.status, 201, JSON.stringify(upload.data));
  assert.equal(upload.data.product.images.length, 3);
  const imageId = upload.data.product.images[0].id;
  assert.match(upload.data.product.images[0].path, /^\/uploads\/[a-f0-9]{32}\.webp$/);
  let publicSettings = (await new Client().request('GET', '/api/settings/public')).data;
  assert.deepEqual(publicSettings.storyProduct, {
    name: testProduct.name,
    image: upload.data.product.images[0].path,
  });

  const fakeForm = new FormData();
  fakeForm.append('images', new Blob(['<script>alert(1)</script>'], { type: 'image/jpeg' }), 'evil.jpg');
  const fake = await admin.request('POST', `/api/admin/products/${testProduct.id}/images`, { body: fakeForm });
  assert.equal(fake.status, 400);
  assert.equal(fake.data.error.code, 'INVALID_FILE_TYPE');

  const fakeVideoForm = new FormData();
  fakeVideoForm.append('video', new Blob(['not a video'], { type: 'video/mp4' }), 'fake.mp4');
  fakeVideoForm.append('muted', 'true');
  const fakeVideo = await admin.request('POST', `/api/admin/products/${testProduct.id}/video`, { body: fakeVideoForm });
  assert.equal(fakeVideo.status, 400);
  assert.equal(fakeVideo.data.error.code, 'INVALID_FILE_TYPE');

  const mp4 = fs.readFileSync(path.join(rootDir, 'seed-assets', 'test-video.mp4'));
  const mp4Form = new FormData();
  mp4Form.append('video', new Blob([mp4], { type: 'application/octet-stream' }), 'test-video.mp4');
  mp4Form.append('muted', 'true');
  const mp4Upload = await admin.request('POST', `/api/admin/products/${testProduct.id}/video`, { body: mp4Form });
  assert.equal(mp4Upload.status, 200, JSON.stringify(mp4Upload.data));
  assert.match(mp4Upload.data.product.video.path, /^\/uploads\/[a-f0-9]{32}\.mp4$/);

  const mp4Path = mp4Upload.data.product.video.path;
  const publicMp4 = await new Client().request('GET', mp4Path, {
    raw: true,
    headers: { Range: 'bytes=0-99' },
  });
  assert.equal(publicMp4.status, 206);
  assert.equal(publicMp4.headers.get('accept-ranges'), 'bytes');
  assert.match(publicMp4.headers.get('content-range') || '', /^bytes 0-99\/1128375$/);
  assert.equal((await publicMp4.arrayBuffer()).byteLength, 100);
  const mp4SuffixRange = await new Client().request('GET', mp4Path, {
    raw: true,
    headers: { Range: 'bytes=-100' },
  });
  assert.equal(mp4SuffixRange.status, 206);
  assert.match(mp4SuffixRange.headers.get('content-range') || '', /^bytes 1128275-1128374\/1128375$/);
  assert.equal((await mp4SuffixRange.arrayBuffer()).byteLength, 100);
  const invalidMp4Range = await new Client().request('GET', mp4Path, {
    raw: true,
    headers: { Range: 'bytes=1128375-' },
  });
  assert.equal(invalidMp4Range.status, 416);

  const movForm = new FormData();
  movForm.append('video', new Blob([
    Buffer.from([0, 0, 0, 20, 102, 116, 121, 112, 113, 116, 32, 32, 0, 0, 0, 0, 113, 116, 32, 32]),
  ], { type: 'application/octet-stream' }), 'test-video.mov');
  movForm.append('muted', 'false');
  const movUpload = await admin.request('POST', `/api/admin/products/${testProduct.id}/video`, { body: movForm });
  assert.equal(movUpload.status, 200, JSON.stringify(movUpload.data));
  assert.match(movUpload.data.product.video.path, /^\/uploads\/[a-f0-9]{32}\.mov$/);

  const webm = fs.readFileSync(path.join(rootDir, 'seed-assets', 'test-video.webm'));
  const webmForm = new FormData();
  webmForm.append('video', new Blob([webm], { type: '' }), 'test-video.webm');
  webmForm.append('muted', 'false');
  const webmUpload = await admin.request('POST', `/api/admin/products/${testProduct.id}/video`, { body: webmForm });
  assert.equal(webmUpload.status, 200, JSON.stringify(webmUpload.data));
  assert.match(webmUpload.data.product.video.path, /^\/uploads\/[a-f0-9]{32}\.webm$/);
  assert.equal(webmUpload.data.product.video.muted, false);

  const deleteVideo = await admin.request('DELETE', `/api/admin/products/${testProduct.id}/video`);
  assert.equal(deleteVideo.status, 200);
  assert.equal(deleteVideo.data.product.video, null);

  const del = await admin.request('DELETE', `/api/admin/products/${testProduct.id}/images/${imageId}`);
  assert.equal(del.status, 200);
  assert.equal(del.data.product.images.length, 2);
  let remainingImages = del.data.product.images;
  for (const image of remainingImages) {
    const deleteImage = await admin.request('DELETE', `/api/admin/products/${testProduct.id}/images/${image.id}`);
    assert.equal(deleteImage.status, 200);
    remainingImages = deleteImage.data.product.images;
  }
  assert.equal(remainingImages.length, 0);

  // Direct uploads: signing requires an admin; without Rapidfile the server reports local fallback and refuses CDN links.
  const guestSign = await new Client().request('POST', '/api/admin/uploads/sign', {
    body: { kind: 'image', name: 'a.png', size: 100, type: 'image/png' },
  });
  assert.equal(guestSign.status, 401);
  const badSign = await admin.request('POST', '/api/admin/uploads/sign', {
    body: { kind: 'file', name: 'a.png', size: 100, type: 'image/png' },
  });
  assert.equal(badSign.status, 400);
  const sign = await admin.request('POST', '/api/admin/uploads/sign', {
    body: { kind: 'image', name: 'a.png', size: 100, type: 'image/png' },
  });
  assert.equal(sign.status, 200);
  assert.equal(sign.data.storage, 'local');
  const remoteAttach = await admin.request('POST', `/api/admin/products/${testProduct.id}/images`, {
    body: { url: 'https://cdn.rapidfile.cc/AbCdEf1234/pic.webp' },
  });
  assert.equal(remoteAttach.status, 503);
  assert.equal(remoteAttach.data.error.code, 'UPLOAD_STORAGE_NOT_CONFIGURED');
  publicSettings = (await new Client().request('GET', '/api/settings/public')).data;
  assert.equal(publicSettings.storyProduct, null);

  const products = (await admin.request('GET', '/api/admin/products')).data.items;
  const replacement = products.find((item) => item.id !== testProduct.id && item.isActive && item.images.length);
  assert.ok(replacement, 'expected an active product with an image to replace the story product');
  const selected = await admin.request('PUT', `/api/admin/products/${replacement.id}`, {
    body: {
      name: replacement.name,
      slug: replacement.slug,
      categoryId: replacement.category.id,
      collectionId: replacement.collectionId,
      description: replacement.description || '',
      fabric: replacement.fabric || '',
      care: replacement.care || '',
      price: replacement.price,
      salePrice: replacement.salePrice,
      isFeatured: replacement.isFeatured,
      isOffer: replacement.isOffer,
      isStory: true,
      isActive: true,
      sizes: replacement.variants.map((variant) => variant.size),
    },
  });
  assert.equal(selected.status, 200, JSON.stringify(selected.data));
  assert.equal(selected.data.product.isStory, true);
  const refreshedProducts = (await admin.request('GET', '/api/admin/products')).data.items;
  assert.equal(refreshedProducts.find((item) => item.id === testProduct.id).isStory, false);
  publicSettings = (await new Client().request('GET', '/api/settings/public')).data;
  assert.deepEqual(publicSettings.storyProduct, {
    name: replacement.name,
    image: replacement.images[0].path,
  });
});

/* ---------------- Orders, pricing, stock, WhatsApp ---------------- */

test('orders use DB prices and never check or deduct product stock', async () => {
  const client = await createShopper('order');
  const variant = testProduct.variants.find((v) => v.size === '24/58');
  const settings = (await client.request('GET', '/api/settings/public')).data;

  // Tampered price fields are rejected by the strict schema.
  const tampered = await client.request('POST', '/api/orders', {
    body: {
      customer: { name: 'عميلة اختبار', phone: '771234567', city: 'صنعاء', address: 'شارع الزبيري، جوار البنك', notes: '' },
      items: [{ variantId: variant.id, qty: 1, price: 1, unitPrice: 1 }],
    },
  });
  assert.equal(tampered.status, 400);
  assert.equal(tampered.data.error.code, 'VALIDATION_ERROR');

  // Negative / zero quantity rejected.
  const negative = await client.request('POST', '/api/orders', {
    body: {
      customer: { name: 'عميلة اختبار', phone: '771234567', city: 'صنعاء', address: 'شارع الزبيري، جوار البنك', notes: '' },
      items: [{ variantId: variant.id, qty: -3 }],
    },
  });
  assert.equal(negative.status, 400);

  // Valid order.
  const order = await client.request('POST', '/api/orders', {
    body: {
      customer: { name: 'عميلة اختبار', phone: '771234567', city: 'صنعاء', address: 'شارع الزبيري، جوار البنك', notes: '=1+1' },
      items: [{ variantId: variant.id, qty: 1 }],
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  assert.match(order.data.orderNo, /^WTN-\d{8}-\d{4}$/);
  assert.equal(order.data.total, 31000 + settings.deliveryFee);
  assert.match(order.data.whatsappUrl, /^https:\/\/wa\.me\/\d+\?text=/);
  const decoded = decodeURIComponent(order.data.whatsappUrl.split('?text=')[1]);
  assert.ok(decoded.includes(order.data.orderNo));
  assert.ok(decoded.includes('الإجمالي'));
  assert.ok(decoded.includes('مقاس 24/58'));
  assert.equal(decoded.includes('لون'), false);

  const beforeConfirm = (await admin.request('GET', '/api/admin/products')).data.items.find((p) => p.id === testProduct.id);
  assert.equal(beforeConfirm.variants.find((v) => v.id === variant.id).size, '24/58');

  // Order is visible in admin list (search).
  const list = await admin.request('GET', `/api/admin/orders?q=${encodeURIComponent(order.data.orderNo)}`);
  assert.equal(list.status, 200);
  assert.equal(list.data.items.length, 1);
  const orderId = list.data.items[0].id;
  assert.equal(list.data.items[0].status, 'new');

  // Status changes do not perform stock operations.
  const confirm = await admin.request('PATCH', `/api/admin/orders/${orderId}/status`, { body: { status: 'confirmed' } });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  assert.equal(confirm.data.order.stock_deducted, 0);
  const afterConfirm = (await admin.request('GET', '/api/admin/products')).data.items.find((p) => p.id === testProduct.id);
  assert.equal(afterConfirm.variants.find((v) => v.id === variant.id).size, '24/58');

  const cancel = await admin.request('PATCH', `/api/admin/orders/${orderId}/status`, { body: { status: 'cancelled' } });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.data.order.stock_deducted, 0);
  const cancelAgain = await admin.request('PATCH', `/api/admin/orders/${orderId}/status`, { body: { status: 'cancelled' } });
  assert.equal(cancelAgain.status, 200);
  const afterCancel = (await admin.request('GET', '/api/admin/products')).data.items.find((p) => p.id === testProduct.id);
  assert.equal(afterCancel.variants.find((v) => v.id === variant.id).size, '24/58');
});

test('multiple pending orders can be confirmed without inventory limits', async () => {
  const client = await createShopper('no-inventory');
  const variant = testProduct.variants.find((v) => v.size === '24/58');
  const customer = { name: 'عميلة ثانية', phone: '773333333', city: 'عدن', address: 'المنصورة، شارع كالتكس', notes: '' };

  const first = await client.request('POST', '/api/orders', { body: { customer, items: [{ variantId: variant.id, qty: 2 }] } });
  const second = await client.request('POST', '/api/orders', { body: { customer, items: [{ variantId: variant.id, qty: 1 }] } });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);

  const orders = (await admin.request('GET', '/api/admin/orders?status=new')).data.items;
  const firstOrder = orders.find((o) => o.order_no === first.data.orderNo);
  const secondOrder = orders.find((o) => o.order_no === second.data.orderNo);
  assert.ok(firstOrder && secondOrder);

  const confirmFirst = await admin.request('PATCH', `/api/admin/orders/${firstOrder.id}/status`, { body: { status: 'confirmed' } });
  assert.equal(confirmFirst.status, 200);
  const confirmSecond = await admin.request('PATCH', `/api/admin/orders/${secondOrder.id}/status`, { body: { status: 'confirmed' } });
  assert.equal(confirmSecond.status, 200);
  assert.equal(confirmFirst.data.order.stock_deducted, 0);
  assert.equal(confirmSecond.data.order.stock_deducted, 0);

  await admin.request('PATCH', `/api/admin/orders/${firstOrder.id}/status`, { body: { status: 'cancelled' } });
});

/* ---------------- Injection, XSS, CSV ---------------- */

test('SQL injection attempts are treated as plain data', async () => {
  const client = new Client();
  const sqli = await client.request('GET', `/api/products?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(sqli.status, 200);
  assert.equal(sqli.data.items.length, 0);

  const badCategory = await client.request('GET', `/api/products?category=${encodeURIComponent("classic' OR '1'='1")}`);
  assert.equal(badCategory.status, 400);

  const badIds = await client.request('GET', '/api/products?ids=1%20OR%201=1');
  assert.equal(badIds.status, 400);

  const badLogin = await new Client().request('POST', '/api/admin/login', {
    body: { identifier: "admin' --", password: 'whatever' },
  });
  assert.equal(badLogin.status, 401);
});

test('XSS payloads are stored as text and CSV export neutralizes formula cells', async () => {
  const client = await createShopper('xss');
  const payloadName = '<img src=x onerror=alert(1)>';
  const order = await client.request('POST', '/api/orders', {
    body: {
      customer: {
        name: payloadName,
        phone: '+967 77 123 4567',
        city: 'تعز',
        address: 'الحوبان، جوار الدائرة الجمركية',
        notes: '=HYPERLINK("http://evil.example","اضغطي")',
      },
      items: [{ variantId: testProduct.variants.find((v) => v.size === '24/58').id, qty: 1 }],
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.data));

  const list = await admin.request('GET', `/api/admin/orders?q=${encodeURIComponent(order.data.orderNo)}`);
  const stored = list.data.items[0];
  assert.equal(stored.customer_name, payloadName);

  const csvRes = await admin.request('GET', `/api/admin/orders/export.csv?q=${encodeURIComponent(order.data.orderNo)}`, {
    raw: true,
    csrf: false,
  });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);
  const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
  assert.deepEqual([...csvBytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'CSV must start with a UTF-8 BOM');
  const csv = new TextDecoder('utf-8').decode(csvBytes);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil.example"",""اضغطي"")"`), 'formula cell must be prefixed and quoted');
  assert.ok(csv.includes('"<img src=x onerror=alert(1)>"'));
});

/* ---------------- Categories, collections, testimonials, settings ---------------- */

test('admin can manage categories, collections, testimonials and settings', async () => {
  const cat = await admin.request('POST', '/api/admin/categories', {
    body: { name: 'تصنيف تجريبي', slug: 'test-cat', sort: 9 },
  });
  assert.equal(cat.status, 201, JSON.stringify(cat.data));
  const catId = cat.data.category.id;
  const dup = await admin.request('POST', '/api/admin/categories', { body: { name: 'مكرر', slug: 'test-cat', sort: 1 } });
  assert.equal(dup.status, 409);

  const upd = await admin.request('PUT', `/api/admin/categories/${catId}`, {
    body: { name: 'تصنيف تجريبي محدث', slug: 'test-cat', sort: 8 },
  });
  assert.equal(upd.status, 200);
  const del = await admin.request('DELETE', `/api/admin/categories/${catId}`);
  assert.equal(del.status, 200);

  // cannot delete a category that still has products
  const delInUse = await admin.request('DELETE', '/api/admin/categories/1');
  assert.equal(delInUse.status, 409);
  assert.equal(delInUse.data.error.code, 'CATEGORY_IN_USE');

  const col = await admin.request('POST', '/api/admin/collections', {
    body: { title: 'فصل تجريبي', story: 'حكاية تجريبية', coverImage: null, sort: 5 },
  });
  assert.equal(col.status, 201, JSON.stringify(col.data));
  const colUpd = await admin.request('PUT', `/api/admin/collections/${col.data.collection.id}`, {
    body: { title: 'فصل تجريبي محدث', story: 'حكاية', coverImage: null, sort: 5 },
  });
  assert.equal(colUpd.status, 200);
  assert.equal((await admin.request('DELETE', `/api/admin/collections/${col.data.collection.id}`)).status, 200);

  const t = await admin.request('POST', '/api/admin/testimonials', {
    body: { customerName: 'عميلة تجريبية', body: 'رأي تجريبي جميل جداً', isVisible: false },
  });
  assert.equal(t.status, 201);
  const visible = (await new Client().request('GET', '/api/testimonials')).data.items;
  assert.ok(!visible.some((x) => x.customer_name === 'عميلة تجريبية'));
  const tUpd = await admin.request('PUT', `/api/admin/testimonials/${t.data.testimonial.id}`, {
    body: { customerName: 'عميلة تجريبية', body: 'رأي تجريبي جميل جداً', isVisible: true },
  });
  assert.equal(tUpd.status, 200);
  assert.equal((await admin.request('DELETE', `/api/admin/testimonials/${t.data.testimonial.id}`)).status, 200);

  const badSettings = await admin.request('PUT', '/api/admin/settings', { body: { whatsapp_number: 'abc' } });
  assert.equal(badSettings.status, 400);
  const settings = await admin.request('PUT', '/api/admin/settings', {
    body: {
      whatsapp_number: '967771112223',
      delivery_fee: 2500,
      hero_title: 'عنوان تجريبي للهيرو',
      hero_kicker: 'عبارة تجريبية',
      hero_subtitle: 'نص تعريفي تجريبي',
      announcement: 'إعلان تجريبي',
      currency: 'ر.ي',
    },
  });
  assert.equal(settings.status, 200, JSON.stringify(settings.data));
  const pub = (await new Client().request('GET', '/api/settings/public')).data;
  assert.equal(pub.deliveryFee, 2500);
  assert.equal(pub.whatsappNumber, '967771112223');
  assert.equal(pub.heroTitle, 'عنوان تجريبي للهيرو');
});

/* ---------------- Password change & recovery codes & logout ---------------- */

test('password change requires the current password and revokes other sessions', async () => {
  const wrong = await admin.request('POST', '/api/admin/password', {
    body: { currentPassword: 'not-the-password', newPassword: 'A-New-Long-Password-2026' },
  });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.data.error.code, 'WRONG_PASSWORD');

  const tooShort = await admin.request('POST', '/api/admin/password', {
    body: { currentPassword: ADMIN_PASS, newPassword: 'short' },
  });
  assert.equal(tooShort.status, 400);

  // Second session to verify it is revoked on password change.
  const otherDevice = new Client();
  const otherLogin = await otherDevice.request('POST', '/api/admin/login', { body: { identifier: ADMIN_USER, password: ADMIN_PASS } });
  assert.equal(otherLogin.status, 200);
  assert.equal((await otherDevice.request('GET', '/api/admin/me')).status, 200);

  const newPassword = 'Wateen-New-Long-Password-2026';
  const changed = await admin.request('POST', '/api/admin/password', {
    body: { currentPassword: ADMIN_PASS, newPassword },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));

  // Current session stays valid, other sessions are gone.
  assert.equal((await admin.request('GET', '/api/admin/me')).status, 200);
  assert.equal((await otherDevice.request('GET', '/api/admin/me')).status, 401);

  // Login with the new password works directly.
  const relogin = new Client();
  const login = await relogin.request('POST', '/api/admin/login', { body: { identifier: ADMIN_USER, password: newPassword } });
  assert.equal(login.status, 200);
  assert.equal((await relogin.request('GET', '/api/admin/me')).status, 200);

  // Logout invalidates the session.
  const out = await relogin.request('POST', '/api/admin/logout');
  assert.equal(out.status, 200);
  assert.equal((await relogin.request('GET', '/api/admin/me')).status, 401);
});

/* ---------------- Brute-force lockout (AUT-3) ---------------- */

test('login is locked for 15 minutes after 5 failed attempts', async () => {
  const client = new Client();
  const username = 'lockout-target';
  for (let i = 0; i < 4; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await client.request('POST', '/api/admin/login', { body: { identifier: username, password: 'wrong-password-123' } });
    assert.equal(res.status, 401);
  }
  const fifth = await client.request('POST', '/api/admin/login', { body: { identifier: username, password: 'wrong-password-123' } });
  assert.equal(fifth.status, 429);
  assert.equal(fifth.data.error.code, 'ACCOUNT_LOCKED');

  const sixth = await client.request('POST', '/api/admin/login', { body: { identifier: username, password: 'wrong-password-123' } });
  assert.equal(sixth.status, 429);
  const message = sixth.data.error.message;
  assert.match(message, /15|دقيقة/);
});

/* ---------------- Customer accounts, protected checkout, reviews ---------------- */

test('guests can browse but must sign in to order; sessions last long and are per account', async () => {
  const guest = new Client();
  const products = await guest.request('GET', '/api/products');
  assert.equal(products.status, 200);

  const guestOrder = await guest.request('POST', '/api/orders', {
    body: {
      customer: { name: 'زائرة', phone: '771234567', city: 'صنعاء', address: 'شارع الزبيري', notes: '' },
      items: [{ variantId: testProduct.variants.find((v) => v.size === '24/58').id, qty: 1 }],
    },
  });
  assert.equal(guestOrder.status, 401);
  assert.equal(guestOrder.data.error.code, 'UNAUTHENTICATED');

  const meGuest = await guest.request('GET', '/api/auth/me');
  assert.equal(meGuest.data.user, null);

  // Duplicate email is rejected.
  const dup = new Client();
  const first = await dup.request('POST', '/api/auth/register', {
    body: { name: 'أمل', email: 'dup-test@example.com', phone: '', password: 'Shopper-Pass-2026' },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.user.type, 'user');
  assert.equal(first.data.user.role, 'customer');
  const duplicate = await new Client().request('POST', '/api/auth/register', {
    body: { name: 'أمل ثانية', email: 'DUP-TEST@example.com', phone: '', password: 'Shopper-Pass-2026' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, 'EMAIL_TAKEN');

  // Long-lived auth token (one year).
  assert.ok(dup.token, 'token should be issued');

  // The account can sign out and back in with email + password.
  const out = await dup.request('POST', '/api/auth/logout', { body: {} });
  assert.equal(out.status, 200);
  const login = await new Client().request('POST', '/api/auth/login', {
    body: { identifier: 'dup-test@example.com', password: 'Shopper-Pass-2026' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.email, 'dup-test@example.com');
});

test('customers see only their own orders in طلباتي with tracking status', async () => {
  const variant = testProduct.variants.find((v) => v.size === '24/58');
  const customerA = await createShopper('mine-a');
  const customerB = await createShopper('mine-b');
  const order = await customerA.request('POST', '/api/orders', {
    body: {
      customer: { name: 'عميلة أ', phone: '771234567', city: 'صنعاء', address: 'شارع الزبيري، جوار البنك', notes: '' },
      items: [{ variantId: variant.id, qty: 1 }],
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.data));

  const mine = await customerA.request('GET', '/api/account/orders');
  assert.equal(mine.status, 200);
  const found = mine.data.items.find((o) => o.order_no === order.data.orderNo);
  assert.ok(found, 'order must belong to the signed-in customer');
  assert.equal(found.status, 'new');

  const other = await customerB.request('GET', '/api/account/orders');
  assert.equal(other.status, 200);
  assert.equal(other.data.items.length, 0);
  const peek = await customerB.request('GET', `/api/account/orders/${found.id}`);
  assert.equal(peek.status, 404);

  // Admin moves the order to «تم الشراء» then «جاري التوصيل» — visible to the owner.
  const confirm = await admin.request('PATCH', `/api/admin/orders/${found.id}/status`, { body: { status: 'confirmed' } });
  assert.equal(confirm.status, 200);
  const shipping = await admin.request('PATCH', `/api/admin/orders/${found.id}/status`, { body: { status: 'shipped' } });
  assert.equal(shipping.status, 200);
  const updated = await customerA.request('GET', '/api/account/orders');
  const tracked = updated.data.items.find((o) => o.id === found.id);
  assert.equal(tracked.status, 'shipped');
  assert.equal(tracked.stock_deducted, 0);

  await admin.request('PATCH', `/api/admin/orders/${found.id}/status`, { body: { status: 'cancelled' } });
  await admin.request('PATCH', `/api/admin/orders/${found.id}/status`, { body: { status: 'cancelled' } });
});

test('reviews are tied to a customer account and only allowed once per product', async () => {
  const client = await createShopper('review');
  const slug = 'ward-al-dimashq';

  const guestReview = await new Client().request('POST', `/api/products/${slug}/reviews`, {
    body: { rating: 5, body: 'رائعة' },
  });
  assert.equal(guestReview.status, 401);

  const tooHigh = await client.request('POST', `/api/products/${slug}/reviews`, {
    body: { rating: 6, body: '' },
  });
  assert.equal(tooHigh.status, 400);

  const created = await client.request('POST', `/api/products/${slug}/reviews`, {
    body: { rating: 5, body: 'الخامة ممتازة والتطريز جميل' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.summary.count, 1);
  assert.equal(created.data.summary.avg, 5);
  assert.ok(created.data.myReview);

  const second = await client.request('POST', `/api/products/${slug}/reviews`, {
    body: { rating: 4, body: 'مرة ثانية' },
  });
  assert.equal(second.status, 409);
  assert.equal(second.data.error.code, 'ALREADY_REVIEWED');

  // Public listing shows the real rating summary and does not leak reviewer email.
  const publicList = await new Client().request('GET', '/api/products?q=' + encodeURIComponent('وَرْد الدمشق'));
  const item = publicList.data.items.find((p) => p.slug === slug);
  assert.ok(item.ratingCount >= 1);
  assert.ok(item.ratingAvg > 0);
  const reviews = await new Client().request('GET', `/api/products/${slug}/reviews`);
  assert.equal(reviews.status, 200);
  assert.ok(reviews.data.items.some((r) => r.body === 'الخامة ممتازة والتطريز جميل'));
  assert.ok(!JSON.stringify(reviews.data).includes('@example.com'));
});

