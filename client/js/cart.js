import { readStore, writeStore, STORE_KEYS } from './store.js';

let cache = null;

function normalize(list) {
  if (!Array.isArray(list)) return [];
  const map = new Map();
  for (const item of list) {
    const variantId = Number(item?.variantId);
    const qty = Number(item?.qty);
    if (!Number.isInteger(variantId) || variantId <= 0) continue;
    if (!Number.isInteger(qty) || qty <= 0) continue;
    map.set(variantId, Math.min((map.get(variantId) || 0) + qty, 20));
  }
  return [...map.entries()].map(([variantId, qty]) => ({ variantId, qty }));
}

export function getCart() {
  if (cache === null) cache = normalize(readStore(STORE_KEYS.cart, []));
  return cache;
}

export function getCartCount() {
  return getCart().reduce((sum, item) => sum + item.qty, 0);
}

function commit(list) {
  cache = normalize(list);
  writeStore(STORE_KEYS.cart, cache);
  window.dispatchEvent(
    new CustomEvent('wateen:cart-changed', { detail: { items: cache.map((i) => ({ ...i })), count: getCartCount() } }),
  );
}

export function addToCart(variantId, qty = 1) {
  const id = Number(variantId);
  const addQty = Math.max(0, Number(qty) || 0);
  if (!Number.isInteger(id) || id <= 0 || addQty <= 0) return;
  const list = getCart().map((i) => ({ ...i }));
  const existing = list.find((i) => i.variantId === id);
  if (existing) existing.qty = Math.min(existing.qty + addQty, 20);
  else list.push({ variantId: id, qty: Math.min(addQty, 20) });
  commit(list);
}

export function setCartQty(variantId, qty) {
  const id = Number(variantId);
  const nextQty = Math.max(0, Math.min(20, Number(qty) || 0));
  const list = getCart().map((i) => ({ ...i }));
  const existing = list.find((i) => i.variantId === id);
  if (!existing) return;
  if (nextQty === 0) {
    commit(list.filter((i) => i.variantId !== id));
    return;
  }
  existing.qty = nextQty;
  commit(list);
}

export function removeFromCart(variantId) {
  const id = Number(variantId);
  commit(getCart().filter((i) => i.variantId !== id));
}

export function clearCart() {
  commit([]);
}
