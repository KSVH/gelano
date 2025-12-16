// lib/cartBadge.ts
import * as SecureStore from "expo-secure-store";

let countCache = 0;
const subs = new Set<(n: number) => void>();

export async function initCartBadge() {
  try {
    const s = await SecureStore.getItemAsync("cartBadge");
    countCache = s ? Number(s) || 0 : 0;
    subs.forEach((cb) => cb(countCache));
  } catch { }
}

export function getCartBadge(): number {
  return countCache;
}

export async function setCartBadge(n: number) {
  countCache = Math.max(0, n | 0);
  try { await SecureStore.setItemAsync("cartBadge", String(countCache)); } catch { }
  subs.forEach((cb) => cb(countCache));
}

export async function incCartBadge(delta = 1) {
  setCartBadge(countCache + delta);
}

export function subscribeCartBadge(cb: (n: number) => void) {
  subs.add(cb);
  cb(countCache); // push current
  return () => subs.delete(cb);
}