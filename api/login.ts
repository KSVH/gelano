// api/login.ts
// Expo/React Native
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

// --- si BASE est déjà défini ailleurs dans ton projet (ancien code 4D) ---
declare const BASE: string | undefined;

// ======================= TYPES & CONFIG =======================
export type BackendKind = "4d" | "fm";

export type FourDConfig = {
  kind: "4d";
  baseUrl?: string; // si absent, on utilisera BASE (hérité de ton projet)
};

export type FMConfig = {
  kind: "fm";
  host: string;        // ex: "https://ton-fms.tld" (⚠️ sans /fmi à la fin)
  db: string;          // ex: "Gestion"
  layoutUsers: string; // ex: "WebUsers"
  apiUser?: string;    // compte Data API (optionnel si proxy injecte Basic)
  apiPass?: string;
};

export type LoginConfig = FourDConfig | FMConfig;

type LoginOk = { ok: true; userId: string; isAdmin: boolean };
type LoginErr = { ok: false; message: string };
export type LoginResult = LoginOk | LoginErr;

const K = {
  token: "token",          // token 4D OU token FM (unifié)
  userId: "userId",
  isAdmin: "isAdmin",
  backend: "backend",      // "4d" | "fm"
} as const;

let CFG: LoginConfig | null = null;

// ======================= EXTRAS (app.json) + AUTO-CONFIG =======================
function getExtra<T = any>(key: string, fallback?: T): T | undefined {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, any>;
  return (extra[key] ?? (process.env as any)?.[key] ?? fallback) as T | undefined;
}

// Recharge la configuration même après un refresh si setBackend n’a pas été rappelé
async function ensureConfig(): Promise<LoginConfig> {
  if (CFG) return CFG;

  const kind = (await getBackendKind()) || "4d";
  if (kind === "fm") {
    const host = getExtra<string>("EXPO_PUBLIC_FM_HOST", "")!;
    const db = getExtra<string>("EXPO_PUBLIC_FM_DB", "Gestion")!;
    const layoutUsers = getExtra<string>("EXPO_PUBLIC_FM_LAYOUT_USERS", "WebUsers")!;
    const apiUser = getExtra<string>("EXPO_PUBLIC_FM_API_USER", "")!;
    const apiPass = getExtra<string>("EXPO_PUBLIC_FM_API_PASS", "")!;
    CFG = { kind: "fm", host, db, layoutUsers, apiUser, apiPass };
  } else {
    CFG = { kind: "4d", baseUrl: BASE };
  }
  return CFG!;
}

// Appelle ceci une fois (écran de sélection back par ex.)
export function setBackend(config: LoginConfig) {
  CFG = config;
  // on garde une trace simple pour redémarrage éventuel
  SecureStore.setItemAsync(K.backend, config.kind).catch(() => { });
}

// ======================= HELPERS =======================
async function setSession(token: string, userId: string, isAdmin: boolean) {
  await SecureStore.setItemAsync(K.token, token);
  await SecureStore.setItemAsync(K.userId, userId);
  await SecureStore.setItemAsync(K.isAdmin, isAdmin ? "1" : "0");
}

async function clearSession() {
  await SecureStore.deleteItemAsync(K.token);
  await SecureStore.deleteItemAsync(K.userId);
  await SecureStore.deleteItemAsync(K.isAdmin);
}

async function getToken() {
  return SecureStore.getItemAsync(K.token);
}

async function getBackendKind(): Promise<BackendKind | null> {
  if (CFG) return CFG.kind;
  const k = await SecureStore.getItemAsync(K.backend);
  return k === "fm" || k === "4d" ? (k as BackendKind) : null;
}

// parse safe
async function parseResponse(r: Response) {
  const txt = await r.text();
  try { return JSON.parse(txt); } catch { return { __raw: txt }; }
}

// ======================= 4D =======================
async function fourDLogin(userId: string, password: string): Promise<LoginResult> {
  const base =
    (CFG && CFG.kind === "4d" && (CFG as FourDConfig).baseUrl) || BASE;
  if (!base) return { ok: false, message: "BASE 4D manquant" };

  try {
    const r = await fetch(`${base}/rest/$catalog/loginMobile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([{ userId, password }]), // 4D attend un tableau
    });
    const d = await parseResponse(r);
    const res: any = d.result ?? d;

    if (r.ok && res?.status === "ok" && res?.token) {
      await setSession(res.token, String(res.userId ?? userId), !!res.isAdmin);
      return { ok: true, userId: String(res.userId ?? userId), isAdmin: !!res.isAdmin };
    }
    return { ok: false, message: res?.message ?? "Identifiants invalides" };
  } catch (e: any) {
    return { ok: false, message: String(e?.message ?? e) };
  }
}

async function fourDWhoami() {
  const base =
    (CFG && CFG.kind === "4d" && (CFG as FourDConfig).baseUrl) || BASE;
  const token = await getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers["X-Auth"] = token;
  }
  const body = token ? JSON.stringify([{ token }]) : "[]";
  const r = await fetch(`${base}/rest/$catalog/whoamiMobile`, { method: "POST", headers, body });
  const d = await parseResponse(r);
  const res: any = d.result ?? d;

  const connected = !!res?.connected;
  if (connected && typeof res.isAdmin !== "undefined") {
    await SecureStore.setItemAsync(K.isAdmin, res.isAdmin ? "1" : "0");
  }
  return {
    connected,
    userId: res?.userId ? String(res.userId) : undefined,
    isAdmin: !!res?.isAdmin,
    reason: res?.reason,
  };
}

// ======================= FILEMAKER =======================
// util
function safeJson<T = any>(txt: string): T | null {
  try { return JSON.parse(txt); } catch { return null; }
}

// helper pour exiger la CFG FM
function requireFmCfg(): FMConfig {
  if (!CFG || CFG.kind !== "fm") throw new Error("Config FileMaker absente");
  return CFG as FMConfig;
}

// Ouvre une session Data API avec compte technique.
// - Si apiUser/apiPass sont fournis → envoie Authorization: Basic ...
// - Sinon → pas d'Authorization (ton PROXY peut l'injecter côté serveur).
async function fmOpenSession(cfg: FMConfig): Promise<string> {
  const url = `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/sessions`;

  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (cfg.apiUser && cfg.apiPass) {
    headers.Authorization = `Basic ${btoa(`${cfg.apiUser}:${cfg.apiPass}`)}`;
  }

  const r = await fetch(url, { method: "POST", headers, body: "{}" });
  const text = await r.text();
  const j = safeJson(text);
  const token = j?.response?.token;

  if (!r.ok || !token) {
    const msg = j?.messages?.[0]?.message ?? "";
    throw new Error(`FM /sessions failed: ${msg || `HTTP ${r.status}`} ${text.startsWith("<") ? "[HTML]" : ""}`);
  }
  return token;
}

async function fmCloseSession(cfg: FMConfig, token: string) {
  if (!token) return;
  try {
    const url = `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/sessions/${token}`;
    await fetch(url, { method: "DELETE", headers: { Accept: "application/json" } });
  } catch { }
}

// Auth “métier” avec WebUsers : on valide userid/password dans le layout.
async function fmLogin(userId: string, password: string): Promise<LoginResult> {
  await ensureConfig();
  if (!CFG || CFG.kind !== "fm") return { ok: false, message: "Config Filemaker absente" };
  const cfg = CFG as FMConfig;

  // 1) Ouvrir la session (compte technique ou proxy)
  let token: string;
  try {
    token = await fmOpenSession(cfg);
  } catch (e: any) {
    return { ok: false, message: String(e?.message ?? e) };
  }

  // 2) Chercher dans WebUsers
  const urlFind =
    `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/layouts/${encodeURIComponent(cfg.layoutUsers)}/_find`;

  const r = await fetch(urlFind, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query: [{ userid: userId, password }], limit: 1 }),
  });

  const txt = await r.text();
  const j = safeJson(txt);

  if (!j) {
    await fmCloseSession(cfg as FMConfig, token);
    return { ok: false, message: `Réponse non-JSON de FM (HTTP ${r.status})` };
  }

  const code = j?.messages?.[0]?.code ?? "";
  const data = j?.response?.data ?? [];

  if (!r.ok || code === "401" || data.length === 0) {
    await fmCloseSession(cfg as FMConfig, token);
    return { ok: false, message: "Identifiants invalides" };
  }

  const rec = data[0];
  const isAdmin = !!Number(rec?.fieldData?.isAdmin);

  // On conserve le token de la session Data API (compte technique)
  await setSession(token, String(rec?.fieldData?.userid ?? userId), isAdmin);
  return { ok: true, userId: String(rec?.fieldData?.userid ?? userId), isAdmin };
}

async function fmWhoami() {
  await ensureConfig();
  if (!CFG || CFG.kind !== "fm") return { connected: false };
  const cfg = CFG as FMConfig;
  const token = await getToken();
  if (!token) return { connected: false };

  const url = `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/layouts`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  const ok = r.ok;

  const userId = (await SecureStore.getItemAsync(K.userId)) || undefined;
  const isAdmin = (await SecureStore.getItemAsync(K.isAdmin)) === "1";

  return { connected: ok, userId, isAdmin, reason: ok ? undefined : "token invalid" };
}

// ======================= API PUBLIQUE (UNIFIÉE) =======================
export async function login(userId: string, password: string): Promise<LoginResult> {
  await ensureConfig();
  const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";
  if (kind === "fm") {
    await SecureStore.setItemAsync(K.backend, "fm");
    return fmLogin(userId, password);
  } else {
    await SecureStore.setItemAsync(K.backend, "4d");
    return fourDLogin(userId, password);
  }
}

export async function authHeaders(): Promise<Record<string, string>> {
  await ensureConfig();
  const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";
  const t = await getToken();
  const h: Record<string, string> = {};
  if (!t) return h;

  if (kind === "fm") {
    h.Authorization = `Bearer ${t}`;
  } else {
    h.Authorization = `Bearer ${t}`;
    h["X-Auth"] = t;
  }
  return h;
}

export async function whoami() {
  await ensureConfig();
  const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";
  return kind === "fm" ? fmWhoami() : fourDWhoami();
}

export async function logout() {
  try {
    await ensureConfig();
    const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";
    if (kind === "fm" && CFG && CFG.kind === "fm") {
      const t = await getToken();
      if (t) await fmCloseSession(CFG as FMConfig, t);
    }
  } finally {
    await clearSession();
    return true;
  }
}

// ======================= util =======================
// btoa polyfill pour RN
function btoa(s: string) {
  if (typeof globalThis.btoa === "function") return globalThis.btoa(s);
  // @ts-ignore
  return Buffer.from(s, "utf8").toString("base64");
}

export async function getBackend(): Promise<BackendKind> {
  await ensureConfig();
  const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";
  return kind;
}

/* ------------------------------------------------------------------
   Profil WebUsers (lecture + mise à jour)
-------------------------------------------------------------------*/
export type WebUserProfile = {
  userId: string;
  isAdmin: boolean;
  firstName?: string;
  lastName?: string;
  email?: string;
};

// Lecture du profil courant
export async function getCurrentWebUser(): Promise<WebUserProfile> {
  await ensureConfig();
  const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";

  if (kind === "4d") {
    const base =
      (CFG && CFG.kind === "4d" && (CFG as FourDConfig).baseUrl) || BASE;
    if (!base) throw new Error("4D base non configurée");

    const token = await SecureStore.getItemAsync("token");
    const fallbackUserId = (await SecureStore.getItemAsync("userId")) || "";
    const fallbackAdmin = (await SecureStore.getItemAsync("isAdmin")) === "1";

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers["X-Auth"] = token; // tolérant
    }

    // ✅ IMPORTANT : passer aussi le token dans le body
    const body = token ? JSON.stringify([{ token }]) : "[]";

    const r = await fetch(`${base}/rest/$catalog/getCurrentWebUser`, {
      method: "POST",
      headers,
      body,
    });

    const txt = await r.text();
    let j: any; try { j = JSON.parse(txt); } catch { j = { __raw: txt }; }
    const res = j.result ?? j;

    // Fallback doux si no-auth pour éviter de casser l'écran
    if (!r.ok || res?.status !== "ok") {
      if (res?.message === "no-auth" || r.status === 401) {
        return {
          userId: fallbackUserId,
          isAdmin: fallbackAdmin,
          firstName: undefined,
          lastName: undefined,
          email: undefined,
        };
      }
      throw new Error(res?.message || `getCurrentWebUser KO (${r.status})`);
    }

    // 🧼 Normalise "" -> undefined pour l’UI
    const norm = (v: any) =>
      v == null || (typeof v === "string" && v.trim() === "") ? undefined : String(v);

    return {
      userId: String(res.userId ?? fallbackUserId),
      isAdmin: !!res.isAdmin,
      firstName: norm(res.firstName),
      lastName: norm(res.lastName),
      email: norm(res.email),
    };
  }

  // FileMaker
  const cfg = requireFmCfg();
  const token = await getToken();
  if (!token) throw new Error("Session expirée");

  const findUrl = `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/layouts/${encodeURIComponent(cfg.layoutUsers)}/_find`;
  const userId = (await SecureStore.getItemAsync(K.userId)) || "";

  const r = await fetch(findUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: [{ userid: userId }], limit: 1 }),
  });
  const j = await r.json().catch(() => null);

  const fd = j?.response?.data?.[0]?.fieldData ?? {};
  const isAdmin = !!Number(fd?.isAdmin);

  // mapping tolérant
  const pick = (obj: any, names: string[], fallback = "") =>
    names.find((k) => typeof obj?.[k] !== "undefined") ? obj[names.find((k) => typeof obj?.[k] !== "undefined") as string] : fallback;

  const firstName = pick(fd, ["firstName", "firstname", "FirstName", "Prenom", "First_Name", "first name", "First Name"]);
  const lastName = pick(fd, ["lastName", "lastname", "LastName", "Nom", "Last_Name", "last name", "Last Name"]);
  const email = pick(fd, ["email", "Email", "mail", "Mail", "eMail"]);

  return { userId, isAdmin, firstName, lastName, email };
}

// Mise à jour partielle du profil courant
export async function updateCurrentWebUser(patch: Partial<WebUserProfile>): Promise<WebUserProfile> {
  await ensureConfig();
  const kind = (CFG && CFG.kind) || (await getBackendKind()) || "4d";

  if (kind === "4d") {
    const base =
      (CFG && CFG.kind === "4d" && (CFG as FourDConfig).baseUrl) || BASE;
    if (!base) throw new Error("Endpoint 4D non configuré");

    const token = await getToken();

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers["X-Auth"] = token;
    }

    // ✅ IMPORTANT : token dans le body (vu par _resolveUid)
    const bodyObj = token ? { token, ...patch } : { ...patch };
    const r = await fetch(`${base}/rest/$catalog/updateCurrentWebUser`, {
      method: "POST",
      headers,
      body: JSON.stringify([bodyObj]),
    });

    if (!r.ok) {
      const txt = await r.text().catch(() => "");
      // Fallback doux si no-auth
      if (txt.includes("no-auth") || r.status === 401) {
        return getCurrentWebUser();
      }
      throw new Error(`4D update failed (${r.status}) ${txt}`);
    }
    return getCurrentWebUser();
  }


  // FileMaker
  const cfg = requireFmCfg();
  const token = await getToken();
  if (!token) throw new Error("Session expirée");

  // 1) retrouver recordId via _find
  const userId = (await SecureStore.getItemAsync(K.userId)) || "";
  const findUrl = `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/layouts/${encodeURIComponent(cfg.layoutUsers)}/_find`;
  const findRes = await fetch(findUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: [{ userid: userId }], limit: 1 }),
  });
  const findJson = await findRes.json().catch(() => null);
  const rec = findJson?.response?.data?.[0];
  const recordId = rec?.recordId;
  if (!recordId) throw new Error("Utilisateur introuvable");

  // 2) PATCH du record
  const editUrl = `${cfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(cfg.db)}/layouts/${encodeURIComponent(cfg.layoutUsers)}/records/${recordId}`;

  // mapping champs FM (adapte si besoin)
  const fieldData: Record<string, any> = {};
  if (typeof patch.firstName !== "undefined") fieldData.firstName = patch.firstName;
  if (typeof patch.lastName !== "undefined") fieldData.lastName = patch.lastName;
  if (typeof patch.email !== "undefined") fieldData.email = patch.email;

  const editRes = await fetch(editUrl, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ fieldData }),
  });
  if (!editRes.ok) {
    const txt = await editRes.text().catch(() => "");
    throw new Error(`FM update failed (${editRes.status}) ${txt}`);
  }

  return getCurrentWebUser();
}
