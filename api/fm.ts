import Constants from "expo-constants";
import type { Employee, OrderDTO, ProductRow } from "./api";
import { authHeaders as fmAuthHeaders } from "./login";

/* -------------------- Config & utils -------------------- */

function getExtra<T = any>(key: string, fallback?: T): T | undefined {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, any>;
  return (extra[key] ?? (process.env as any)?.[key] ?? fallback) as T | undefined;
}
function fmCfg() {
  const host = getExtra<string>("EXPO_PUBLIC_FM_HOST", "")!;
  const db = getExtra<string>("EXPO_PUBLIC_FM_DB", "Gestion")!;
  const layout = getExtra<string>("EXPO_PUBLIC_FM_LAYOUT_EMPLOYEE", "Employee")!;
  const dateFmt = getExtra<string>("EXPO_PUBLIC_FM_DATE_FORMAT", "MM/dd/yyyy")!;
  return { host, db, layout, dateFmt };
}
const enc = encodeURIComponent;
const DEBUG_STOCK = (getExtra<string>("EXPO_PUBLIC_DEBUG_STOCK", "0") ?? "0") === "1";

type StockKind = "IN" | "OUT" | "RESERVE" | "CORRECTION";

const norm = (v: any) => String(v ?? "").trim();
const fmProductKey = (fd: any, recId: any) =>
  (fd?.ID != null && norm(fd.ID) !== "" ? norm(fd.ID) : String(recId));

const FK = (v?: number | string | null) =>
  v === undefined || v === null ? undefined : String(v);

// URL absolue pour conteneur FM (les URLs renvoyées peuvent être relatives)
function absUrl(u?: string) {
  if (!u) return undefined;
  if (/^https?:\/\//i.test(u)) return u;
  const { host } = fmCfg();
  const sep = u.startsWith("/") ? "" : "/";
  return `${host}${sep}${u}`;
}

/* -------------------- Dates FM <-> ISO -------------------- */

function fromFMDate(s?: string | null): string {
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const { dateFmt } = fmCfg();
  if (m) {
    let [_, a, b, y] = m;
    let dd: number, mm: number;
    if (dateFmt.toUpperCase().startsWith("DD/")) { dd = +a; mm = +b; }
    else if (dateFmt.toUpperCase().startsWith("MM/")) { mm = +a; dd = +b; }
    else { if (+a > 12) { dd = +a; mm = +b; } else if (+b > 12) { mm = +a; dd = +b; } else { mm = +a; dd = +b; } }
    return `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  }
  return "";
}

function toFMDate(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  const { dateFmt } = fmCfg();
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const [, y, mm, dd] = m;
  return dateFmt.toUpperCase().startsWith("DD/") ? `${dd}/${mm}/${y}` : `${mm}/${dd}/${y}`;
}

function toFMTimestamp(d = new Date()): string {
  const { dateFmt } = fmCfg();
  const Y = d.getFullYear();
  const M = String(d.getMonth() + 1).padStart(2, "0");
  const D = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const datePart = dateFmt.toUpperCase().startsWith("DD/") ? `${D}/${M}/${Y}` : `${M}/${D}/${Y}`;
  return `${datePart} ${hh}:${mm}:${ss}`;
}

/* -------------------- HTTP helpers -------------------- */

function urlRecordsBase() {
  const { host, db, layout } = fmCfg();
  return `${host}/fmi/data/vLatest/databases/${enc(db)}/layouts/${enc(layout)}/records`;
}
// Layout bases (pour _find)
function urlLayoutBase(layout: string) {
  const host = getExtra<string>("EXPO_PUBLIC_FM_HOST", "")!;
  const db = getExtra<string>("EXPO_PUBLIC_FM_DB", "Gestion")!;
  return `${host}/fmi/data/vLatest/databases/${enc(db)}/layouts/${enc(layout)}`;
}
function urlProductLayoutBase() { return urlLayoutBase(getExtra("EXPO_PUBLIC_FM_LAYOUT_PRODUCT", "Product")!); }
function urlOrderLayoutBase() { return urlLayoutBase(getExtra("EXPO_PUBLIC_FM_LAYOUT_ORDER", "Order")!); }
function urlOrderLineLayoutBase() { return urlLayoutBase(getExtra("EXPO_PUBLIC_FM_LAYOUT_ORDERLINE", "OrderLine")!); }
function urlStockMoveLayoutBase() { return urlLayoutBase(getExtra("EXPO_PUBLIC_FM_LAYOUT_STOCKMOVE", "StockMove")!); }

// Records bases
function urlProductRecordsBase() { return `${urlProductLayoutBase()}/records`; }
function urlWarehouseRecordsBase() { return `${urlLayoutBase(getExtra("EXPO_PUBLIC_FM_LAYOUT_WAREHOUSE", "Warehouse")!)}/records`; }
function urlStockMoveRecordsBase() { return `${urlStockMoveLayoutBase()}/records`; }
function urlOrderRecordsBase() { return `${urlOrderLayoutBase()}/records`; }
function urlOrderLineRecordsBase() { return `${urlOrderLineLayoutBase()}/records`; }

async function bearers() {
  const h = await fmAuthHeaders();
  h["Content-Type"] = "application/json";
  h["Accept"] = "application/json";
  return h;
}

/* ========================================================
 *                   EMPLOYEES
 * ====================================================== */

export async function listFmEmployees(): Promise<Employee[]> {
  const h = await bearers();
  const r = await fetch(`${urlRecordsBase()}?_limit=200`, { headers: h });
  const j = await r.json();
  const data = j?.response?.data ?? [];
  return (data as any[]).map(rec => {
    const fd = rec.fieldData ?? {};
    return {
      ID: Number(rec.recordId),
      firstName: typeof fd.firstName === "string" ? fd.firstName : null,
      lastName: typeof fd.lastName === "string" ? fd.lastName : null,
      gender: typeof fd.gender === "string" ? fd.gender : null,
      birthday: fromFMDate(fd.birthday) || null,
      __KEY: undefined,
      __STAMP: undefined,
    } as Employee;
  });
}

export async function createFmEmployee(e: Partial<Employee>): Promise<Employee> {
  const h = await bearers();
  const body = {
    fieldData: {
      firstName: (e.firstName ?? "").trim(),
      lastName: (e.lastName ?? "").trim(),
      gender: (e.gender ?? "").trim(),
      birthday: toFMDate(e.birthday ?? "") ?? "",
    }
  };
  const r = await fetch(urlRecordsBase(), { method: "POST", headers: h, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok || j?.messages?.[0]?.code !== "0") {
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }
  const recId = j?.response?.recordId;
  return getFmEmployeeById(recId);
}

export async function updateFmEmployee(e: Employee): Promise<Employee> {
  if (typeof e.ID !== "number") throw new Error("recordId manquant");
  const h = await bearers();
  const body = {
    fieldData: {
      firstName: (e.firstName ?? "").trim(),
      lastName: (e.lastName ?? "").trim(),
      gender: (e.gender ?? "").trim(),
      birthday: toFMDate(e.birthday ?? "") ?? "",
    }
  };
  const r = await fetch(`${urlRecordsBase()}/${e.ID}`, { method: "PATCH", headers: h, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok || j?.messages?.[0]?.code !== "0") {
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }
  return getFmEmployeeById(e.ID);
}

export async function deleteFmEmployee(target: number | Employee): Promise<boolean> {
  const id = typeof target === "number" ? target : Number(target.ID);
  if (!id) throw new Error("recordId manquant");
  const h = await bearers();
  const r = await fetch(`${urlRecordsBase()}/${id}`, { method: "DELETE", headers: h });
  if (!r.ok) {
    let j: any; try { j = await r.json(); } catch { }
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }
  return true;
}

async function getFmEmployeeById(recordId: number): Promise<Employee> {
  const h = await bearers();
  const r = await fetch(`${urlRecordsBase()}/${recordId}`, { headers: h });
  const j = await r.json();
  const rec = j?.response?.data?.[0];
  const fd = rec?.fieldData ?? {};
  return {
    ID: Number(rec?.recordId),
    firstName: typeof fd.firstName === "string" ? fd.firstName : null,
    lastName: typeof fd.lastName === "string" ? fd.lastName : null,
    gender: typeof fd.gender === "string" ? fd.gender : null,
    birthday: fromFMDate(fd.birthday) || null,
    __KEY: undefined,
    __STAMP: undefined,
  } as Employee;
}

/* ========================================================
 *             PRODUCTS / STOCK / ORDERS
 * ====================================================== */

function parsePrice(v: any): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}
const toNum = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

/* ----------- Product readers ----------- */

async function getFmProductById(recordId: number) {
  const h = await bearers();
  const r = await fetch(`${urlProductRecordsBase()}/${recordId}`, { headers: h });
  const j = await r.json();
  const rec = j?.response?.data?.[0];
  const fd = rec?.fieldData ?? {};
  return {
    id: Number(rec?.recordId),
    name: typeof fd.name === "string" ? fd.name : "",
    price: typeof fd.price === "number" ? fd.price : parsePrice(fd.price),
    image: absUrl(typeof fd.image === "string" ? fd.image : undefined),
  };
}
async function getFmProductByKey(key: string) {
  const h = await bearers();
  const r = await fetch(`${urlProductLayoutBase()}/_find`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ query: [{ ID: String(key) }], limit: 1 }),
  });
  const j = await r.json();
  const rec = j?.response?.data?.[0];
  const fd = rec?.fieldData ?? {};
  return {
    id: Number(rec?.recordId),
    name: String(fd.name ?? ""),
    price: typeof fd.price === "number" ? fd.price : parsePrice(fd.price),
    image: absUrl(typeof fd.image === "string" ? fd.image : undefined),
  };
}

/* ----------- Orders ----------- */

export async function ensureDraftOrderIdFm(): Promise<number> {
  const h = await bearers();

  const findR = await fetch(`${urlOrderLayoutBase()}/_find`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({
      query: [{ status: "DRAFT" }],
      limit: 1,
      sort: [{ fieldName: "createdAt", sortOrder: "descend" }],
    }),
  });
  let j: any; try { j = await findR.json(); } catch { }
  const found = j?.response?.data?.[0];
  if (findR.ok && j?.messages?.[0]?.code === "0" && found?.recordId) {
    return Number(found.recordId);
  }

  const todayISO = new Date().toISOString().slice(0, 10);
  const createdDate = toFMDate(todayISO);
  const createdTs = toFMTimestamp();

  let createR = await fetch(urlOrderRecordsBase(), {
    method: "POST",
    headers: h,
    body: JSON.stringify({ fieldData: { status: "DRAFT", createdAt: createdDate } }),
  });
  let cj: any; try { cj = await createR.json(); } catch { }
  if (createR.ok && cj?.messages?.[0]?.code === "0") return Number(cj?.response?.recordId);

  const createR2 = await fetch(urlOrderRecordsBase(), {
    method: "POST",
    headers: h,
    body: JSON.stringify({ fieldData: { status: "DRAFT", createdAt: createdTs } }),
  });
  const cj2 = await createR2.json();
  if (createR2.ok && cj2?.messages?.[0]?.code === "0") return Number(cj2?.response?.recordId);

  const createR3 = await fetch(urlOrderRecordsBase(), {
    method: "POST",
    headers: h,
    body: JSON.stringify({ fieldData: { status: "DRAFT" } }),
  });
  const cj3 = await createR3.json();
  if (!createR3.ok || cj3?.messages?.[0]?.code !== "0") {
    throw new Error(
      cj?.messages?.[0]?.message ||
      cj2?.messages?.[0]?.message ||
      cj3?.messages?.[0]?.message ||
      `HTTP ${createR.status}`
    );
  }
  return Number(cj3?.response?.recordId);
}

export async function getOrderFm(orderId: number): Promise<OrderDTO> {
  const h = await bearers();

  const ro = await fetch(`${urlOrderRecordsBase()}/${orderId}`, { headers: h });
  const jo = await ro.json();
  const orderFD = jo?.response?.data?.[0]?.fieldData ?? {};
  const status = String(orderFD.status || "DRAFT");

  const rl = await fetch(`${urlOrderLineLayoutBase()}/_find`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ query: [{ order: String(orderId) }], limit: 500 }),
  });
  const jl = await rl.json();
  const linesRaw: any[] = jl?.response?.data ?? [];

  const outLines: OrderDTO["lines"] = [];
  for (const rec of linesRaw) {
    const fd = rec?.fieldData ?? {};
    const lineId = Number(rec?.recordId);
    const productRaw = fd.product;
    const warehouseId = fd.warehouse != null && fd.warehouse !== "" ? Number(fd.warehouse) : undefined;
    const qty = Number(fd.qty ?? 0) || 0;

    const asNum = Number(productRaw);
    const p = Number.isFinite(asNum) ? await getFmProductById(asNum)
      : (productRaw ? await getFmProductByKey(String(productRaw)) : undefined);

    outLines.push({
      id: lineId,
      productId: p?.id ?? (Number.isFinite(asNum) ? asNum : 0),
      productKey: productRaw != null ? String(productRaw) : undefined,
      warehouseId,
      name: p?.name ?? (productRaw ? String(productRaw) : "—"),
      qty,
      unitPrice: p?.price ?? 0,
      status: "reserved",
      imageUrl: p?.image,     // URL absolue (pas de ?token)
      imageData: undefined,
    } as any);
  }

  const totalHT = outLines.reduce((s, l) => s + (l.unitPrice ?? 0) * (l.qty ?? 0), 0);
  const totalQty = outLines.reduce((s, l) => s + (l.qty ?? 0), 0);

  return {
    id: orderId,
    orderId,
    statusOrder: status,
    totalHT,
    totalQty,
    lines: outLines,
  } as OrderDTO;
}

export async function addToCartFm(
  orderId: number,
  productId: number | string,
  qty: number,
  warehouseId?: number | string | null
): Promise<void> {
  const h = await bearers();
  const syn = await getProductSynonymsFm(productId);
  const left = await getAvailableFmFor(syn.canon);
  if (left <= 0) throw new Error("Stock insuffisant");
  const addQty = Math.min(qty, left);

  const fr = await fetch(`${urlOrderLineLayoutBase()}/_find`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({
      query: [{ order: String(orderId), product: FK(syn.canon), ...(warehouseId ? { warehouse: FK(warehouseId) } : {}) }],
      limit: 1,
    }),
  });
  const fj = await fr.json();
  const found = fj?.response?.data?.[0];

  if (fr.ok && fj?.messages?.[0]?.code === "0" && found?.recordId) {
    const current = Number(found?.fieldData?.qty ?? 0);
    const patch = await fetch(`${urlOrderLineRecordsBase()}/${found.recordId}`, {
      method: "PATCH",
      headers: h,
      body: JSON.stringify({ fieldData: { qty: current + addQty } }),
    });
    if (!patch.ok) throw new Error(`HTTP ${patch.status}`);
  } else {
    const cr = await fetch(urlOrderLineRecordsBase(), {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        fieldData: { order: String(orderId), product: FK(syn.canon), ...(warehouseId ? { warehouse: FK(warehouseId) } : {}), qty: addQty },
      }),
    });
    const cj = await cr.json();
    if (!cr.ok || cj?.messages?.[0]?.code !== "0") {
      throw new Error(cj?.messages?.[0]?.message ?? `HTTP ${cr.status}`);
    }
  }

  await createStockMoveFm({
    productId: syn.canon,
    warehouseId,
    qty: addQty,
    kind: "RESERVE",
    refType: "Order",
    refId: orderId,
  });
}

export async function removeLineFm(lineId: number): Promise<void> {
  const h = await bearers();

  const rl = await fetch(`${urlOrderLineRecordsBase()}/${lineId}`, { headers: h });
  const jl = await rl.json();
  const rec = jl?.response?.data?.[0];
  const fd = rec?.fieldData ?? {};
  const qty = Number(fd.qty ?? 0) || 0;
  const productId = fd.product;
  const warehouseId = fd.warehouse;

  const r = await fetch(`${urlOrderLineRecordsBase()}/${lineId}`, { method: "DELETE", headers: h });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);

  if (qty && productId) {
    await createStockMoveFm({
      productId,
      warehouseId,
      qty: -qty,
      kind: "RESERVE",
      refType: "OrderLine",
      refId: lineId,
    });
  }
}

export async function confirmOrderFm(orderId: number): Promise<void> {
  const h = await bearers();

  const rl = await fetch(`${urlOrderLineLayoutBase()}/_find`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ query: [{ order: String(orderId) }], limit: 1000 }),
  });
  const jl = await rl.json();
  const lines: any[] = jl?.response?.data ?? [];

  for (const rec of lines) {
    const fd = rec?.fieldData ?? {};
    const productId = fd.product;
    const warehouseId = fd.warehouse;
    const qty = Number(fd.qty ?? 0) || 0;
    if (!qty || !productId) continue;

    await createStockMoveFm({ productId, warehouseId, qty, kind: "OUT", refType: "Order", refId: orderId });
    await createStockMoveFm({ productId, warehouseId, qty: -qty, kind: "RESERVE", refType: "Order", refId: orderId });
  }

  const r = await fetch(`${urlOrderRecordsBase()}/${orderId}`, {
    method: "PATCH",
    headers: h,
    body: JSON.stringify({ fieldData: { status: "CONFIRMED" } }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

/* ----------- Stock moves ----------- */

export async function createStockMoveFm({
  productId,
  warehouseId,
  qty,
  kind,
  refType,
  refId,
  createdAt,
}: {
  productId: number | string;
  warehouseId?: number | string | null;
  qty: number;
  kind: StockKind;
  refType?: string;
  refId?: number | string;
  createdAt?: string;
}): Promise<number> {
  const h = await bearers();

  const baseFD = {
    product: FK(productId),
    warehouse: FK(warehouseId),
    qty,
    kind,
    refType: refType ?? "App",
    refId: FK(refId),
  } as any;

  const post = async (fd: any) => {
    const r = await fetch(`${urlStockMoveLayoutBase()}/records`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ fieldData: fd }),
    });
    let j: any; try { j = await r.json(); } catch { }
    return { r, j };
  };

  if (createdAt) {
    const { r, j } = await post({ ...baseFD, createdAt });
    if (r.ok && j?.messages?.[0]?.code === "0") return Number(j?.response?.recordId);
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }

  const todayISO = new Date().toISOString().slice(0, 10);
  const createdDate = toFMDate(todayISO);
  let r1 = await post({ ...baseFD, createdAt: createdDate });
  if (r1.r.ok && r1.j?.messages?.[0]?.code === "0") return Number(r1.j?.response?.recordId);

  const r2 = await post({ ...baseFD });
  if (r2.r.ok && r2.j?.messages?.[0]?.code === "0") return Number(r2.j?.response?.recordId);

  const createdTs = toFMTimestamp();
  const r3 = await post({ ...baseFD, createdAt: createdTs });
  if (r3.r.ok && r3.j?.messages?.[0]?.code === "0") return Number(r3.j?.response?.recordId);

  const msg = r1.j?.messages?.[0]?.message || r2.j?.messages?.[0]?.message || r3.j?.messages?.[0]?.message;
  throw new Error(msg ?? `HTTP ${r3.r.status}`);
}

export async function stockInFm(productId: number | string, qty: number, warehouseId?: number | string, refType = "Manual", refId?: number | string) {
  if (qty <= 0) throw new Error("qty doit être > 0");
  await createStockMoveFm({ productId, warehouseId, qty, kind: "IN", refType, refId });
}
export async function stockOutFm(productId: number | string, qty: number, warehouseId?: number | string, refType = "Manual", refId?: number | string) {
  if (qty <= 0) throw new Error("qty doit être > 0");
  await createStockMoveFm({ productId, warehouseId, qty, kind: "OUT", refType, refId });
}

/* ----------- Stock aggregation (list) ----------- */

type StockAgg = {
  onHand: number;
  reserved: number;
  available: number;
  byKind: { IN: number; OUT: number; RESERVE: number; CORRECTION: number };
};

function normalizeKind(v: any): StockKind | null {
  const s = String(v ?? "").trim().toUpperCase();
  if (["IN", "ENTREE", "ENTRY"].includes(s)) return "IN";
  if (["OUT", "SORTIE"].includes(s)) return "OUT";
  if (["RESERVE", "RESERVED"].includes(s)) return "RESERVE";
  if (["CORRECTION", "ADJUST", "ADJUSTMENT", "AJUST", "AJUSTEMENT"].includes(s)) return "CORRECTION";
  return null;
}

async function fetchStockMovesForProductsFm(productIds: (number | string)[]) {
  if (!productIds.length) return [];
  const h = await bearers();

  const ids = productIds.map(v => String(v).trim()).filter(Boolean);
  const chunk = <T,>(arr: T[], n: number) =>
    arr.reduce<T[][]>((a, _, i) => (i % n ? a : [...a, arr.slice(i, i + n)]), []);
  const chunks = chunk(ids, 60);

  const all: any[] = [];
  let blockedFind = false;

  for (const batch of chunks) {
    const body = { query: batch.map(id => ({ product: `==${id}` })), limit: 1000 };
    const url = `${urlStockMoveLayoutBase()}/_find`;
    const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body) });
    let j: any; try { j = await r.json(); } catch { }
    const code = j?.messages?.[0]?.code;
    if (r.ok && code === "0") {
      const got = j?.response?.data ?? [];
      all.push(...got);
    } else if (r.status === 400 && code === "960") {
      blockedFind = true;
      break;
    } else if (code === "401") {
      // no records match → continue
    }
  }
  if (!blockedFind) {
    return all;
  }

  const out: any[] = [];
  const wanted = new Set(ids);
  let offset = 1;
  const pageSize = 1000;
  while (true) {
    const url = `${urlStockMoveRecordsBase()}?_limit=${pageSize}&?_offset=${offset}`;
    const r = await fetch(url, { headers: h });
    let j: any; try { j = await r.json(); } catch { }
    if (!r.ok || j?.messages?.[0]?.code !== "0") break;
    const rows: any[] = j?.response?.data ?? [];
    if (!rows.length) break;

    for (const rec of rows) {
      const fd = rec?.fieldData ?? {};
      const key = String(fd.product ?? "").trim();
      if (wanted.has(key)) out.push(rec);
    }

    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return out;
}

async function aggregateStockForProductsFm(productIds: (number | string)[]): Promise<Map<string, StockAgg>> {
  const recs = await fetchStockMovesForProductsFm(productIds);
  const agg = new Map<string, StockAgg>();
  let unknownKinds = new Set<string>();

  for (const rec of recs) {
    const fd = rec?.fieldData ?? {};
    const pid = String(fd.product ?? "").trim();
    const qty = Number(fd.qty ?? 0) || 0;
    const kind = normalizeKind(fd.kind);
    if (!pid || !qty || !kind) {
      if (!kind && fd?.kind != null) unknownKinds.add(String(fd.kind));
      continue;
    }
    const a = agg.get(pid) ?? { onHand: 0, reserved: 0, available: 0, byKind: { IN: 0, OUT: 0, RESERVE: 0, CORRECTION: 0 } };
    if (kind === "IN" || kind === "CORRECTION") a.onHand += qty;
    else if (kind === "OUT") a.onHand -= qty;
    else if (kind === "RESERVE") a.reserved += qty;
    a.byKind[kind] += qty;
    a.available = a.onHand - a.reserved;
    agg.set(pid, a);
  }
  return agg;
}

export async function listFmProducts(): Promise<ProductRow[]> {
  const h = await bearers();
  const r = await fetch(`${urlProductRecordsBase()}?_limit=200`, { headers: h });
  const j = await r.json();
  const data = j?.response?.data ?? [];

  const rows: (ProductRow & { fmKey: string })[] = (data as any[]).map((rec) => {
    const fd = rec.fieldData ?? {};
    const imgRaw = (typeof fd.image === "string" && fd.image) ? fd.image : undefined;

    const active =
      fd.isActive === true || fd.isActive === 1 || fd.isActive === "1" ||
      String(fd.isActive).toLowerCase() === "true";

    return {
      ID: Number(rec.recordId),
      fmKey: fmProductKey(fd, rec.recordId),
      name: typeof fd.name === "string" ? fd.name : null,
      sku: typeof fd.sku === "string" ? fd.sku : null,
      price: parsePrice(fd.price),
      isActive: !!active,
      available: 0,
      imageUrl: absUrl(imgRaw),  // URL absolue (sans headers/params)
      imageData: undefined,
    };
  });

  type KeyTriplet = { fmKey: string; recId: string; name?: string };
  const triplets: KeyTriplet[] = rows.map(r => {
    const recId = String(r.ID);
    const fmKey = String((r as any).fmKey ?? recId).trim();
    const name = r.name ? String(r.name).trim() : undefined;
    return { fmKey, recId, name };
  });

  const keysToQuery = Array.from(new Set(
    triplets.flatMap(t => [t.fmKey, t.recId, t.name].filter(Boolean) as string[])
  ));

  const agg = await aggregateStockForProductsFm(keysToQuery);

  for (const r of rows) {
    const fmKey = String((r as any).fmKey ?? r.ID).trim();
    const recId = String(r.ID);
    const name = r.name ? String(r.name).trim() : undefined;

    const a = agg.get(fmKey) ?? agg.get(recId) ?? (name ? agg.get(name) : undefined);
    if (a) r.available = Math.max(0, Math.floor(a.available));
  }

  rows.sort((a, b) => {
    const ao = (a.available ?? 0) <= 0, bo = (b.available ?? 0) <= 0;
    if (ao !== bo) return ao ? 1 : -1;
    return (a.name || "").localeCompare(b.name || "");
  });

  return rows as ProductRow[];
}

/* ----------- Debug probes ----------- */

export async function debugPingStockMoveList() {
  const h = await bearers();
  const url = `${urlStockMoveRecordsBase()}?_limit=5`;
  const r = await fetch(url, { headers: h });
  let j: any; try { j = await r.json(); } catch { }
  console.log("[FM][DEBUG list StockMove] url=", url, "status=", r.status, "code=", j?.messages?.[0]?.code);
  console.log("[FM][DEBUG list StockMove] sample=", (j?.response?.data ?? []).slice(0, 5).map((rec: any) => rec?.fieldData));
}
export async function debugFindStockMoveByKind(kind = "IN") {
  const h = await bearers();
  const body = { query: [{ kind }], limit: 50 };
  const url = `${urlStockMoveLayoutBase()}/_find`;
  const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body) });
  let j: any; try { j = await r.json(); } catch { }
  console.log("[FM][DEBUG find kind] url=", url, "status=", r.status, "code=", j?.messages?.[0]?.code, "count=", j?.response?.data?.length ?? 0);
  console.log("[FM][DEBUG find kind] sample=", (j?.response?.data ?? []).slice(0, 5).map((rec: any) => rec?.fieldData));
}
export async function debugFindStockMoveByProductRaw(value: string) {
  const h = await bearers();
  const body = { query: [{ product: value }], limit: 50 };
  const url = `${urlStockMoveLayoutBase()}/_find`;
  const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body) });
  let j: any; try { j = await r.json(); } catch { }
  console.log("[FM][DEBUG find product raw]", value, "→ status=", r.status, "code=", j?.messages?.[0]?.code, "count=", j?.response?.data?.length ?? 0);
  console.log("[FM][DEBUG find product raw] sample=", (j?.response?.data ?? []).slice(0, 5).map((rec: any) => rec?.fieldData));
}

/* ----------- Convenience: seed de stock ----------- */

export async function seedInitialStockFm(
  seed: Array<{ key: string | number; qty: number }>,
  warehouseId?: string | number
) {
  for (const { key, qty } of seed) {
    if (!qty || qty <= 0) continue;
    await stockInFm(key, qty, warehouseId, "InitialSeed");
  }
}

export type AdminProduct = {
  ID: number;
  sku: string;
  name: string;
  price: number;
  isActive: boolean;
  available: number;
  imageData?: string;
  imageUrl?: string; // absolue (pas de token)
};

export async function listFmProductsAdmin(): Promise<AdminProduct[]> {
  const rows = await listFmProducts();
  return (rows as any[]).map((r) => ({
    ID: Number(r.ID),
    sku: String(r.sku ?? ""),
    name: String(r.name ?? ""),
    price: Number(r.price ?? 0),
    isActive: !!r.isActive,
    available: Number(r.available ?? 0),
    imageUrl: typeof r.imageUrl === "string" ? r.imageUrl : undefined,
  }));
}

export async function setProductActiveFm(productId: number, isActive: boolean): Promise<void> {
  const h = await bearers();
  const r = await fetch(`${urlProductRecordsBase()}/${productId}`, {
    method: "PATCH",
    headers: h,
    body: JSON.stringify({ fieldData: { isActive: isActive ? 1 : 0 } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.messages?.[0]?.code !== "0") {
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }
}

/**
 * Met à jour name/sku/price/isActive, et peut supprimer l'image (container).
 * (L’upload de nouvelle image via Data API n’est pas géré ici.)
 */
export async function updateProductFm(payload: {
  productId: number;
  name?: string;
  sku?: string;
  price?: number | string;
  isActive?: boolean | 0 | 1 | "true" | "false";
  imageData?: string;
  removeImage?: boolean;
  returnImage?: boolean;
}) {
  const h = await bearers();

  const fieldData: Record<string, any> = {};
  if (typeof payload.name !== "undefined" && String(payload.name).trim() !== "") {
    fieldData.name = String(payload.name).trim();
  }
  if (typeof payload.sku !== "undefined" && String(payload.sku).trim() !== "") {
    fieldData.sku = String(payload.sku).trim();
  }
  if (typeof payload.price !== "undefined" && payload.price !== null && payload.price !== "") {
    const n = typeof payload.price === "string" ? Number(payload.price.replace(",", ".")) : Number(payload.price);
    fieldData.price = Number.isFinite(n) ? n : 0;
  }
  if (typeof payload.isActive !== "undefined") {
    const b = payload.isActive === true || payload.isActive === 1 || payload.isActive === "true";
    fieldData.isActive = b ? 1 : 0;
  }
  if (payload.removeImage) {
    fieldData.image = "";
  }

  const r = await fetch(`${urlProductRecordsBase()}/${payload.productId}`, {
    method: "PATCH",
    headers: h,
    body: JSON.stringify({ fieldData }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.messages?.[0]?.code !== "0") {
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }

  return { status: "ok" as const, imageData: undefined };
}

// ---- Stock move list (journal) ----
export type StockMoveRow = {
  id: number;
  productRaw: string;    // ID ou clé saisie dans 'product'
  warehouse?: string | null;
  qty: number;
  kind: "IN" | "OUT" | "RESERVE" | "CORRECTION";
  refType?: string | null;
  refId?: string | number | null;
  createdAt?: string | null; // tel que stocké dans FM
};

export async function listFmStockMoves(limit = 200): Promise<StockMoveRow[]> {
  const h = await bearers();
  // on prend les derniers en priorité, on triera par recordId desc
  const url = `${urlStockMoveRecordsBase()}?_limit=${limit}`;
  const r = await fetch(url, { headers: h });
  let j: any; try { j = await r.json(); } catch { }
  const data: any[] = j?.response?.data ?? [];
  const rows = data.map(rec => {
    const fd = rec?.fieldData ?? {};
    return {
      id: Number(rec?.recordId),
      productRaw: String(fd.product ?? "").trim(),
      warehouse: fd.warehouse ?? null,
      qty: Number(fd.qty ?? 0) || 0,
      kind: normalizeKind(fd.kind) ?? "CORRECTION",
      refType: fd.refType ?? null,
      refId: fd.refId ?? null,
      createdAt: fd.createdAt ?? null,
    } as StockMoveRow;
  });
  rows.sort((a, b) => b.id - a.id);
  return rows;
}

// --- StockMove paginé, trié (plus récent d'abord) ---
export async function listFmStockMovesPaged({
  limit = 100,
  offset = 1,            // ⚠️ 1-based (1, 101, 201, …)
}: { limit?: number; offset?: number } = {}) {
  const h = await bearers();
  const off = Math.max(1, Number(offset) || 1);

  // 1) Essai via _find avec tri serveur
  try {
    const body = {
      query: [{ kind: "*" }],      // tous les mouvements qui ont un kind
      limit,
      offset: off,                  // 1-based
      sort: [
        { fieldName: "createdAt", sortOrder: "descend" },
        // Optionnel: décommente si tu as un champ texte 'ID' (GUID) pour stabiliser
        // { fieldName: "ID", sortOrder: "descend" },
      ],
    };
    const r = await fetch(`${urlStockMoveLayoutBase()}/_find`, {
      method: "POST",
      headers: h,
      body: JSON.stringify(body),
    });
    const j: any = await r.json().catch(() => ({}));

    if (r.ok && j?.messages?.[0]?.code === "0") {
      const data: any[] = j?.response?.data ?? [];
      return data.map((rec) => {
        const fd = rec?.fieldData ?? {};
        return {
          id: Number(rec?.recordId),
          productRaw: String(fd.product ?? "").trim(),
          warehouse: fd.warehouse ?? null,
          qty: Number(fd.qty ?? 0) || 0,
          kind: normalizeKind(fd.kind) ?? "CORRECTION",
          refType: fd.refType ?? null,
          refId: fd.refId ?? null,
          createdAt: fd.createdAt ?? null,
        } as StockMoveRow;
      });
    }
  } catch {
    // on tombera sur le fallback ci-dessous
  }

  // 2) Fallback via /records — on page depuis la fin
  const metaR = await fetch(`${urlStockMoveRecordsBase()}?_limit=1`, { headers: h });
  const metaJ: any = await metaR.json().catch(() => ({}));
  const total: number =
    Number(metaJ?.response?.dataInfo?.foundCount ?? metaJ?.response?.dataInfo?.totalRecordCount ?? 0) || 0;

  const pageIndex = Math.max(0, Math.ceil(off / limit) - 1); // 0,1,2…
  const start = Math.max(1, total - (pageIndex + 1) * limit + 1); // début de page en partant de la fin

  const rr = await fetch(`${urlStockMoveRecordsBase()}?_limit=${limit}&_offset=${start}`, { headers: h });
  const jj: any = await rr.json().catch(() => ({}));
  const data2: any[] = jj?.response?.data ?? [];

  const rows = data2.map((rec) => {
    const fd = rec?.fieldData ?? {};
    return {
      id: Number(rec?.recordId),
      productRaw: String(fd.product ?? "").trim(),
      warehouse: fd.warehouse ?? null,
      qty: Number(fd.qty ?? 0) || 0,
      kind: normalizeKind(fd.kind) ?? "CORRECTION",
      refType: fd.refType ?? null,
      refId: fd.refId ?? null,
      createdAt: fd.createdAt ?? null,
    } as StockMoveRow;
  });

  // plus récent au plus ancien
  rows.sort((a, b) => b.id - a.id);
  return rows;
}

// --- Ajustement de stock (crée un mouvement IN/OUT) ---
export async function applyStockDelta({
  productKey,
  delta,
  refType = "Admin",
  refId = null,
  warehouse = null,
}: {
  productKey: string | number;
  delta: number; // +N = IN, -N = OUT
  refType?: string;
  refId?: string | number | null;
  warehouse?: string | null;
}) {
  const h = await bearers();

  // delta entier non nul
  const intDelta = Math.trunc(Number(delta) || 0);
  if (!intDelta) return { status: "noop" as const };

  const qty = Math.abs(intDelta);
  const kind: "IN" | "OUT" = intDelta >= 0 ? "IN" : "OUT";

  // Timestamp compatible FileMaker (si ton champ est Timestamp).
  // Si ton champ createdAt est TEXT ou auto-enter, COMMENTE la ligne d’affectation plus bas.
  const d = new Date();
  const ts = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;

  // Construis fieldData SANS null/undefined
  const fieldData: Record<string, any> = {
    // number si c'est numérique, sinon string
    product:
      typeof productKey === "number"
        ? productKey
        : /^\d+$/.test(String(productKey))
          ? Number(productKey)
          : String(productKey),

    qty,         // number
    kind,        // "IN" | "OUT"
    // createdAt: ts, // ⟵ décommente uniquement si le champ FM accepte ce format (Timestamp ou Text ok)
  };

  if (typeof refType === "string" && refType.trim()) fieldData.refType = refType.trim();
  if (refId !== null && typeof refId !== "undefined" && String(refId).trim() !== "") fieldData.refId = String(refId);
  if (warehouse !== null && typeof warehouse !== "undefined" && String(warehouse).trim() !== "") fieldData.warehouse = String(warehouse);

  const r = await fetch(`${urlStockMoveRecordsBase()}`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ fieldData }),
  });

  const j: any = await r.json().catch(() => ({}));

  if (!r.ok || j?.messages?.[0]?.code !== "0") {
    console.log("[FM][applyStockDelta] fieldData=", fieldData, "status=", r.status, "fmCode=", j?.messages?.[0]?.code, "fmMsg=", j?.messages?.[0]?.message);
    throw new Error(j?.messages?.[0]?.message ?? `HTTP ${r.status}`);
  }

  return { status: "ok" as const };
}


// --- Résolution libellés produit pour le journal StockMove ---

export type ProductLabel = { name: string; sku?: string };

// petit cache mémoire pour éviter les requêtes répétées
const _prodLabelCache = new Map<string, ProductLabel>();

export async function resolveFmProductLabels(rawKeys: string[]): Promise<Map<string, ProductLabel>> {
  const out = new Map<string, ProductLabel>();
  const uniq = Array.from(new Set((rawKeys || []).map((k) => String(k ?? "").trim()).filter(Boolean)));
  if (!uniq.length) return out;

  // déjà connus dans le cache
  const missing: string[] = [];
  for (const k of uniq) {
    const v = _prodLabelCache.get(k);
    if (v) out.set(k, v);
    else missing.push(k);
  }
  if (!missing.length) return out;

  const h = await bearers();

  // 1) clés texte → on tente ID, puis name, puis sku (un seul _find par clé)
  for (const k of missing.filter((x) => !/^\d+$/.test(x))) {
    try {
      const body = { query: [{ ID: `==${k}` }, { name: `==${k}` }, { sku: `==${k}` }], limit: 1 };
      const r = await fetch(`${urlProductLayoutBase()}/_find`, {
        method: "POST",
        headers: h,
        body: JSON.stringify(body),
      });
      let j: any;
      try { j = await r.json(); } catch { }
      const fd = j?.response?.data?.[0]?.fieldData;
      if (fd) {
        const v: ProductLabel = { name: String(fd.name ?? k), sku: fd.sku ? String(fd.sku) : undefined };
        _prodLabelCache.set(k, v);
        out.set(k, v);
        continue;
      }
    } catch { /* ignore */ }
    // fallback si rien : on met au moins la clé brute
    const v: ProductLabel = { name: k };
    _prodLabelCache.set(k, v);
    out.set(k, v);
  }

  // 2) clés numériques → recordId: /records/{id}
  for (const k of missing.filter((x) => /^\d+$/.test(x))) {
    try {
      const r = await fetch(`${urlProductRecordsBase()}/${k}`, { headers: h });
      let j: any;
      try { j = await r.json(); } catch { }
      const fd = j?.response?.data?.[0]?.fieldData;
      const v: ProductLabel = { name: String(fd?.name ?? k), sku: fd?.sku ? String(fd.sku) : undefined };
      _prodLabelCache.set(k, v);
      out.set(k, v);
    } catch {
      const v: ProductLabel = { name: k };
      _prodLabelCache.set(k, v);
      out.set(k, v);
    }
  }

  return out;
}

// 🔎 Renvoie les alias pour un produit + une clé canonique
type ProductSynonyms = {
  recId?: string;
  fmId?: string;   // fd.ID (ton “ID” de produit)
  name?: string;
  sku?: string;
  candidates: string[]; // tous les alias déduits (unicifiés/trim)
  canon: string;        // clé à utiliser dorénavant pour écrire dans StockMove/product
};

async function getProductSynonymsFm(key: string | number): Promise<ProductSynonyms> {
  const h = await bearers();
  const k = String(key ?? "").trim();

  let rec: any | null = null;

  // 1) si numérique, on tente /records/{id}
  if (/^\d+$/.test(k)) {
    const r = await fetch(`${urlProductRecordsBase()}/${k}`, { headers: h });
    let j: any; try { j = await r.json(); } catch { }
    rec = j?.response?.data?.[0] ?? null;
  }

  // 2) sinon, fallback par _find sur ID, name, sku
  if (!rec) {
    const r = await fetch(`${urlProductLayoutBase()}/_find`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ query: [{ ID: `==${k}` }, { name: `==${k}` }, { sku: `==${k}` }], limit: 1 }),
    });
    let j: any; try { j = await r.json(); } catch { }
    rec = j?.response?.data?.[0] ?? null;
  }

  const fd = rec?.fieldData ?? {};
  const recId = rec?.recordId != null ? String(rec.recordId) : undefined;
  const fmId = fd?.ID != null && String(fd.ID).trim() !== "" ? String(fd.ID).trim() : undefined;
  const name = fd?.name ? String(fd.name).trim() : undefined;
  const sku = fd?.sku ? String(fd.sku).trim() : undefined;

  const candidates = Array.from(new Set([k, recId, fmId, name, sku].filter(Boolean) as string[]));
  // Canon : privilégie fd.ID (stable, “métier”), sinon recordId, sinon sku, sinon name, sinon la clé de départ
  const canon = (fmId ?? recId ?? sku ?? name ?? k)!;

  return { recId, fmId, name, sku, candidates, canon };
}

// Dispo restant = somme des mouvements sur TOUS les alias
export async function getAvailableFmFor(key: string | number): Promise<number> {
  const syn = await getProductSynonymsFm(key);
  const agg = await aggregateStockForProductsFm(syn.candidates);
  let onHand = 0, reserved = 0;

  for (const alias of syn.candidates) {
    const a = agg.get(alias);
    if (a) { onHand += a.onHand; reserved += a.reserved; }
  }
  const left = Math.max(0, Math.floor(onHand - reserved));
  return left;
}
