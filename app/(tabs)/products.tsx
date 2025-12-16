import { Colors } from "@/constants/Colors";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { BlurView } from "expo-blur";
import * as FileSystem from "expo-file-system/legacy";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

// === 4D
import {
  addToCart as addToCart4D,
  ensureDraftOrderId as ensureDraftOrderId4D,
  listProducts as listProducts4D,
  type ProductRow,
} from "../../api/api";

// === FileMaker
import {
  addToCartFm,
  ensureDraftOrderIdFm,
  listFmProducts,
} from "../../api/fm";

// === Auth unifiée
import { authHeaders, whoami } from "../../api/login";

type BackendKind = "4d" | "fm";

/* ---------- Config comportement ---------- */
const CACHE_TTL_MS = 30_000;
const REFRESH_ON_FOCUS = true;
const REFRESH_ON_APP_ACTIVE = false;

/* ---------- Utils couleurs ---------- */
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

/* ---------- Stockage OrderId (aligné avec cart.tsx) ---------- */
const keyForBackend = (isFM: boolean) => (isFM ? "orderId_fm" : "orderId_4d");
async function writeOrderIdForBackend(isFM: boolean, oid: number) {
  await SecureStore.setItemAsync(keyForBackend(isFM), String(oid)); // clé par backend
  await SecureStore.setItemAsync("orderId", String(oid));           // compat écrans non migrés
}

/* ============================================================
   SKELETON OVERLAY
   ============================================================ */
function CardSkeletonOverlay({
  imgH,
  progress,
}: {
  imgH: number;
  progress: SharedValue<number>;
}) {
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
      <View style={{ width: "100%", height: "100%", backgroundColor: "#ECEFF3" }} />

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
   FM image fetch/cache (fichier local pour URLs protégées)
   ============================================================ */
async function getFmCachedUri(remoteUrl: string, cacheKey?: string) {
  if (!remoteUrl) return undefined;

  const dir = FileSystem.cacheDirectory + "fmimg/";
  try { await FileSystem.makeDirectoryAsync(dir, { intermediates: true }); } catch { /* noop */ }

  const name = encodeURIComponent(remoteUrl + (cacheKey ? `::${cacheKey}` : ""));
  const fileUri = dir + name;

  const info = await FileSystem.getInfoAsync(fileUri);
  if (info.exists && info.size > 0) return fileUri;

  const headers = await authHeaders();
  const res = await FileSystem.downloadAsync(remoteUrl, fileUri, { headers }).catch(() => null);
  return res?.uri;
}

/* ============================================================
   SmartImage (placeholder expo-blur compatible Expo Go)
   ============================================================ */
function SmartImage({
  url,
  dataUri,
  height,
  backend,
  bustKey,
  onReady,
  readyId,
  blurTint = "light",
  blurIntensity = 40,
}: {
  url?: string;
  dataUri?: string;
  height: number;
  backend: "fm" | "4d";
  bustKey?: string;
  onReady?: (id?: number) => void;
  readyId?: number;
  blurTint?: "light" | "dark" | "system";
  blurIntensity?: number;
}) {
  const [uri, setUri] = React.useState<string | undefined>(undefined);
  const [loaded, setLoaded] = React.useState(false);
  const [hasSource, setHasSource] = React.useState(false);

  const timerRef = React.useRef<any>(null);
  const doneRef = React.useRef(false);
  const onReadyRef = React.useRef(onReady);
  useEffect(() => { onReadyRef.current = onReady; }, [onReady]);

  const safeReady = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    setLoaded(true);
    onReadyRef.current?.(readyId);
  }, [readyId]);

  useEffect(() => {
    let alive = true;
    doneRef.current = false;

    const has = !!(dataUri || url);
    setHasSource(has);
    setLoaded(!has); // si pas de source, on considère chargé

    if (timerRef.current) clearTimeout(timerRef.current);
    if (has) {
      // sécurité pour ne jamais bloquer le skeleton global
      timerRef.current = setTimeout(() => { if (alive) safeReady(); }, 2000);
    } else {
      // pas de source -> ready immédiat
      const id = setTimeout(() => { if (alive) safeReady(); }, 0);
      return () => clearTimeout(id);
    }

    (async () => {
      try {
        if (dataUri) {
          const u = dataUri.startsWith("data:") ? dataUri : `data:image/jpeg;base64,${dataUri}`;
          if (alive) setUri(u);
          return;
        }
        if (!url) {
          if (alive) setUri(undefined);
          safeReady();
          return;
        }
        if (backend === "fm") {
          const local = await getFmCachedUri(url, bustKey);
          if (alive) setUri(local);
          if (!local && alive) safeReady();
        } else {
          const sep = url.includes("?") ? "&" : "?";
          const busted = `${url}${sep}v=${bustKey ?? "0"}`;
          if (alive) setUri(busted);
        }
      } catch {
        safeReady();
      }
    })();

    return () => {
      alive = false;
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    };
  }, [url, dataUri, backend, bustKey, safeReady]);

  return (
    <View style={{ width: "100%", height, position: "relative" }}>
      {/* Placeholder flou tant que l'image n'est pas affichée */}
      {!loaded && hasSource && (
        <>
          <LinearGradient
            colors={["#F0F2F5", "#E8EBF0"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { opacity: 0.9 }]}
          />
          <BlurView tint={blurTint} intensity={blurIntensity} style={StyleSheet.absoluteFill} />
        </>
      )}

      <ExpoImage
        source={uri ? { uri } : undefined}
        style={{ width: "100%", height }}
        contentFit="cover"
        transition={150}
        cachePolicy="memory-disk"
        onLoadStart={() => { if (hasSource) setLoaded(false); }}
        onLoadEnd={safeReady}
        onError={safeReady}
      />
    </View>
  );
}

/* ============================================================
   ÉCRAN PRODUITS
   ============================================================ */
export default function ProductsScreen() {
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ProductRow[]>([]);
  const [error, setError] = useState<string>("");
  const [backend, setBackend] = useState<BackendKind>("4d");
  const [orderId, setOrderId] = useState<number | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);
  const [imgHeaders, setImgHeaders] = useState<Record<string, string>>();
  const [query, setQuery] = useState("");

  const cacheRef = useRef<{ rows: ProductRow[]; ts: number } | null>(null);
  const [epoch, setEpoch] = useState(0);

  const shimmer = useSharedValue(0);
  useEffect(() => {
    shimmer.value = 0;
    shimmer.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.bezier(0.5, 0, 0.25, 1) }),
      -1,
      true
    );
  }, [epoch, shimmer]);

  const isFM = backend === "fm";
  const theme = isFM ? Colors.filemaker : Colors.FourD;
  const TINT = theme.tint ?? "#4f46e5";
  const TEXT = theme.text ?? "#11181C";
  const TITLEC = theme.title ?? TINT;

  const { width } = useWindowDimensions();
  const PADDING_H = 22;
  const GAP = 12;
  const CARD_W = Math.floor((width - PADDING_H * 2 - GAP) / 2);
  const IMG_H = Math.round(CARD_W * 0.66);

  // ======= CACHE DE SOURCES D’IMAGES (clé headers pour bust)
  type ImgEntry = { key: string; source?: any };
  const imgCache = useRef<Record<number, ImgEntry>>({});
  const headersKey = useMemo(() => {
    if (!imgHeaders) return "";
    return imgHeaders.Authorization ?? (imgHeaders as any)["X-Auth"] ?? "";
  }, [imgHeaders]);

  useEffect(() => {
    items.forEach(upsertImgSource);
  }, [headersKey, items]);

  function upsertImgSource(p: ProductRow) {
    const cur = imgCache.current[p.ID];
    const key =
      (p.imageData ? `data:${p.imageData.length}` : `${p.imageUrl ?? ""}`) +
      "|" + headersKey;

    if (!cur || cur.key !== key) {
      let source: any = undefined;

      if (p.imageData) {
        const uri = /^data:/i.test(p.imageData)
          ? p.imageData
          : `data:image/jpeg;base64,${p.imageData}`;
        source = { uri };
      } else if (p.imageUrl) {
        let uri = p.imageUrl;
        const isFmContainer = /\/fmi\/data\//i.test(uri);
        if (isFmContainer && headersKey) {
          const sep = uri.includes("?") ? "&" : "?";
          const tk = encodeURIComponent(headersKey.slice(-16));
          uri = `${uri}${sep}tk=${tk}`;
        }
        source = { uri, headers: imgHeaders || {} };
      }

      imgCache.current[p.ID] = { key, source };
    }

    return imgCache.current[p.ID].source;
  }

  // headers pour images protégées
  useEffect(() => {
    (async () => {
      const h = await authHeaders();
      if (h.Authorization || (h as any)["X-Auth"]) setImgHeaders(h);
    })();
  }, []);

  // backend courant
  useEffect(() => {
    SecureStore.getItemAsync("backend").then((v) =>
      setBackend(v === "fm" ? "fm" : "4d")
    );
  }, []);

  // migration douce legacy -> clé par backend
  useEffect(() => {
    (async () => {
      try {
        const legacy = await SecureStore.getItemAsync("orderId");
        const perBackendKey = keyForBackend(isFM);
        const cur = await SecureStore.getItemAsync(perBackendKey);
        if (legacy && !cur) {
          await SecureStore.setItemAsync(perBackendKey, legacy);
        }
      } catch { }
    })();
  }, [isFM]);

  // garde d’auth
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        setChecking(true);
        const me = await whoami();
        if (!alive) return;
        if (!me?.connected) {
          router.replace("/login");
          return;
        }
        setChecking(false);
      })();
      return () => { alive = false; };
    }, [])
  );

  // signature liste pour éviter set inutiles
  const prevSig = useRef<string>("");

  const isActiveFlag = (p: ProductRow) => (p as any)?.isActive !== false;

  function buildSig(rows: ProductRow[]) {
    return rows
      .map((r) =>
        `${r.ID}|${r.name}|${r.price}|${r.available}|${r.imageUrl ?? ""}|${r.imageData ? r.imageData.length : 0}|${isActiveFlag(r) ? 1 : 0}`
      )
      .join(";");
  }

  function setItemsIfChanged(rows: ProductRow[]) {
    const sig = buildSig(rows);
    if (sig !== prevSig.current) {
      prevSig.current = sig;
      setItems(rows);
      rows.forEach(upsertImgSource);
    }
  }

  // rafraîchit la liste
  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = !!opts?.silent;
    setError("");
    if (!silent) {
      setLoading(true);
      setImgReady({});
      setEpoch((e) => e + 1);
    }

    try {
      const rows = isFM ? await listFmProducts() : await listProducts4D();
      setItemsIfChanged(rows);
      cacheRef.current = { rows, ts: Date.now() };
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isFM]);

  // 1) init
  useEffect(() => {
    if (checking) return;
    const cached = cacheRef.current;
    const fresh = cached && Date.now() - cached.ts < CACHE_TTL_MS;

    if (cached && fresh) {
      setItemsIfChanged(cached.rows);
      setImgReady(Object.fromEntries(cached.rows.map((r) => [r.ID, true])));
      setLoading(false);
    } else {
      load();
    }
  }, [checking, load]);

  // 2) focus
  useFocusEffect(
    useCallback(() => {
      if (!REFRESH_ON_FOCUS) return;
      const cached = cacheRef.current;
      const stale = !cached || Date.now() - cached.ts >= CACHE_TTL_MS;
      if (stale) load(); else load({ silent: true });
    }, [load])
  );

  // 3) app active
  useEffect(() => {
    if (!REFRESH_ON_APP_ACTIVE) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") {
        const cached = cacheRef.current;
        const stale = !cached || Date.now() - cached.ts >= CACHE_TTL_MS;
        if (stale) load(); else load({ silent: true });
      }
    });
    return () => sub.remove();
  }, [load]);

  // assurer commande (FM/4D)
  const ensureOrder = useCallback(async (): Promise<number> => {
    const oid = isFM ? await ensureDraftOrderIdFm() : await ensureDraftOrderId4D();
    setOrderId(oid);
    await writeOrderIdForBackend(isFM, oid);
    return oid;
  }, [isFM]);

  // refresh headers
  const refreshImgHeaders = useCallback(async () => {
    const h = await authHeaders();
    if (h.Authorization || (h as any)["X-Auth"]) setImgHeaders(h);
  }, []);
  useEffect(() => { refreshImgHeaders(); }, [refreshImgHeaders]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        setChecking(true);
        const me = await whoami();
        if (!alive) return;
        if (!me?.connected) {
          router.replace("/login");
          return;
        }
        await refreshImgHeaders();
        setChecking(false);
      })();
      return () => { alive = false; };
    }, [refreshImgHeaders])
  );

  const [imgReady, setImgReady] = useState<Record<number, boolean>>({});
  const onImgReady = useCallback((id?: number) => {
    if (typeof id !== "number") return;
    setImgReady((m) => (m[id] ? m : { ...m, [id]: true }));
  }, []);
  useEffect(() => { setImgReady({}); }, [items.length, headersKey, epoch]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? items.filter((p) => (`${p.name ?? ""} ${p.sku ?? ""}`).toLowerCase().includes(q))
      : items;

    const copy = [...base];
    copy.sort((a, b) => {
      const aBlocked = !isActiveFlag(a) || (a.available ?? 0) <= 0;
      const bBlocked = !isActiveFlag(b) || (b.available ?? 0) <= 0;
      if (aBlocked !== bBlocked) return aBlocked ? 1 : -1;
      return (a.name || "").localeCompare(b.name || "");
    });

    return copy;
  }, [items, query]);

  const allReady = useMemo(() => {
    if (checking || loading) return false;
    if (!visibleItems.length) return true;
    return visibleItems.every(
      (it) => imgReady[it.ID] || (!it.imageUrl && !it.imageData)
    );
  }, [checking, loading, visibleItems, imgReady]);

  const priceEUR = (n?: number | null) => {
    const v = typeof n === "number" && isFinite(n) ? n : 0;
    try {
      return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 }).format(v);
    } catch {
      return `${v.toFixed(2).replace(".", ",")} €`;
    }
  };

  const handleAddToCart = useCallback(async (p: ProductRow) => {
    try {
      setAddingId(p.ID);

      if (isFM) {
        // @ts-ignore
        const fmKey = (p as any).fmKey ?? String(p.ID);
        await addToCartFm(oid, fmKey, 1);
      } else {
        await addToCart4D(oid, p.ID, 1);
      }

      if (!isActiveFlag(p)) {
        Alert.alert("Produit inactif", "Ce produit n'est pas disponible à la commande.");
        return;
      }
      if ((p.available ?? 0) <= 0) {
        Alert.alert("Rupture", "Stock insuffisant.");
        return;
      }

      setAddingId(p.ID);
      const oid = await ensureOrder();
      if (isFM) {
        const fmKey = (p as any).fmKey ?? String(p.ID);
        await addToCartFm(oid, fmKey, 1);
      } else {
        await addToCart4D(oid, p.ID, 1);
      }

      const next = items.map((x) =>
        x.ID === p.ID ? { ...x, available: Math.max(0, (x.available ?? 0) - 1) } : x
      );
      setItemsIfChanged(next);
      cacheRef.current = { rows: next, ts: Date.now() };
    } catch (e: any) {
      Alert.alert("Panier", e?.message ?? "Impossible d'ajouter au panier");
    } finally {
      setAddingId(null);
    }
  }, [ensureOrder, isFM, items]);

  const cardShadow = {
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 4,
  };

  const ProductCard = React.memo(({
    item, isFM, TINT, TEXT, TITLEC, CARD_W, IMG_H, addingId, headersKey, epoch, onImgReady, onAdd
  }: {
    item: ProductRow; isFM: boolean; TINT: string; TEXT: string; TITLEC: string;
    CARD_W: number; IMG_H: number; addingId: number | null; headersKey: string; epoch: number;
    onImgReady: (id?: number) => void; onAdd: (p: ProductRow) => void;
  }) => {
    const available = typeof item.available === "number" ? item.available : 0;
    const isOut = available <= 0;
    const isActive = isActiveFlag(item);
    const isBlocked = !isActive || isOut;
    const disabled = addingId === item.ID || isBlocked;

    return (
      <View style={[styles.card, cardShadow, { width: CARD_W }]}>
        <View style={{ position: "relative" }}>
          <SmartImage
            url={item.imageUrl}
            dataUri={item.imageData}
            height={IMG_H}
            backend={isFM ? "fm" : "4d"}
            bustKey={`${item.ID}:${headersKey.slice(-16)}:${epoch}`}
            onReady={onImgReady}
            readyId={item.ID}
            // Optionnel: teinte différente selon backend
            blurTint={isFM ? "dark" : "light"}
            blurIntensity={38}
          />

          {!isActive ? (
            <View style={styles.blockOverlay} pointerEvents="none">
              <Text style={styles.blockText}>Inactif</Text>
            </View>
          ) : isOut ? (
            <View style={styles.outOverlay} pointerEvents="none">
              <Text style={styles.outText}>{isFM ? "Indisponible" : "Rupture"}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.meta}>
          <Text style={[styles.name, { color: TEXT }]} numberOfLines={2}>
            {item.name ?? "—"}
          </Text>
          <Text style={[styles.price, { color: TITLEC }]}>{priceEUR(item.price)}</Text>
          <Text style={{ marginTop: 4, fontSize: 10, color: "#9BA1A6" }}>
            Stock : {String(item.available ?? 0)}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => onAdd(item)}
          disabled={disabled}
          style={[
            styles.addBtn,
            { backgroundColor: TINT, opacity: disabled ? 0.45 : 1, borderTopRightRadius: 16, borderBottomLeftRadius: 12 },
            cardShadow,
          ]}
        >
          {addingId === item.ID ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Ionicons name="add" size={20} color="#fff" />
          )}
        </TouchableOpacity>
      </View>
    );
  }, (prev, next) => {
    return (
      prev.item.ID === next.item.ID &&
      prev.item.name === next.item.name &&
      prev.item.price === next.item.price &&
      prev.item.available === next.item.available &&
      prev.item.imageUrl === next.item.imageUrl &&
      prev.item.imageData === next.item.imageData &&
      prev.addingId === next.addingId &&
      prev.headersKey === next.headersKey &&
      prev.epoch === next.epoch &&
      prev.isFM === next.isFM &&
      prev.CARD_W === next.CARD_W &&
      prev.IMG_H === next.IMG_H &&
      prev.TINT === next.TINT &&
      prev.TEXT === next.TEXT &&
      prev.TITLEC === next.TITLEC
    );
  });

  const SkeletonGrid = () => {
    const count = Math.max(4, Math.min(8, visibleItems.length || 6));
    const data = Array.from({ length: count }, (_, i) => i);
    return (
      <View style={{ flex: 1, paddingBottom: 8 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>
          {data.map((i) => (
            <View key={i} style={[styles.card, { width: CARD_W, overflow: "hidden", marginBottom: 12 }]}>
              <View style={{ width: "100%", height: IMG_H }} />
              <View style={{ paddingVertical: 10 }} />
              <CardSkeletonOverlay imgH={IMG_H} progress={shimmer} />
            </View>
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#F7F8FA" }}>
      <BackgroundHalos tint={TINT} />

      <View style={{ flex: 1, paddingLeft: 22, paddingRight: 22, paddingBottom: 24, paddingTop: 60 }}>
        <View style={{ marginBottom: 8 }}>
          <Text style={{ fontSize: 34, fontWeight: "900", letterSpacing: -0.3, color: TITLEC }}>Produits</Text>

          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
            <Text style={{ fontSize: 14, color: "#6E6E73" }}>
              {visibleItems.length} article{visibleItems.length > 1 ? "s" : ""} •{" "}
            </Text>
            <View
              style={{
                marginLeft: 6,
                backgroundColor: opac(TINT, 0.18),
                borderColor: opac(TINT, 0.35),
                borderWidth: 0.6,
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "800", color: TITLEC }}>
                {isFM ? "FileMaker" : "4D"}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#9BA1A6" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Rechercher un produit…"
            placeholderTextColor="#9BA1A6"
            style={{ flex: 1, paddingVertical: 10, paddingLeft: 8, color: TEXT }}
          />
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={{ color: "#900" }}>Erreur : {error}</Text>
          </View>
        ) : null}

        <View style={{ flex: 1, position: "relative" }}>
          <FlatList
            data={visibleItems}
            numColumns={2}
            keyExtractor={(x) => String(x.ID)}
            extraData={`${headersKey}-${epoch}-${addingId ?? "na"}`}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load()} />}
            contentContainerStyle={{ paddingBottom: 8 }}
            columnWrapperStyle={{ justifyContent: "space-between", marginBottom: 12 }}
            style={{ opacity: allReady ? 1 : 0 }}
            pointerEvents={allReady ? "auto" : "none"}
            renderItem={({ item }) => (
              <ProductCard
                item={item}
                isFM={isFM}
                TINT={TINT}
                TEXT={TEXT}
                TITLEC={TITLEC}
                CARD_W={CARD_W}
                IMG_H={IMG_H}
                addingId={addingId}
                headersKey={headersKey}
                epoch={epoch}
                onImgReady={onImgReady}
                onAdd={handleAddToCart}
              />
            )}
            ListEmptyComponent={
              !loading && !error ? (
                <View style={{ padding: 16, alignItems: "center" }}>
                  <Text style={{ color: TEXT }}>Aucun produit</Text>
                </View>
              ) : null
            }
          />

          {!allReady && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SkeletonGrid />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

/* ---------- Fond décoratif ---------- */
function BackgroundHalos({ tint }: { tint: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[withA(tint, 0.10), "transparent"]}
        start={{ x: 0.2, y: 0.0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: "absolute",
          top: -150,
          right: -180,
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
          right: -220,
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
          left: -240,
          bottom: -260,
          width: 620,
          height: 620,
          borderRadius: 620,
          transform: [{ rotate: "10deg" }],
        }}
      />
    </View>
  );
}

/* ---------- Styles ---------- */
const styles = StyleSheet.create({
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E6E6E6",
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  errorBox: {
    padding: 12,
    borderWidth: 1,
    borderColor: "#f00",
    borderRadius: 12,
    marginBottom: 12,
    backgroundColor: "#fff",
  },
  card: {
    backgroundColor: "white",
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EAEAEA",
    marginBottom: 12,
  },
  blockOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.30)",
    alignItems: "center",
    justifyContent: "center",
  },
  blockText: { color: "white", fontWeight: "800" },
  addBtn: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  outOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  outText: { color: "white", fontWeight: "800" },
  meta: { paddingHorizontal: 10, paddingVertical: 10 },
  name: { fontWeight: "800", fontSize: 14, lineHeight: 18, minHeight: 36, letterSpacing: -0.1 },
  price: { marginTop: 6, fontWeight: "900" },
});
