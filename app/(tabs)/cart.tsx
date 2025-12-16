import { Colors } from "@/constants/Colors";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { BlurView } from "expo-blur";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as SecureStore from "expo-secure-store";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  addToCart as addToCart4D,
  confirmOrder as confirmOrder4D,
  ensureDraftOrderId as ensureDraftOrderId4D,
  getOrder as getOrder4D,
  getProductImageDataUri as getProductImageDataUri4D,
  listProducts as listProducts4D,
  removeLine as removeLine4D,
  type OrderDTO,
} from "../../api/api";
import { setCartBadge } from "../../lib/cartBridge";

// ==== FM
import {
  addToCartFm,
  confirmOrderFm,
  ensureDraftOrderIdFm,
  getAvailableFmFor,
  getOrderFm,
  removeLineFm,
} from "../../api/fm";

// auth headers (FM images protégées)
import { authHeaders } from "../../api/login";

type BackendKind = "4d" | "fm";

/* ---------- logger ---------- */
const L = (tag: string, obj?: any) => {
  try {
    // @ts-ignore
    console.log(" [CART]", tag, obj ? JSON.stringify(obj) : "");
  } catch {
    // no-op
  }
};

/* ---------- helpers couleurs ---------- */
const opac = (hex: string, a = 0.16) => {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};
const withA = (hex: string, a = 0.5) => {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};

/* ============================================================
  SKELETON overlay adapté aux cartes du panier
============================================================ */
function CartSkeletonOverlay({ progress }: { progress: SharedValue<number> }) {
  const [w, setW] = useState(0);
  const bandW = Math.max(100, Math.floor(w * 0.45));

  const shimmerStyle = useAnimatedStyle(() => {
    const travel = w > 0 ? w * 2 : 600;
    const start = -(w > 0 ? w : 300);
    return { transform: [{ translateX: start + progress.value * travel }] };
  }, [w, progress]);

  return (
    <View
      style={[StyleSheet.absoluteFillObject, { backgroundColor: "white" }]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      pointerEvents="none"
    >
      <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ flex: 1, padding: 14 }}>
          <View style={{ height: 16, width: "85%", backgroundColor: "#ECEFF3", borderRadius: 8, marginBottom: 8 }} />
          <View style={{ height: 14, width: "60%", backgroundColor: "#ECEFF3", borderRadius: 8, marginBottom: 10 }} />
          <View style={{ height: 12, width: "40%", backgroundColor: "#ECEFF3", borderRadius: 8 }} />
          <View style={{ height: 26 }} />
          <View style={{ height: 20, width: 120, backgroundColor: "#F1F3F5", borderRadius: 999, marginTop: "auto" }} />
        </View>
        <View style={{ width: 120, backgroundColor: "#ECEFF3" }} />
      </View>

      <Animated.View
        style={[
          { position: "absolute", top: 0, bottom: 0, left: -bandW, width: bandW },
          shimmerStyle,
        ]}
      >
        <LinearGradient
          colors={["transparent", "rgba(255,255,255,0.6)", "transparent"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
    </View>
  );
}

/* ============================================================
  SmartImage (anti-blink) — placeholder expo-blur compatible Expo Go
============================================================ */
function SmartImage({
  source,
  onReady,
  readyKey,
  blurTint = "light",
  blurIntensity = 40,
}: {
  source?: { uri: string; headers?: Record<string, string> };
  onReady?: (k: string) => void;
  readyKey: string;
  blurTint?: "light" | "dark" | "system";
  blurIntensity?: number;
}) {
  const [loaded, setLoaded] = useState(false);
  const [hasSource, setHasSource] = useState<boolean>(!!(source && source.uri));
  const timerRef = useRef<any>(null);
  const doneRef = useRef(false);
  const onReadyRef = useRef(onReady);
  useEffect(() => { onReadyRef.current = onReady; }, [onReady]);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    setLoaded(true);
    onReadyRef.current?.(readyKey);
  }, [readyKey]);

  // (Re)initialise à chaque source
  useEffect(() => {
    const ok = !!(source && source.uri);
    setHasSource(ok);
    doneRef.current = false;
    setLoaded(!ok); // si pas de source → considéré comme "ready"
    if (timerRef.current) clearTimeout(timerRef.current);

    if (ok) {
      // timer de sécurité pour ne jamais bloquer le skeleton global
      timerRef.current = setTimeout(finish, 2000);
    } else {
      // aucune image → signaler "ready" immédiatement
      const id = setTimeout(finish, 0);
      return () => clearTimeout(id);
    }

    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.uri, finish]);

  return (
    <View style={{ flex: 1, position: "relative" }}>
      {/* Fond neutre + flou only si une image doit charger */}
      {!loaded && hasSource && (
        <>
          <LinearGradient
            colors={["#F0F2F5", "#E8EBF0"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { opacity: 0.9 }]}
          />
          <BlurView
            tint={blurTint}
            intensity={blurIntensity}
            style={StyleSheet.absoluteFill}
          />
        </>
      )}

      <ExpoImage
        source={source}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={150}
        cachePolicy="memory-disk"
        onLoadStart={() => { if (hasSource) setLoaded(false); }}
        onLoadEnd={finish}
        onError={finish}
      />
    </View>
  );
}

/* ============================================================
  SecureStore: ID par backend (évite mélange 4D/FM)
============================================================ */
const keyForBackend = (isFM: boolean) => (isFM ? "orderId_fm" : "orderId_4d");

async function readOrderIdForBackend(isFM: boolean) {
  const k = keyForBackend(isFM);
  let s = await SecureStore.getItemAsync(k);

  // compat ancienne clé commune
  if (!s) {
    const legacy = await SecureStore.getItemAsync("orderId");
    if (legacy) {
      s = legacy;
      await SecureStore.setItemAsync(k, s);
    }
  }
  return s ? Number(s) : null;
}

async function writeOrderIdForBackend(isFM: boolean, oid: number) {
  const k = keyForBackend(isFM);
  await SecureStore.setItemAsync(k, String(oid));
  await SecureStore.setItemAsync("orderId", String(oid)); // compat écrans non migrés
}

async function clearOrderIdForBackend(isFM: boolean) {
  const k = keyForBackend(isFM);
  await SecureStore.deleteItemAsync(k);
  await SecureStore.deleteItemAsync("orderId");
}

/* ---------- Fond décoratif (statique) ---------- */
function BackgroundHalos({ tint }: { tint: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[withA(tint, 0.10), "transparent"]}
        start={{ x: 0.2, y: 0.0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: "absolute",
          top: -160,
          right: -190,
          width: 560,
          height: 560,
          borderRadius: 560,
          transform: [{ rotate: "-18deg" }],
        }}
      />
      <LinearGradient
        colors={[withA(tint, 0.06), "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: "absolute",
          top: -200,
          right: -240,
          width: 720,
          height: 720,
          borderRadius: 720,
        }}
      />
      <LinearGradient
        colors={["transparent", withA(tint, 0.08)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.2, y: 1 }}
        style={{
          position: "absolute",
          left: -220,
          bottom: -260,
          width: 620,
          height: 620,
          borderRadius: 620,
          transform: [{ rotate: "12deg" }],
        }}
      />
    </View>
  );
}

/* ============================================================
  🎉 EmojiBurst overlay (confetti d’emojis)
============================================================ */
function EmojiBurst({ fireKey }: { fireKey: number }) {
  const { width, height } = useWindowDimensions();
  const [alive, setAlive] = useState(false);

  // paramètres
  const COUNT = 26;
  const EMOJIS = ["🎉", "🎊", "✨", "🎈", "🥳", "💥"];
  const originX = width / 2;
  const originY = height * 0.7;

  // génère des particules à chaque fireKey
  const parts = useMemo(() => {
    const rand = () => Math.random();
    return new Array(COUNT).fill(0).map((_, i) => {
      const angle = (rand() * Math.PI) - Math.PI / 2; // éventail gauche/droite
      const speed = 500 + rand() * 700;               // vitesse initiale
      const vx = Math.cos(angle) * speed;
      const vy = -Math.abs(Math.sin(angle) * speed) - (300 + rand() * 300); // fort vers le haut
      const drift = (rand() - 0.5) * 120;             // petite dérive horizontale
      const size = 18 + rand() * 18;
      const delay = Math.floor(rand() * 120);         // départ échelonné
      const emoji = EMOJIS[Math.floor(rand() * EMOJIS.length)];
      const rotDir = rand() < 0.5 ? -1 : 1;
      return { vx, vy, drift, size, delay, emoji, rotDir, id: `${fireKey}-${i}` };
    });
  }, [fireKey, width, height]);

  useEffect(() => {
    if (fireKey > 0) {
      setAlive(true);
      const t = setTimeout(() => setAlive(false), 1700);
      return () => clearTimeout(t);
    }
    return;
  }, [fireKey]);

  if (!alive || fireKey <= 0) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {parts.map((p) => (
        <BurstPiece
          key={p.id}
          x0={originX}
          y0={originY}
          w={width}
          h={height}
          {...p}
        />
      ))}
    </View>
  );
}

function BurstPiece({
  x0, y0,
  vx, vy, drift, size, delay, emoji, rotDir,
}: {
  x0: number; y0: number;
  vx: number; vy: number; drift: number; size: number; delay: number;
  emoji: string; rotDir: number;
}) {
  // phase animée 0 → 1 (montée) → 2 (descente)
  const phase = useSharedValue(0);

  useEffect(() => {
    phase.value = withDelay(
      delay,
      withSequence(
        withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }),
        withTiming(2, { duration: 1000, easing: Easing.in(Easing.quad) })
      )
    );
  }, [delay, phase]);

  // styles animés calculés côté UI (pas de listener JS)
  const style = useAnimatedStyle(() => {
    const p = phase.value;
    const p1 = Math.min(1, p);       // montée 0..1
    const p2 = Math.max(0, p - 1);   // descente 0..1

    const jump = vy * p1;                  // impulsion vers le haut
    const gravity = 1200 * p2 * p2;        // chute “gravité”
    const dx = vx * p1 + drift * p2;       // drift à la descente

    const tx = x0 + dx * 0.45;
    const ty = y0 + jump * 0.35 + gravity;
    const rot = (p1 * 720 + p2 * 540) * rotDir;
    const op = 1 - p2;

    return {
      position: "absolute",
      left: 0,
      top: 0,
      transform: [
        { translateX: tx - size / 2 },
        { translateY: ty - size / 2 },
        { rotate: `${rot}deg` },
      ],
      opacity: op,
    };
  });

  return (
    <Animated.Text style={[style, { fontSize: size }]}>
      {emoji}
    </Animated.Text>
  );
}

/* ============================================================
  Écran
============================================================ */
export default function CartScreen() {
  const { t } = useTranslation("cart");

  const [backend, setBackend] = useState<BackendKind>("4d");
  const isFM = backend === "fm";

  const theme = isFM ? Colors.filemaker : Colors.FourD;
  const TINT = theme.tint ?? "#4f46e5";
  const TEXT = theme.text ?? "#11181C";
  const TITLEC = theme.title ?? TINT;

  const [orderId, setOrderId] = useState<number | null>(null);
  const [data, setData] = useState<OrderDTO | null>(null);
  const [loading, setLoading] = useState(true);

  // 4D: data URI cache
  const [imgMap4D, setImgMap4D] = useState<Record<number, string>>({});
  // FM: headers pour images protégées
  const [imgHeadersFm, setImgHeadersFm] = useState<Record<string, string> | undefined>(undefined);

  // skeleton sync
  const shimmer = useSharedValue(0);
  const [epoch, setEpoch] = useState(0);
  const [imgEpoch, setImgEpoch] = useState(0);

  // 🎉 clé pour déclencher le burst
  const [partyKey, setPartyKey] = useState(0);

  // 🔐 anti-races: ne laisser appliquer que la dernière requête
  const reqIdRef = useRef(0);

  useEffect(() => {
    shimmer.value = 0;
    shimmer.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.bezier(0.5, 0, 0.25, 1) }),
      -1,
      true
    );
  }, [epoch, shimmer]);

  // backend courant
  useEffect(() => {
    SecureStore.getItemAsync("backend").then((v) => {
      const val = v === "fm" ? "fm" : "4d";
      setBackend(val);
      L("backend:set", { backend: val });
    });
  }, []);

  // orderId + headers FM (lecture initiale)
  useEffect(() => {
    (async () => {
      const existing = await readOrderIdForBackend(isFM);
      L("orderId:read", { existing, isFM });
      setOrderId(existing ?? null);

      const h = await authHeaders().catch(() => null);
      if (h && (h.Authorization || (h as any)["X-Auth"])) {
        setImgHeadersFm(h);
        L("authHeaders:set", { hasAuth: true });
      }
    })();
  }, [isFM]);

  // charge (silent possible) — re-lit systématiquement l’orderId + garde-fous contre les courses
  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = !!opts?.silent;

      const myReq = ++reqIdRef.current;
      const myBackend = backend;
      const myIsFM = myBackend === "fm";

      if (!silent) setLoading(true);
      L("load:start", { isFM: myIsFM, orderId, silent });

      try {
        // ⚠️ relecture systématique de l’orderId stocké (Produits peut l’avoir changé)
        let oid = await readOrderIdForBackend(myIsFM);

        if (!oid) {
          oid = myIsFM ? await ensureDraftOrderIdFm() : await ensureDraftOrderId4D();
          await writeOrderIdForBackend(myIsFM, oid);
          L("load:ensureDraftOrderId", { backend: myIsFM ? "fm" : "4d", oid });
        }

        // si le backend a changé pendant l’attente → abandonner
        if (reqIdRef.current !== myReq || backend !== myBackend) return;
        if (oid !== orderId) setOrderId(oid);

        const o = myIsFM ? await getOrderFm(oid) : await getOrder4D(oid);

        if (reqIdRef.current !== myReq || backend !== myBackend) return;

        L("load:result", { backend: myIsFM ? "fm" : "4d", lines: (o?.lines || []).length, totalHT: o?.totalHT ?? 0 });
        setData(o);

        // FM peut “rebondir” 0 juste après écriture → revalidation légère
        if (myIsFM && (!o?.lines || o.lines.length === 0)) {
          setTimeout(async () => {
            // ne relancer que si on est toujours la requête courante / bon backend
            if (reqIdRef.current !== myReq || backend !== myBackend) return;
            const o2 = await getOrderFm(oid);
            if (reqIdRef.current !== myReq || backend !== myBackend) return;
            L("load:result", { backend: "fm(retry)", lines: (o2?.lines || []).length, totalHT: o2?.totalHT ?? 0 });
            setData(o2);
          }, 300);
        }
      } catch (e: any) {
        if (reqIdRef.current !== myReq || backend !== myBackend) return;
        Alert.alert(t("title"), e?.message || t("errors.load"));
      } finally {
        if (reqIdRef.current !== myReq || backend !== myBackend) return;
        if (!silent) setLoading(false);
      }
    },
    [backend, orderId, t]
  );

  // Recharge automatique à chaque focus (retour depuis Produits)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Précharge images 4D (FM utilise des URLs directes protégées)
  useEffect(() => {
    if (isFM) return;
    const lines = data?.lines ?? [];
    const ids = Array.from(new Set(lines.map((l) => l.productId).filter(Boolean)));
    const toFetch = ids.filter((id) => !imgMap4D[id]);
    if (!toFetch.length) return;

    (async () => {
      const pairs = await Promise.all(
        toFetch.map(async (id) => {
          try {
            const uri = await getProductImageDataUri4D(id);
            return [id, uri] as const;
          } catch {
            return [id, ""] as const;
          }
        })
      );
      const next: Record<number, string> = {};
      for (const [id, uri] of pairs) if (uri) next[id] = uri;
      if (Object.keys(next).length) setImgMap4D((prev) => ({ ...prev, ...next }));
    })();
  }, [isFM, data?.lines]);

  const isCancelled = (s?: string) => (s || "").toLowerCase() === "cancelled";
  const isReserved = (s?: string) => (s || "").toLowerCase() === "reserved";

  type LineVM = {
    key: string;
    lineId: number;
    productId: number;
    productKey?: string | number; // FM: clé brute
    warehouseId?: any;
    name: string;
    unitPrice: number;
    qty: number;
    status?: string;
    imageUrl?: string;
    imageData?: string;
  };

  const buildVM = useCallback((src: OrderDTO["lines"] | undefined): LineVM[] => {
    const rows = (src ?? []).filter((l) => !isCancelled(l.status));
    const map = new Map<string, LineVM>();

    for (const l of rows) {
      const w = (l as any).warehouseId ?? l.warehouseId ?? "";
      const pk = (l as any).productKey; // FM
      const pidForKey = pk != null ? String(pk) : String(l.productId);
      const key = `${pidForKey}::${String(w)}`;

      const prev = map.get(key);
      map.set(key, {
        key,
        lineId: l.id,
        productId: l.productId,
        productKey: pk,
        warehouseId: w,
        name: l.name,
        unitPrice: l.unitPrice,
        qty: (prev?.qty ?? 0) + (l.qty ?? 0),
        status: l.status,
        imageUrl: (l as any).imageUrl,
        imageData: (l as any).imageData,
      });
    }

    const out = Array.from(map.values()).sort((a, b) =>
      String(a.name).localeCompare(String(b.name), "fr")
    );
    L("buildVM", { src: rows.length, vm: out.length });
    return out;
  }, []);

  const [vmLines, setVmLines] = useState<LineVM[]>([]);
  useEffect(() => {
    const before = vmLines.length;
    const next = buildVM(data?.lines);
    setVmLines(next);
    if (next.length > before) {
      setImgReady({});
      setImgEpoch((e) => e + 1);
      L("vmLines:grow", { from: before, to: next.length, imgEpoch: imgEpoch + 1 });
    }
  }, [buildVM, data?.lines]);

  // Badge onglet
  useEffect(() => {
    const badge = vmLines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
    setCartBadge(badge);
  }, [vmLines]);

  const canConfirm =
    (data?.statusOrder ?? "").toUpperCase() === "DRAFT" &&
    vmLines.some((l) => isReserved(l.status));

  // ===== skeleton all-cards sync =====
  const [imgReady, setImgReady] = useState<Record<string, boolean>>({});
  const onImgReady = useCallback((k: string) => {
    setImgReady((m) => (m[k] ? m : { ...m, [k]: true }));
  }, []);

  const allReady = useMemo(() => {
    if (isFM) return true;
    if (loading) return false;
    if (!vmLines.length) return true;
    return vmLines.every((l) => {
      const hasImg = !!(imgMap4D[l.productId] || l.imageData);
      return !hasImg || !!imgReady[l.key];
    });
  }, [isFM, loading, vmLines, imgReady, imgMap4D]);

  /* ============================================================
     MAJ déterministes (pessimistes) + lock par article
     ============================================================ */
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const setBusyKey = (k: string, v: boolean) =>
    setBusy((m) => (v ? { ...m, [k]: true } : (() => { const n = { ...m }; delete n[k]; return n; })()));

  // normalise l'entrepôt (4D peut renvoyer null/undefined/0)
  const normWh = (w: any) => String(w ?? "");

  // 4D: décrément = remove + recreate(q-1), sélection en normalisant l'entrepôt
  const decrement4D = useCallback(async (vm: LineVM) => {
    const oid = orderId!;
    L("DEC 4D:getOrder", { key: vm.key, oid });
    const fresh = await getOrder4D(oid);
    const line = (fresh.lines ?? [])
      .filter((l) => String(l.status || "").toLowerCase() !== "cancelled")
      .find((l) => {
        const lw = normWh((l as any).warehouseId ?? l.warehouseId);
        const vw = normWh(vm.warehouseId);
        return l.productId === vm.productId && lw === vw;
      });

    if (!line) {
      L("DEC 4D:no-line", { key: vm.key });
      return;
    }
    const q = Number(line.qty ?? 0) || 0;
    if (q <= 1) {
      await removeLine4D(line.id);
    } else {
      await removeLine4D(line.id);
      await addToCart4D(oid, vm.productId, q - 1, vm.warehouseId);
    }
  }, [orderId]);

  // FM helpers
  const fmSameKey = (l: any, vm: LineVM) => {
    const lw = normWh((l?.warehouseId ?? l?.warehouseId));
    const vw = normWh(vm.warehouseId);
    const lKey = String((l?.productKey ?? l?.productId));
    const vKey = String(vm.productKey ?? vm.productId);
    return lw === vw && lKey === vKey && String(l?.status || "").toLowerCase() !== "cancelled";
  };

  // FM: décrément déterministe (remove line puis add back q-1)
  const decrementFM = useCallback(async (vm: LineVM) => {
    const oid = orderId!;
    L("DEC FM:getOrder", { key: vm.key, oid });
    const fresh = await getOrderFm(oid);
    const matches = (fresh.lines as any[])
      .filter((l) => fmSameKey(l, vm))
      .sort((a, b) => (b.id ?? 0) - (a.id ?? 0));

    if (!matches.length) return;

    const top = matches[0];
    const q = Number(top.qty ?? 0) || 0;

    if (q <= 1) {
      await removeLineFm(top.id);
    } else {
      await removeLineFm(top.id);
      const fmKey = vm.productKey ?? vm.productId;
      await addToCartFm(oid, fmKey, q - 1, vm.warehouseId);
    }
  }, [orderId]);

  const increment = useCallback(async (vm: LineVM) => {
    if (!orderId) return;
    if (busy[vm.key]) return;
    L("ui:plus:press", { key: vm.key, qty: vm.qty });
    setBusyKey(vm.key, true);
    try {
      if (isFM) {
        const fmKey = vm.productKey ?? vm.productId;
        const left = await getAvailableFmFor(fmKey);
        console.log("[CART][FM] left=", left, "key=", String(fmKey));
        if (left <= 0) {
          Alert.alert(t("alerts.title"), t("errors.outOfStock") || "Stock insuffisant.");
          return;
        }
        L("INC FM:req", { fmKey: String(fmKey), oid: orderId, wh: normWh(vm.warehouseId) });
        await addToCartFm(orderId, fmKey, 1, vm.warehouseId);
      } else {
        L("INC 4D:req", { pid: vm.productId, oid: orderId, wh: normWh(vm.warehouseId) });
        // récupère le dispo courant pour ce produit
        const prods = await listProducts4D();
        const p = prods.find((x) => x.ID === vm.productId);
        const left = Math.max(0, (p?.available ?? 0));
        if (left <= 0) {
          Alert.alert(t("alerts.title"), t("errors.outOfStock") || "Stock insuffisant."); return;
        }
        L("INC 4D:req", { pid: vm.productId, oid: orderId, wh: normWh(vm.warehouseId) });
        await addToCart4D(orderId, vm.productId, 1, vm.warehouseId);
      }
      await load({ silent: true });
      setTimeout(() => load({ silent: true }), 200); // revalidation douce
    } catch (e: any) {
      Alert.alert(t("alerts.title"), e?.message || t("errors.update"));
    } finally {
      setBusyKey(vm.key, false);
    }
  }, [orderId, isFM, busy, load, t]);

  const decrement = useCallback(async (vm: LineVM) => {
    if (!orderId) return;
    if (busy[vm.key]) return;
    L("ui:minus:press", { key: vm.key, qty: vm.qty });
    setBusyKey(vm.key, true);
    try {
      if (isFM) {
        L("DEC# FM start", { key: vm.key, qty: vm.qty });
        await decrementFM(vm);
      } else {
        L("DEC# 4D start", { key: vm.key, qty: vm.qty, oid: orderId });
        await decrement4D(vm);
      }
      await load({ silent: true });
      setTimeout(() => load({ silent: true }), 200); // revalidation douce
    } catch (e: any) {
      Alert.alert(t("alerts.title"), e?.message || t("errors.update"));
    } finally {
      setBusyKey(vm.key, false);
    }
  }, [orderId, isFM, busy, decrementFM, decrement4D, load, t]);

  const confirm = async () => {
    if (!orderId) return;
    try {
      if (isFM) await confirmOrderFm(orderId);
      else await confirmOrder4D(orderId);

      await clearOrderIdForBackend(isFM);
      setOrderId(null);
      setData(null);
      await setCartBadge(0);

      // 🎉 lance le feu d’artifice d’emojis (sans listener)
      setPartyKey((k) => k + 1);

      Alert.alert(t("alerts.title"), t("success.confirmed"));
    } catch (e: any) {
      Alert.alert(t("alerts.title"), e?.message || t("errors.confirm"));
    }
  };

  const priceEUR = (n?: number | null) => {
    const v = typeof n === "number" && isFinite(n) ? n : 0;
    try {
      return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 }).format(v);
    } catch {
      return `${v.toFixed(2).replace(".", ",")} €`;
    }
  };

  if (loading && !data) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator />
      </View>
    );
  }

  const cardShadow = {
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 4,
  };

  const SkeletonList = () => {
    const count = Math.max(3, Math.min(6, vmLines.length || 4));
    return (
      <View style={{ gap: 12 }}>
        {new Array(count).fill(0).map((_, i) => (
          <View key={i} style={[styles.card, cardShadow, { overflow: "hidden" }]}>
            <View style={{ height: 150, flexDirection: "row" }}>
              <CartSkeletonOverlay progress={shimmer} />
            </View>
          </View>
        ))}
      </View>
    );
  };

  const itemsCount = vmLines.length;
  const countLabel = itemsCount === 1 ? t("count", { count: itemsCount }) : t("count_plural", { count: itemsCount });

  return (
    <View style={{ flex: 1, backgroundColor: "#F7F8FA" }}>
      {/* Fond décoratif statique */}
      <BackgroundHalos tint={TINT} />

      {/* 🎉 overlay confetti d’emojis */}
      <EmojiBurst fireKey={partyKey} />

      <View style={{ flex: 1, paddingLeft: 22, paddingRight: 22, paddingTop: 56, paddingBottom: 24 }}>
        {/* Header large */}
        <View style={{ marginBottom: 6 }}>
          <Text style={{ fontSize: 34, fontWeight: "900", letterSpacing: -0.3, color: TITLEC }}>
            {t("title")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
            <Text style={{ fontSize: 14, color: "#6E6E73" }}>
              {countLabel} •{" "}
            </Text>
            <View
              style={{
                marginLeft: 6,
                backgroundColor: opac(TINT, 0.20),
                borderColor: opac(TINT, 0.38),
                borderWidth: 0.6,
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "800", color: TITLEC }}>
                {isFM ? t("backend.fm") : t("backend.4d")}
              </Text>
            </View>
          </View>
        </View>

        {/* Liste + overlay skeleton */}
        <View style={{ flex: 1, position: "relative" }}>
          <FlatList
            data={vmLines}
            keyExtractor={(x) => x.key}
            extraData={`${epoch}-${imgEpoch}-${Object.keys(busy).join(",")}`}
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={async () => {
                  setEpoch((e) => e + 1);
                  await load();
                }}
              />
            }
            ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
            ListEmptyComponent={<Text style={{ color: TEXT }}>{t("empty")}</Text>}
            style={{ opacity: allReady ? 1 : 0 }}
            pointerEvents={allReady ? "auto" : "none"}
            renderItem={({ item }) => {
              const fmImage =
                item.imageUrl ? { uri: item.imageUrl, headers: imgHeadersFm || {} } : undefined;
              const fourdImage =
                imgMap4D[item.productId] || item.imageData
                  ? { uri: imgMap4D[item.productId] || (item.imageData as string) }
                  : undefined;

              const qtyBoxShadow = {
                shadowColor: "#000",
                shadowOpacity: 0.08,
                shadowOffset: { width: 0, height: 3 },
                shadowRadius: 6,
                elevation: 3,
              };

              const isBusy = !!busy[item.key];

              return (
                <View style={[styles.card, cardShadow]}>
                  {/* Pilule quantité flottante */}
                  <View
                    style={[
                      {
                        position: "absolute",
                        left: 12,
                        bottom: 12,
                        zIndex: 3,
                        backgroundColor: "white",
                        borderRadius: 999,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 14,
                        borderWidth: 1,
                        borderColor: "#EEE",
                      },
                      qtyBoxShadow,
                    ]}
                  >
                    <TouchableOpacity onPress={() => !isBusy && decrement(item)} disabled={isBusy}>
                      {isBusy ? (
                        <ActivityIndicator />
                      ) : (
                        <Ionicons name="remove" size={18} color={TEXT} />
                      )}
                    </TouchableOpacity>

                    <View style={{ minWidth: 28, alignItems: "center" }}>
                      <Text style={{ fontWeight: "900", color: TINT }}>
                        {String(item.qty).padStart(2, "0")}
                      </Text>
                    </View>

                    <TouchableOpacity onPress={() => !isBusy && increment(item)} disabled={isBusy}>
                      {isBusy ? (
                        <ActivityIndicator />
                      ) : (
                        <Ionicons name="add" size={18} color={TEXT} />
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={{ flexDirection: "row" }}>
                    <View style={{ flex: 1, padding: 14, paddingTop: 14 }}>
                      <Text
                        style={{ fontWeight: "800", fontSize: 16, color: TEXT, letterSpacing: -0.15 }}
                        numberOfLines={2}
                      >
                        {item.name || "—"}
                      </Text>

                      <Text style={{ marginTop: 6, color: TITLEC, fontWeight: "900" }}>
                        {priceEUR(item.unitPrice)}
                      </Text>

                      {String(item.status || "").toLowerCase() === "reserved" ? (
                        <Text style={{ marginTop: 2, color: "#9BA1A6", fontSize: 12 }}>
                          {t("status.reserved")}
                        </Text>
                      ) : null}
                    </View>

                    <View style={{ width: 120, height: 150, backgroundColor: "#EEE" }}>
                      <SmartImage
                        key={`${item.key}:${imgEpoch}`}
                        source={isFM ? fmImage : fourdImage}
                        onReady={onImgReady}
                        readyKey={item.key}
                      />
                    </View>
                  </View>
                </View>
              );
            }}
          />

          {!allReady && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SkeletonList />
            </View>
          )}
        </View>

        {/* Total + CTA */}
        <View style={{ marginTop: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#EAEAEA" }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
            <Text style={{ fontSize: 16, color: "#6E6E73" }}>{t("total")}</Text>
            <Text style={{ fontSize: 20, fontWeight: "900", color: TITLEC }}>
              {priceEUR(data?.totalHT ?? 0)}
            </Text>
          </View>

          <TouchableOpacity
            onPress={confirm}
            disabled={!canConfirm}
            style={[
              {
                height: 56,
                borderRadius: 28,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: TINT,
                opacity: canConfirm ? 1 : 0.45,
                shadowColor: "#000",
                shadowOpacity: 0.12,
                shadowOffset: { width: 0, height: 6 },
                shadowRadius: 12,
                elevation: 4,
              },
            ]}
          >
            <Text style={{ color: "white", fontWeight: "900", letterSpacing: 0.2 }}>
              {t("confirm")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

/* ---------- Styles ---------- */
const styles = StyleSheet.create({
  card: {
    backgroundColor: "white",
    borderRadius: 18,
    overflow: "hidden",
    position: "relative",
    borderWidth: 1,
    borderColor: "#EAEAEA",
  },
});
