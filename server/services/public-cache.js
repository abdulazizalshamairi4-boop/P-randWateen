/**
 * Tiny in-memory cache for public store data.
 * Remote libSQL queries take ~200ms each; caching keeps repeat page loads fast.
 * The cache is cleared after any successful write so admin edits show at once.
 */
const TTL_MS = 60_000;
const MAX_ENTRIES = 300;
const store = new Map();

export function getCached(key) {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expires) {
    store.delete(key);
    return undefined;
  }
  return hit.value;
}

export function setCached(key, value) {
  if (store.size >= MAX_ENTRIES) store.clear();
  store.set(key, { value, expires: Date.now() + TTL_MS });
}

export function clearPublicCache() {
  store.clear();
}
