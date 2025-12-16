// api/api.ts
import Constants from 'expo-constants';
import * as SecureStore from "expo-secure-store";
import {
  listFmProductsAdmin,
  setProductActiveFm,
  updateProductFm,
} from "./fm";
import { getBackend } from "./login";

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, any>;

export const BASE = process.env.EXPO_PUBLIC_4D_BASE;
export { whoami } from "./login";

if (!BASE) {
  console.warn('EXPO_PUBLIC_4D_BASE introuvable. Vérifie .env(.local) OU app.json > expo.extra');
}

// Parse robuste pour voir les erreurs serveur
async function parse(r: Response) {
  const txt = await r.text();
  try { return JSON.parse(txt); } catch { return { __raw: txt }; }
}

// === AUTH ===

// POST /rest/$catalog/loginMobile
export async function login(userId: string, password: string) {
  try {
    const r = await fetch(`${BASE}/rest/$catalog/loginMobile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([{ userId, password }]),
    });
    const d = await parse(r);
    console.log("login status", r.status, d);
    const res = d.result ?? d;

    if (r.ok && res?.status === "ok" && res?.token) {
      await SecureStore.setItemAsync("token", res.token);
      if (res.userId != null) await SecureStore.setItemAsync("userId", String(res.userId));
      if (typeof res.isAdmin !== "undefined") {
        await SecureStore.setItemAsync("isAdmin", res.isAdmin ? "1" : "0");
      }
      return { ok: true, userId: String(res.userId ?? ""), isAdmin: !!res.isAdmin };
    }
    return { ok: false, message: res?.message ?? "Identifiants invalides" };
  } catch (e) {
    console.error("login error", e);
    return { ok: false, message: String(e) };
  }
}

export async function authHeaders(): Promise<Record<string, string>> {
  const t = await SecureStore.getItemAsync("token");
  const h: Record<string, string> = {};
  if (t) {
    h.Authorization = `Bearer ${t}`;
    h["X-Auth"] = t;
  }
  return h;
}

// POST /rest/$catalog/whoamiMobile
// export async function whoami() {
// const token = await SecureStore.getItemAsync("token");

// const headers: Record<string, string> = { "Content-Type": "application/json" };
// if (token) {
// // headers.Authorization = `Bearer ${token}`;
// // headers["X-Auth"] = token;
// }

// const body = token ? JSON.stringify([{ token }]) : "[]";
// const r = await fetch(`${BASE}/rest/$catalog/whoamiMobile`, {
// // method: "POST",
// // headers,
// // body,
// });

// const d = await parse(r);
// const res = d.result ?? d;
// const connected = !!res.connected;

// if (connected && typeof res.isAdmin !== "undefined") {
// // await SecureStore.setItemAsync("isAdmin", res.isAdmin ? "1" : "0");
// }

// return {
// // connected,
// // userId: res.userId ? String(res.userId) : undefined,
// // isAdmin: !!res.isAdmin,
// // reason: res.reason,
// };
// }

export async function logout() {
  try {
    await SecureStore.deleteItemAsync("token");
    return true;
  } catch {
    return false;
  }
}

// === EMPLOYES (identique à ton web, mais avec Authorization) ===
export type Employee = {
  ID: number;
  firstName: string | null;
  lastName: string | null;
  gender?: string | null;
  birthday?: string | null; // "YYYY-MM-DD"
  __KEY?: string; __STAMP?: number;
};

// "10!12!2002" | "!!2002-12-10!!" -> "2002-12-10"
export function from4DDate(d: any): string {
  if (d == null) return "";
  const s = String(d).trim();
  let m = s.match(/^!!(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})!(\d{1,2})!(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}
export const to4DDate = (v?: string | null) =>
  v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `!!${v}!!` : null;

export async function listEmployees(): Promise<Employee[]> {
  const h = await authHeaders();
  const r = await fetch(`${BASE}/rest/Employee?$top=50&$attributes=ID,firstName,lastName,gender,birthday`, { headers: h });
  const d = await parse(r);
  const ents = (d.__ENTITIES ?? []) as any[];
  return ents.map(e => ({
    ID: e.ID,
    firstName: e.firstName ?? null,
    lastName: e.lastName ?? null,
    gender: (e.gender ?? "").trim() || null,
    birthday: from4DDate(e.birthday) || null,
    __KEY: e.__KEY, __STAMP: e.__STAMP,
  }));
}

// --- à rajouter dans api/api.ts ---

export async function saveEmployee(e: Partial<Employee>): Promise<Employee> {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";

  // map champs -> format 4D
  const payload: any = {
    firstName: (e.firstName ?? "").trim() || null,
    lastName: (e.lastName ?? "").trim() || null,
    gender: (e.gender ?? "").trim() || null,
    birthday: to4DDate(e.birthday) // "!!YYYY-MM-DD!!" ou null
  };

  // update si on a __KEY + __STAMP
  if (e.__KEY && typeof e.__STAMP === "number") {
    payload.__KEY = e.__KEY;
    payload.__STAMP = e.__STAMP;
    // ID aussi si ton modèle l'exige (optionnel)
    if (typeof e.ID === "number") payload.ID = e.ID;
  }

  const r = await fetch(`${BASE}/rest/Employee/?$method=update`, {
    method: "POST",
    headers: h,
    body: JSON.stringify(payload),
  });

  const d = await parse(r);
  const res = (d.result ?? d) as any;

  if (!r.ok || res.__ERROR) {
    throw new Error((res.__ERROR?.[0]?.message as string) || "Échec sauvegarde");
  }

  // 4D renvoie l’entité créée/màj avec __KEY/__STAMP
  return {
    ID: res.ID ?? e.ID ?? 0,
    firstName: res.firstName ?? null,
    lastName: res.lastName ?? null,
    gender: (res.gender ?? "").trim() || null,
    birthday: from4DDate(res.birthday) || null,
    __KEY: res.__KEY,
    __STAMP: res.__STAMP,
  };
}

export const createEmployee = (e: Partial<Employee>) => saveEmployee(e);
export const updateEmployee = (e: Employee) => saveEmployee(e);

export async function deleteEmployee(keyOrEntity: string | Employee): Promise<boolean> {
  const key = typeof keyOrEntity === "string" ? keyOrEntity : (keyOrEntity.__KEY ?? String(keyOrEntity.ID));
  if (!key) throw new Error("Clé manquante");

  const h = await authHeaders();
  h["Content-Type"] = "application/json";

  const r = await fetch(`${BASE}/rest/Employee(${encodeURIComponent(key)})/?$method=delete`, {
    method: "POST",
    headers: h,
    body: "[]", // body vide toléré; [] marche partout
  });

  const d = await parse(r);
  const res = d.result ?? d;

  if (!r.ok || res?.ok === false || res?.__ERROR) {
    throw new Error((res?.__ERROR?.[0]?.message as string) || "Échec suppression");
  }
  return true;
}

export async function receiveStock(productId: number, qty: number, warehouseId?: number | string) {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}/rest/$catalog/receiveStock`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ productId, qty, warehouseId }]),
  });
  const d = await parse(r);
  const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "Réception impossible");
  return true;
}

export async function decrementStock(productId: number, qty: number, warehouseId?: number | string) {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}/rest/$catalog/decrementStock`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ productId, qty, warehouseId }]),
  });
  const d = await parse(r);
  const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "Décrément impossible");
  return res.available as number | undefined; // nouvelle dispo (si renvoyée)
}

export type ProductRow = {
  ID: number;
  sku: string;
  name: string;
  price: number;
  available?: number;
  imageData?: string;
  imageUrl?: string;
  status?: string;
};

export async function listProducts(): Promise<ProductRow[]> {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";
  h["Accept"] = "application/json";

  const r = await fetch(`${BASE}/rest/$catalog/listProducts`, {
    method: "POST",
    headers: h,
    body: "[]",
  });
  const d = await parse(r);
  const res = d.result ?? d;
  const items = (res.items ?? []) as any[];

  return items.map((p: any) => ({
    ID: Number(p.ID),
    sku: String(p.sku ?? ""),
    name: String(p.name ?? ""),
    price: Number(p.price ?? 0),
    available: p.available != null ? Number(p.available) : undefined,
    imageData: typeof p.imageData === "string" ? p.imageData : undefined,
    imageUrl: typeof p.imageUrl === "string"
      ? `${BASE}${p.imageUrl.startsWith("/") ? "" : "/"}${p.imageUrl}`
      : undefined,
    status: typeof p.status === "string" ? p.status : undefined,   // 👈 AJOUT
  }));
}

export type CartLine = {
  id: number;
  productId: number;
  warehouseId?: number | null;
  name: string;
  qty: number;
  unitPrice: number;
  status?: string;
  imageData?: string;   // 4D
  imageUrl?: string;    // ✅ FM conteneur
};

export type OrderDTO = {
  id: number;
  orderId: number;      // ✅ requis dans certains écrans
  statusOrder: string;
  totalHT: number;
  totalQty: number;
  lines: CartLine[];
};

export async function createOrder(userId?: string) {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";

  // Récupérer le uid depuis le token si non fourni
  const auth = (h.Authorization || h.authorization || "") as string;
  const uidFromToken = auth.startsWith("Bearer ")
    ? auth.slice(7).split("|")[0]
    : "";

  const uid = (userId ?? uidFromToken ?? "").trim();

  const r = await fetch(`${BASE}/rest/$catalog/createOrder`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ userId: uid }]),
  });
  const d = await parse(r);
  console.log("createOrder →", r.status, d);
  const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "createOrder KO");
  return res.orderId as number;
}


export async function addToCart(orderId: number, productId: number, qty: number, warehouseId?: number | string) {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";
  const body = JSON.stringify([{ orderId, productId, qty, warehouseId }]);

  const r = await fetch(`${BASE}/rest/$catalog/addToCart`, { method: "POST", headers: h, body });
  const d = await parse(r);
  console.log("addToCart →", r.status, d);   // ⬅️ LOG CLAIR

  const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") {
    const msg =
      res?.message ??
      res?.__ERROR?.[0]?.message ??
      d.__raw ??
      `HTTP ${r.status}`;
    throw new Error(msg);
  }
  return res.lineId as number;
}

export async function removeLine(lineId: number) {
  const h = await authHeaders(); h["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}/rest/$catalog/removeLine`, { method: "POST", headers: h, body: JSON.stringify([{ lineId }]) });
  const d = await parse(r); const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "removeLine KO");
  console.log("removeLine →", r.status, d);   // ⬅️ LOG CLAIR
  return true;
}

export async function confirmOrder(orderId: number) {
  const h = await authHeaders(); h["Content-Type"] = "application/json";
  const userId = (await SecureStore.getItemAsync("userId")) || "";
  const r = await fetch(`${BASE}/rest/$catalog/confirmOrder`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ orderId, userId }]),
  });
  const d = await parse(r); const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "confirmOrder KO");
  return true;
}

export async function cancelOrder(orderId: number) {
  const h = await authHeaders(); h["Content-Type"] = "application/json";
  const userId = (await SecureStore.getItemAsync("userId")) || "";
  const r = await fetch(`${BASE}/rest/$catalog/cancelOrder`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ orderId, userId }]),
  });
  const d = await parse(r); const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "cancelOrder KO");
  return true;
}


export async function getOrder(orderId: number): Promise<OrderDTO> {
  const h = await authHeaders(); h["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}/rest/$catalog/getOrder`, {
    method: "POST", headers: h, body: JSON.stringify([{ orderId }])
  });
  const d = await parse(r); const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") throw new Error(res?.message || "getOrder KO");
  return {
    orderId: Number(res.orderId),
    statusOrder: res.statusOrder,
    totalQty: Number(res.totalQty ?? 0),
    totalHT: Number(res.totalHT ?? 0),
    lines: (res.lines ?? []).map((x: any) => ({
      id: Number(x.id),
      productId: Number(x.productId),
      name: String(x.name ?? ""),
      qty: Number(x.qty ?? 0),
      unitPrice: Number(x.unitPrice ?? 0),
      status: String(x.status ?? "RESERVED"),
      warehouseId: x.warehouseId ?? null,
      imageData: typeof x.imageData === "string" ? x.imageData : undefined, // 👈
    })),
  };
}

export async function ensureDraftOrderId(): Promise<number> {
  const saved = await SecureStore.getItemAsync("orderId");
  if (saved) {
    try {
      const o = await getOrder(Number(saved));
      if (o.statusOrder === "DRAFT") return Number(saved);
      // sinon on jette l'ancien id
      await SecureStore.deleteItemAsync("orderId");
    } catch { /* ignore si l'order n'existe plus */ }
  }
  const oid = await createOrder();
  await SecureStore.setItemAsync("orderId", String(oid));
  return oid;
}

// Types
export type AdminProduct = {
  ID: number;
  sku: string;
  name: string;
  price: number;
  isActive: boolean;
  available: number;
  imageData?: string;
  imageUrl?: string;
};

export async function listProductsAdmin(): Promise<AdminProduct[]> {
  const kind = await getBackend();
  if (kind === "fm") {
    return await listFmProductsAdmin();
  }
  // 4D (existant)
  const h = await authHeaders();
  h["Content-Type"] = "application/json";
  h["Accept"] = "application/json";

  const r = await fetch(`${BASE}/rest/$catalog/adminListProducts`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ includeImage: true }]),
  });

  const d = await parse(r);
  const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") {
    throw new Error(res?.message ?? "Chargement admin impossible");
  }

  const raw = res.items ?? res.products ?? res?.result?.items ?? res?.result?.products ?? [];
  return (raw as any[]).map((p) => ({
    ID: Number(p.ID),
    sku: String(p.sku ?? ""),
    name: String(p.name ?? ""),
    price: Number(p.price ?? 0),
    isActive: !!p.isActive,
    available: Number(p.available ?? 0),
    imageData: typeof p.imageData === "string" ? p.imageData : undefined,
    imageUrl:
      typeof p.imageUrl === "string"
        ? `${BASE}${p.imageUrl.startsWith("/") ? "" : "/"}${p.imageUrl}`
        : undefined,
  }));
}

export async function setProductActive(productId: number, isActive: boolean): Promise<void> {
  const kind = await getBackend();
  if (kind === "fm") {
    return setProductActiveFm(productId, isActive);
  }
  // 4D (existant)
  const h = await authHeaders();
  h["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}/rest/$catalog/setProductActive`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ productId, isActive }]),
  });
  const d = await parse(r);
  const res = d.result ?? d;
  if (!r.ok || res?.status !== "ok") {
    throw new Error(res?.message ?? "Mise à jour isActive impossible");
  }
}

export async function updateProduct(payload: {
  productId: number;
  name?: string; sku?: string;
  price?: number | string;
  isActive?: boolean | 0 | 1 | "true" | "false";
  imageData?: string;
  removeImage?: boolean;
  returnImage?: boolean;
}) {
  const kind = await getBackend();
  if (kind === "fm") {
    // FM : on met à jour les champs textuels/numériques et on gère removeImage.
    // (L’upload container via imageData n’est pas géré ici)
    return updateProductFm(payload);
  }

  // 4D (existant)
  const h = await authHeaders(); h["Content-Type"] = "application/json";
  const r = await fetch(`${BASE}/rest/$catalog/updateProduct`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([payload]),
  });

  const text = await r.text(); let json: any;
  try { json = JSON.parse(text); } catch { json = { __raw: text }; }

  const res = json.result ?? json;
  if (!r.ok || res?.status !== "ok") {
    throw new Error(res?.message || res?.__ERROR?.[0]?.message || res?.__raw || `HTTP ${r.status}`);
  }
  return res as { status: "ok"; imageData?: string };
}


export async function getProductImageDataUri(productId: number) {
  const h = await authHeaders();
  h["Content-Type"] = "application/json";

  const r = await fetch(`${BASE}/rest/$catalog/getProductImage`, {
    method: "POST",
    headers: h,
    body: JSON.stringify([{ productId }]),
  });

  const txt = await r.text();
  let j: any; try { j = JSON.parse(txt); } catch { j = { __raw: txt }; }
  const res = j.result ?? j;

  if (!r.ok || res?.status !== "ok") {
    console.log("ok photo →", r.status, res);
    return "";
  }
  const uri = (res.imageData as string) || "";
  return uri;
}

