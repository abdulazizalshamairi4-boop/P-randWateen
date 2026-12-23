import { readStore, writeStore, STORE_KEYS } from './store.js';

let cache = null;

function normalize(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0))];
}

export function getFavorites() {
  if (cache === null) cache = normalize(readStore(STORE_KEYS.favorites, []));
  return cache;
}

export function isFavorite(productId) {
  return getFavorites().includes(Number(productId));
}

export function getFavoritesCount() {
  return getFavorites().length;
}

function commit(list) {
  cache = normalize(list);
  writeStore(STORE_KEYS.favorites, cache);
  window.dispatchEvent(
    new CustomEvent('wateen:favorites-changed', { detail: { ids: [...cache], count: cache.length } }),
  );
}

export function addFavorite(productId) {
  const id = Number(productId);
  if (!isFavorite(id)) commit([id, ...getFavorites()]);
}

export function removeFavorite(productId) {
  const id = Number(productId);
  commit(getFavorites().filter((n) => n !== id));
}

/** Returns true when the product was added, false when it was removed. */
export function toggleFavorite(productId) {
  const id = Number(productId);
  if (isFavorite(id)) {
    removeFavorite(id);
    return false;
  }
  addFavorite(id);
  return true;
}
