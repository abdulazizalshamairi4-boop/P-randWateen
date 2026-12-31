/*!
 * Rapidfile Upload API — browser SDK v1.0.0
 * https://api.rapidfile.cc/docs
 * (c) 2026 Enzonic LLC. MIT License.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 * permit persons to whom the Software is furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 * WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Usage:
 *   import { uploadFile } from 'https://api.rapidfile.cc/sdk.js';
 *   const file = await uploadFile(input.files[0], { getUpload: '/api/upload', onProgress: (p) => console.log(p.percent) });
 *
 * `getUpload` is your own server endpoint (a URL that receives {name,size,type} as JSON) or a function returning the
 * JSON of `POST https://api.rapidfile.cc/v1/uploads`. Your secret key never reaches the browser.
 */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const abortError = () => new DOMException('Upload aborted', 'AbortError');

export class UploadError extends Error {
  constructor(message, status = 0, code = 'upload_failed') { super(message); this.name = 'UploadError'; this.status = status; this.code = code; }
}

/** PUT or POST a body with XHR (for upload progress). Resolves with { json, etag }. */
function send(method, url, body, { signal, onProgress, json, timeout = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    // A stalled request on a weak mobile link must fail so the retry can start.
    xhr.timeout = timeout;
    if (json) xhr.setRequestHeader('Content-Type', 'application/json');
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve({ json: data, etag: data.etag || xhr.getResponseHeader('ETag') });
      else reject(new UploadError(data.message || `Upload failed (${xhr.status})`, xhr.status, data.error));
    };
    xhr.onerror = () => { signal?.removeEventListener('abort', onAbort); reject(new UploadError('Network error', 0, 'network_error')); };
    xhr.ontimeout = () => { signal?.removeEventListener('abort', onAbort); reject(new UploadError('Upload timed out', 0, 'timeout')); };
    xhr.onabort = () => reject(abortError());
    xhr.send(json ? JSON.stringify(json) : body);
  });
}

/** Retries network errors, 429 and 5xx with exponential backoff. */
async function withRetry(fn, retries, signal) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (err) {
      const retryable = err instanceof UploadError && (err.status === 0 || err.status === 429 || err.status >= 500);
      if (!retryable || attempt >= retries || signal?.aborted) throw err;
      await sleep(Math.min(8000, 500 * 2 ** attempt) + Math.random() * 250);
    }
  }
}

async function requestUpload(file, getUpload) {
  if (typeof getUpload === 'function') return getUpload(file);
  if (typeof getUpload !== 'string') throw new UploadError('uploadFile needs a getUpload option', 0, 'missing_get_upload');
  let res;
  try {
    res = await fetch(getUpload, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ name: file.name, size: file.size, type: file.type || 'application/octet-stream' }),
    });
  } catch {
    // Same shape as a dropped storage request, so withRetry can try again.
    throw new UploadError('Network error', 0, 'network_error');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new UploadError(data.message || `Could not create the upload (${res.status})`, res.status, data.error);
  return data;
}

/**
 * Uploads one File/Blob straight to Rapidfile and resolves with the ready ApiFile.
 * @param {File|Blob} file
 * @param {{ getUpload: string | ((file: File) => Promise<{file: object, upload: object}>),
 *           onProgress?: (p: {loaded: number, total: number, percent: number}) => void,
 *           signal?: AbortSignal, concurrency?: number, retries?: number }} opts
 */
export async function uploadFile(file, opts = {}) {
  const { getUpload, onProgress, signal, concurrency = 4, retries = 3 } = opts;
  if (signal?.aborted) throw abortError();
  const created = await withRetry(() => requestUpload(file, getUpload), retries, signal);
  const upload = created && created.upload;
  if (!upload) throw new UploadError(created?.message || 'getUpload did not return { file, upload }', 0, created?.error || 'bad_upload_response');
  const total = file.size;
  const report = (loaded) => onProgress?.({ loaded, total, percent: total ? Math.min(100, (loaded / total) * 100) : 100 });
  report(0);

  if (upload.method === 'PUT') {
    let current = created;
    const { json } = await withRetry(async () => {
      // A signed URL can expire or be used once. Each retry gets a fresh signature.
      if (current !== created) {
        const fresh = await requestUpload(file, getUpload);
        if (!fresh?.upload?.url || fresh.upload.method !== 'PUT') {
          throw new UploadError(fresh?.message || 'getUpload did not return a PUT upload', 0, fresh?.error || 'bad_upload_response');
        }
        current = fresh;
      }
      return send('PUT', current.upload.url, file, { signal, onProgress: report });
    }, retries, signal);
    report(total);
    return json.file || current.file || created.file;
  }
  if (upload.method !== 'MULTIPART') throw new UploadError(`Unknown upload method ${upload.method}`, 0, 'bad_upload_response');

  const { partSize, partCount, partUrl, completeUrl } = upload;
  const loaded = new Array(partCount).fill(0);
  const sum = () => loaded.reduce((a, b) => a + b, 0);
  const parts = new Array(partCount);
  let next = 0;
  const worker = async () => {
    while (next < partCount) {
      const i = next++;
      const blob = file.slice(i * partSize, Math.min(total, (i + 1) * partSize));
      const url = partUrl.replace('{n}', String(i + 1));
      const { etag } = await withRetry(() => {
        loaded[i] = 0;
        return send('PUT', url, blob, { signal, onProgress: (n) => { loaded[i] = n; report(sum()); } });
      }, retries, signal);
      loaded[i] = blob.size; report(sum());
      parts[i] = { partNumber: i + 1, etag };
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, partCount)) }, worker));
  const { json } = await withRetry(() => send('POST', completeUrl, null, { signal, json: { parts } }), retries, signal);
  report(total);
  return json.file || created.file;
}

/**
 * Uploads several files (a few at a time). Progress is reported for all files together.
 * Resolves with the ApiFiles in the same order. Options as uploadFile plus parallelFiles (default 2)
 * and onFileComplete(apiFile, index).
 */
export async function uploadFiles(files, opts = {}) {
  const list = Array.from(files);
  const { onProgress, onFileComplete, parallelFiles = 2, ...rest } = opts;
  const total = list.reduce((a, f) => a + f.size, 0);
  const loaded = new Array(list.length).fill(0);
  const results = new Array(list.length);
  let next = 0;
  const report = () => {
    const l = loaded.reduce((a, b) => a + b, 0);
    onProgress?.({ loaded: l, total, percent: total ? Math.min(100, (l / total) * 100) : 100 });
  };
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      results[i] = await uploadFile(list[i], { ...rest, onProgress: (p) => { loaded[i] = p.loaded; report(); } });
      onFileComplete?.(results[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(parallelFiles, list.length)) }, worker));
  return results;
}

export default { uploadFile, uploadFiles, UploadError };
