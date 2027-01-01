import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../middleware/logger.js';
import { AppError } from '../middleware/errors.js';

/**
 * Direct-to-storage uploads (Enzonic Rapidfile Upload API).
 * The file bytes never pass through this server. The server only signs the
 * upload and later verifies the CDN link before saving it to the database.
 */
export const MAX_DIRECT_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_DIRECT_VIDEO_BYTES = 50 * 1024 * 1024;

export const RAPIDFILE_CDN_RE =
  /^https:\/\/cdn\.rapidfile\.cc\/([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9._-]{1,120})$/;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs a storage call again on network errors, timeouts, 429 and 5xx. */
async function retryStorage(fn, attempts = 3) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(500 * attempt);
    try {
      const res = await fn();
      if (res.status === 429 || res.status >= 500) {
        lastError = new Error(`Storage answered ${res.status}`);
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

const IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/pjpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/avif', 'avif'],
  ['image/heic', 'heic'],
  ['image/heif', 'heif'],
]);
const IMAGE_EXTENSIONS = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['avif', 'image/avif'],
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
]);
const VIDEO_TYPES = new Map([
  ['video/mp4', 'mp4'],
  ['video/webm', 'webm'],
  ['video/quicktime', 'mov'],
]);
const VIDEO_EXTENSIONS = new Map([
  ['mp4', 'video/mp4'],
  ['webm', 'video/webm'],
  ['mov', 'video/quicktime'],
]);

export function directUploadsEnabled() {
  return Boolean(env.rapidfileKey);
}

export function resolveMediaType(kind, rawType, rawName) {
  const mime = String(rawType || '').toLowerCase().trim();
  const ext = String(rawName || '').toLowerCase().split('.').pop() || '';
  if (kind === 'image') {
    if (IMAGE_TYPES.has(mime)) {
      return {
        type: mime === 'image/jpg' || mime === 'image/pjpeg' ? 'image/jpeg' : mime,
        ext: IMAGE_TYPES.get(mime),
        maxBytes: MAX_DIRECT_IMAGE_BYTES,
      };
    }
    if (IMAGE_EXTENSIONS.has(ext)) {
      return { type: IMAGE_EXTENSIONS.get(ext), ext, maxBytes: MAX_DIRECT_IMAGE_BYTES };
    }
    return null;
  }
  if (kind === 'video') {
    if (VIDEO_TYPES.has(mime)) return { type: mime, ext: VIDEO_TYPES.get(mime), maxBytes: MAX_DIRECT_VIDEO_BYTES };
    if (VIDEO_EXTENSIONS.has(ext)) return { type: VIDEO_EXTENSIONS.get(ext), ext, maxBytes: MAX_DIRECT_VIDEO_BYTES };
  }
  return null;
}

/**
 * Creates a signed Rapidfile upload for one image or video.
 */
export async function createDirectUpload({ kind, name, size, type }) {
  if (!env.rapidfileKey) {
    throw new AppError(
      503,
      'UPLOAD_STORAGE_NOT_CONFIGURED',
      'تخزين الملفات غير مُفعّل. أضيفي RAPIDFILE_SECRET_KEY إلى متغيرات البيئة.',
    );
  }
  const resolved = resolveMediaType(kind, type, name);
  if (!resolved) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      kind === 'image'
        ? 'الصور المسموحة: JPEG/JPG أو PNG أو WebP أو AVIF أو HEIC/HEIF'
        : 'الفيديوهات المسموحة: MP4 أو WebM أو MOV',
    );
  }
  if (!Number.isInteger(size) || size <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'حجم الملف غير صالح');
  }
  if (size > resolved.maxBytes) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      kind === 'image'
        ? `حجم الصورة يتجاوز الحد المسموح (${Math.round(resolved.maxBytes / (1024 * 1024))} ميجابايت)`
        : `حجم الفيديو يتجاوز الحد المسموح (${Math.round(resolved.maxBytes / (1024 * 1024))} ميجابايت)`,
    );
  }

  const safeName = `${kind === 'image' ? 'image' : 'video'}-${crypto.randomBytes(8).toString('hex')}.${resolved.ext}`;
  let res;
  try {
    res = await retryStorage(() => fetch(`${env.rapidfileApiUrl}/uploads`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.rapidfileKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        name: safeName,
        size,
        type: resolved.type,
        acl: 'public',
        metadata: { app: 'wateen', kind },
      }),
      signal: AbortSignal.timeout(20_000),
    }));
  } catch (err) {
    logger.warn({ err }, 'rapidfile create upload failed');
    throw new AppError(502, 'UPLOAD_STORAGE_ERROR', 'تعذر تجهيز رفع الملف. حاولي مرة أخرى.');
  }

  if (res.status === 429) {
    throw new AppError(429, 'UPLOAD_BUSY', 'خدمة رفع الملفات مشغولة. انتظري قليلاً ثم حاولي مرة أخرى.');
  }
  if (res.status === 401 || res.status === 403) {
    logger.error({ status: res.status }, 'rapidfile key rejected');
    throw new AppError(500, 'UPLOAD_STORAGE_AUTH', 'إعدادات تخزين الملفات غير صحيحة.');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    logger.warn({ status: res.status, body: body.slice(0, 300) }, 'rapidfile create upload error');
    throw new AppError(502, 'UPLOAD_STORAGE_ERROR', 'تعذر تجهيز رفع الملف. حاولي مرة أخرى.');
  }

  const data = await res.json().catch(() => null);
  const upload = data?.upload;
  const hasPut = Boolean(upload?.url);
  const hasMultipart = upload?.method === 'MULTIPART' && Boolean(upload?.partUrl && upload?.completeUrl);
  if (!data?.file?.id || (!hasPut && !hasMultipart)) {
    throw new AppError(502, 'UPLOAD_STORAGE_ERROR', 'رد غير متوقع من خدمة رفع الملفات.');
  }
  return {
    storage: 'rapidfile',
    file: { id: data.file.id, name: data.file.name, url: data.file.url },
    upload: data.upload,
  };
}

async function sendBufferToUpload(upload, buffer) {
  if (upload.method === 'PUT') {
    const res = await retryStorage(() => fetch(upload.url, {
      method: 'PUT',
      body: buffer,
      signal: AbortSignal.timeout(90_000),
    }));
    if (!res.ok) throw new Error(`Rapidfile PUT failed (${res.status})`);
    return;
  }
  if (upload.method === 'MULTIPART') {
    const { partSize, partCount, partUrl, completeUrl } = upload;
    const parts = [];
    for (let i = 0; i < partCount; i += 1) {
      const part = buffer.subarray(i * partSize, Math.min(buffer.length, (i + 1) * partSize));
      // eslint-disable-next-line no-await-in-loop
      const res = await retryStorage(() => fetch(partUrl.replace('{n}', String(i + 1)), {
        method: 'PUT',
        body: part,
        signal: AbortSignal.timeout(90_000),
      }));
      if (!res.ok) throw new Error(`Rapidfile part ${i + 1} failed (${res.status})`);
      parts.push({ partNumber: i + 1, etag: res.headers.get('etag') || '' });
    }
    const res = await retryStorage(() => fetch(completeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parts }),
      signal: AbortSignal.timeout(30_000),
    }));
    if (!res.ok) throw new Error(`Rapidfile complete failed (${res.status})`);
    return;
  }
  throw new Error(`Unknown upload method ${upload.method}`);
}

/**
 * Uploads a file buffer from this server to Rapidfile. Used as a fallback when
 * the phone/browser cannot reach the storage host directly.
 */
export async function uploadBufferDirect(buffer, { kind, name, type }) {
  const created = await createDirectUpload({ kind, name, size: buffer.length, type });
  try {
    await sendBufferToUpload(created.upload, buffer);
  } catch (err) {
    logger.warn({ err, kind }, 'rapidfile server upload failed');
    throw new AppError(502, 'UPLOAD_STORAGE_ERROR', 'تعذر رفع الملف. حاولي مرة أخرى.');
  }
  const rawUrl = created.file?.url || `https://cdn.rapidfile.cc/${created.file.id}/${created.file.name}`;
  const url = await verifyRemoteUpload(rawUrl, kind);
  return { storage: 'rapidfile', url };
}

/**
 * Verifies that a CDN link belongs to this app and matches the expected media kind.
 * Returns the canonical link to store in the database.
 */
export async function verifyRemoteUpload(rawUrl, kind) {
  const url = String(rawUrl || '').trim();
  const match = RAPIDFILE_CDN_RE.exec(url);
  if (!match) throw new AppError(400, 'INVALID_UPLOAD_URL', 'رابط الملف غير صالح');
  if (!env.rapidfileKey) {
    throw new AppError(
      503,
      'UPLOAD_STORAGE_NOT_CONFIGURED',
      'تخزين الملفات غير مُفعّل. أضيفي RAPIDFILE_SECRET_KEY إلى متغيرات البيئة.',
    );
  }
  const id = match[1];
  let res = null;
  let lastError = null;
  let file = null;
  let notReady = false;
  // A fresh upload can need a moment before the storage API lists it and before
  // its status becomes "ready" (for example while the file is still scanning).
  // Retry a few times and wait for the ready status before saving the link.
  const maxAttempts = 6;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (attempt > 0) await sleep(500 * attempt);
    try {
      // eslint-disable-next-line no-await-in-loop
      res = await fetch(`${env.rapidfileApiUrl}/files/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${env.rapidfileKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      lastError = err;
      res = null;
      continue;
    }
    if (res.status === 404 || res.status === 429 || res.status >= 500) continue;
    if (!res.ok) break;
    const data = await res.json().catch(() => null);
    const candidate = data?.file ?? data;
    if (!candidate || candidate.id !== id) {
      notReady = false;
      continue;
    }
    const status = String(candidate.status || '').toLowerCase();
    if (!status || status === 'ready') {
      file = candidate;
      break;
    }
    // Still uploading or being scanned: ask again after a short wait.
    notReady = true;
  }
  if (!file) {
    if (res?.status === 404) throw new AppError(400, 'INVALID_UPLOAD_URL', 'الملف المرفوع غير موجود');
    if (notReady) {
      throw new AppError(502, 'UPLOAD_NOT_READY', 'الملف المرفوع قيد المعالجة. حاولي حفظه مرة أخرى بعد لحظات.');
    }
    logger.warn({ err: lastError, status: res?.status, id }, 'rapidfile verify failed');
    throw new AppError(502, 'UPLOAD_VERIFY_FAILED', 'تعذر التحقق من الملف المرفوع. حاولي مرة أخرى.');
  }
  const type = String(file.type || '').toLowerCase();
  const typeOk = kind === 'image' ? type.startsWith('image/') : type.startsWith('video/');
  if (!typeOk) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      kind === 'image' ? 'الملف المرفوع ليس صورة صالحة' : 'الملف المرفوع ليس فيديو صالحاً',
    );
  }
  return typeof file.url === 'string' && RAPIDFILE_CDN_RE.test(file.url) ? file.url : url;
}

/**
 * Deletes a file from the CDN. Best effort: a failure never blocks deleting the database row.
 */
export async function deleteRemoteUpload(rawUrl) {
  const match = RAPIDFILE_CDN_RE.exec(String(rawUrl || '').trim());
  if (!match || !env.rapidfileKey) return false;
  try {
    const res = await fetch(`${env.rapidfileApiUrl}/files/${encodeURIComponent(match[1])}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${env.rapidfileKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok && res.status !== 404) {
      logger.warn({ status: res.status, id: match[1] }, 'rapidfile delete failed');
    }
    return res.ok;
  } catch (err) {
    logger.warn({ err, id: match[1] }, 'rapidfile delete failed');
    return false;
  }
}
