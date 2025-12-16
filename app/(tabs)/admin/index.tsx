// app/(tabs)/admin.tsx
// ============================================================================
// Admin - Gestion des produits (UI iOS-like) — i18n + FIX images FM via cache local
// - FM: on télécharge l'image protégée (Bearer) -> file://... puis on l'affiche
// - 4D: on affiche l'URL directe et on bust le cache avec ?v=...
// ============================================================================

import { Colors } from "@/constants/Colors";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import * as FileSystem from "expo-file-system/legacy";
import { Image as ExpoImage } from "expo-image";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Redirect, router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  InteractionManager,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { authHeaders as fmAuthHeaders, whoami } from "../../../api/login";

// APIs produits
import {
  AdminProduct,
  listProductsAdmin,
  setProductActive,
  updateProduct,
} from "../../../api/api";

// API stock (ajoutée dans @/api/fm)
import { applyStockDelta } from "@/api/fm";

/* ======================= Types & thème ======================= */
type FilterKey = "all" | "active" | "inactive";
type Editable = AdminProduct & { imageDataNew?: string; removeImage?: boolean };
type Row = AdminProduct & { __STAMP?: number };

/* ======================= FM image cache helper ======================= */
async function getFmCachedUri(remoteUrl: string, cacheKey?: string) {
  if (!remoteUrl) return undefined;

  const dir = FileSystem.cacheDirectory + "fmimg/";
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch { }

  // IMPORTANT: ne pas ajouter de query param custom sur l'URL FM → certains FMS renvoient 400
  const name = encodeURIComponent(remoteUrl + (cacheKey ? `::${cacheKey}` : ""));
  const fileUri = dir + name;

  try {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (info.exists && info.size && info.size > 0) return fileUri;
  } catch { }

  const headers = await fmAuthHeaders(); // { Authorization: 'Bearer ...' }
  try {
    const res = await FileSystem.downloadAsync(remoteUrl, fileUri, { headers });
    return res?.uri;
  } catch {
    return undefined;
  }
}

/* ======================= SmartImage ======================= */
function SmartImage({
  url,
  dataUri,
  height,
  backend,
  bustKey,
  style,
  logLabel,
}: {
  url?: string;
  dataUri?: string;
  height: number;
  backend: "fm" | "4d";
  bustKey?: string; // pour 4D seulement (ex: String(item.__STAMP))
  style?: any;
  logLabel?: string; // pour logs debug
}) {
  const [uri, setUri] = React.useState<string | undefined>(undefined);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      if (dataUri) {
        const u = dataUri.startsWith("data:") ? dataUri : `data:image/jpeg;base64,${dataUri}`;
        if (alive) setUri(u);
        return;
      }
      if (!url) {
        if (alive) setUri(undefined);
        return;
      }

      if (backend === "fm") {
        const local = await getFmCachedUri(url, bustKey);
        if (alive) setUri(local);
      } else {
        const sep = url.includes("?") ? "&" : "?";
        const busted = `${url}${sep}v=${bustKey ?? "0"}`;
        if (alive) setUri(busted);
      }
    })();
    return () => {
      alive = false;
    };
  }, [url, dataUri, backend, bustKey]);

  return (
    <ExpoImage
      source={uri ? { uri } : undefined}
      style={[{ width: "100%", height, backgroundColor: "#F2F2F7" }, style]}
      contentFit="cover"
      transition={150}
      cachePolicy="memory-disk"
      onLoadStart={(e: any) => {
        console.log(`[IMG:${logLabel ?? "?"}] onLoadStart`, e?.source ?? e?.nativeEvent ?? {});
      }}
      onError={(e: any) => {
        console.log(`[IMG:${logLabel ?? "?"}] onError`, {
          src: uri,
          error: e?.error ?? e?.nativeEvent ?? e,
        });
      }}
    />
  );
}

/* ======================= Page ======================= */
export default function AdminScreen() {
  const { t } = useTranslation("admin");

  // --- backend FM / 4D ---
  const [backendKind, setBackendKind] = useState<"fm" | "4d">("4d");
  useEffect(() => {
    SecureStore.getItemAsync("backend").then((v) => {
      setBackendKind(v === "fm" ? "fm" : "4d");
    });
  }, []);

  const theme = backendKind === "fm" ? Colors.filemaker : Colors.FourD;
  const BASE = Colors.light;
  const ui = useMemo(
    () => ({
      tint: theme.tint,
      bg: theme.background || "#F2F2F7",
      card: BASE.card,
      label: theme.text || "#1C1C1E",
      secondary: theme.lowText || "#6E6E73",
      tertiary: "#8E8E93",
      outline: BASE.border,
      destructive: "#FF3B30",
    }),
    [theme, BASE]
  );

  /* ======================= State ======================= */
  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState<null | boolean>(null);

  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<Row[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const [open, setOpen] = useState(false); // sheet d'édition
  const [cur, setCur] = useState<Editable | null>(null);
  const [saving, setSaving] = useState(false);

  // ---- Bloc Stock (fiche) ----
  const [stockEdit, setStockEdit] = useState<number>(0);
  const [stockBusy, setStockBusy] = useState(false);

  const [chooseOpen, setChooseOpen] = useState(false); // bottom sheet source image
  const originalRef = useRef<AdminProduct | null>(null);
  const pendingPickRef = useRef<null | (() => Promise<void> | void)>(null);
  const pickingRef = useRef(false);
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /* ======================= Effets: auth + load ======================= */
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          setChecking(true);
          const me = await whoami();
          if (!alive) return;

          if (!me?.connected) {
            router.replace("/login");
            return;
          }

          const isAdmin = !!me.isAdmin;
          setAllowed(isAdmin);
          if (!isAdmin) {
            setChecking(false);
            return;
          }

          setLoading(true);
          const data = await listProductsAdmin();
          if (alive) {
            setItems((data as Row[]).map((p) => ({ ...p, __STAMP: Date.now() })));
          }
        } catch (e: any) {
          console.log("admin init error:", e);
          Alert.alert(t("common.error"), t("errors.load"));
        } finally {
          if (alive) {
            setLoading(false);
            setChecking(false);
          }
        }
      })();
      return () => {
        alive = false;
      };
    }, [t])
  );

  /* ======================= Sélecteurs ======================= */
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((it) => {
      const okFilter = filter === "all" ? true : filter === "active" ? it.isActive : !it.isActive;
      const okQuery =
        s === "" || it.name?.toLowerCase().includes(s) || it.sku?.toLowerCase().includes(s);
      return okFilter && okQuery;
    });
  }, [items, q, filter]);

  /* ======================= Handlers liste ======================= */
  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const data = await listProductsAdmin();
      setItems((data as Row[]).map((p) => ({ ...p, __STAMP: Date.now() })));
    } catch (e: any) {
      Alert.alert(t("common.error"), t("errors.adminLoad"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const toggleActive = async (p: Row, next: boolean) => {
    setBusyId(p.ID);
    setItems((prev) => prev.map((it) => (it.ID === p.ID ? { ...it, isActive: next } : it)));
    try {
      await setProductActive(p.ID, next);
    } catch (e: any) {
      setItems((prev) => prev.map((it) => (it.ID === p.ID ? { ...it, isActive: !next } : it)));
      Alert.alert(t("common.error"), t("errors.update"));
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (p: AdminProduct) => {
    originalRef.current = { ...p };
    setCur({ ...p, imageDataNew: undefined, removeImage: false });
    setStockEdit(Number(p.available ?? 0));    // 👈 init du champ Stock
    setOpen(true);
  };

  /* ======================= Image picking ======================= */
  const processPickedAsset = async (asset: any) => {
    const man = await ImageManipulator.manipulateAsync(
      asset.uri,
      [{ resize: { width: 900 } }],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    const dataUri = `data:image/jpeg;base64,${man.base64}`;
    setCur((p) => (p ? { ...p, imageDataNew: dataUri, removeImage: false } : p));
  };

  const closeSheetThen = async (fn: () => Promise<void> | void) => {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setChooseOpen(false);
    await sleep(Platform.OS === "ios" ? 220 : 0);
    await new Promise<void>((r) => InteractionManager.runAfterInteractions(() => r()));
    try {
      await fn();
    } finally {
      pickingRef.current = false;
    }
  };

  const pickFromLibrary = async () => {
    const perm = await ImagePicker.getMediaLibraryPermissionsAsync();
    let status = perm.status;
    if (status !== "granted") {
      const ask = await ImagePicker.requestMediaLibraryPermissionsAsync();
      status = ask.status;
    }
    if (status !== "granted") {
      Alert.alert(t("image.permission.mediaTitle"), t("image.permission.mediaBody"));
      return;
    }

    const MEDIA_IMAGES =
      (ImagePicker as any).MediaType?.Images ?? (ImagePicker as any).MediaTypeOptions?.Images;

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: MEDIA_IMAGES,
      allowsEditing: Platform.OS === "android",
      selectionLimit: 1,
      quality: 1,
      base64: false,
      exif: false,
    });
    if (res.canceled) return;
    await processPickedAsset(res.assets?.[0]);
  };

  const takePhoto = async () => {
    const { status, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        t("image.permission.cameraTitle"),
        t("image.permission.cameraBody"),
        canAskAgain
          ? [{ text: t("common.ok") }]
          : [
            { text: t("common.openSettings"), onPress: () => Linking.openSettings() },
            { text: t("common.cancel"), style: "cancel" },
          ]
      );
      return;
    }

    const MEDIA_IMAGES =
      (ImagePicker as any).MediaType?.Images ?? (ImagePicker as any).MediaTypeOptions?.Images;

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: MEDIA_IMAGES,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      base64: false,
      exif: false,
    });
    if (res.canceled) return;
    await processPickedAsset(res.assets?.[0]);
  };

  /* ======================= Sauvegarde ======================= */
  const save = async () => {
    if (!cur) return;
    try {
      setSaving(true);

      const trim = (v: unknown) => (v == null ? "" : String(v).trim());
      const nameTrim = trim(cur.name);
      const skuTrim = trim(cur.sku);

      const priceNum =
        typeof cur.price === "string" ? Number(String(cur.price).replace(",", ".")) : Number(cur.price);

      const payload: any = {
        productId: Number(cur.ID),
        returnImage: true,
        price: priceNum,
        isActive: !!cur.isActive,
      };
      if (nameTrim) payload.name = nameTrim;
      if (skuTrim) payload.sku = skuTrim;

      if (cur.removeImage) payload.removeImage = true;
      else if (cur.imageDataNew) payload.imageData = cur.imageDataNew;

      const res = await updateProduct(payload);
      const nextDataUri: string | undefined = res?.result?.imageData ?? (res as any)?.imageData;

      setItems((prev) =>
        prev.map((it) =>
          it.ID === cur.ID
            ? {
              ...it,
              name: payload.name ?? it.name,
              sku: payload.sku ?? it.sku,
              price: payload.price != null ? Number(payload.price) : it.price,
              isActive: payload.isActive != null ? !!payload.isActive : it.isActive,
              imageData: cur.removeImage ? undefined : nextDataUri ?? it.imageData,
              __STAMP: Date.now(), // bust 4D uniquement
            }
            : it
        )
      );

      setOpen(false);
      setCur(null);
      originalRef.current = null;
    } catch (e: any) {
      console.log("save error:", e);
      Alert.alert(t("common.error"), t("errors.save"));
    } finally {
      setSaving(false);
    }
  };

  /* ======================= Stock: appliquer le delta via StockMove ======================= */
  const applyStockChange = async () => {
    if (!cur) return;
    const current = Number(originalRef.current?.available ?? 0);
    const target = Math.round(Number(stockEdit ?? current));
    const delta = target - current;
    if (delta === 0) return;

    try {
      setStockBusy(true);
      await applyStockDelta({ productKey: cur.ID, delta, refType: "Admin" });

      // MAJ optimiste liste + fiche
      setItems(prev => prev.map(it => it.ID === cur.ID ? { ...it, available: target } : it));
      setCur(s => s ? { ...s, available: target } : s);
      if (originalRef.current) originalRef.current.available = target;

      Alert.alert("OK", delta > 0 ? `+${delta} ajouté au stock` : `${-delta} retiré du stock`);
    } catch (e: any) {
      Alert.alert("Erreur", String(e?.message ?? e));
    } finally {
      setStockBusy(false);
    }
  };

  /* ======================= Rendu ======================= */
  if (checking) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: ui.bg }}>
        <ActivityIndicator />
      </View>
    );
  }

  if (allowed === false) {
    return <Redirect href="/employees" />;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
      <StatusBar barStyle="dark-content" />

      {/* Header */}
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 6,
          paddingBottom: 6,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View>
          <Text style={{ fontSize: 34, fontWeight: "800", color: theme.title }}>
            {t("header.title")}
          </Text>
          <Text style={{ color: ui.secondary, marginTop: 2 }}>
            {t("header.subtitle", { backend: backendKind === "fm" ? "FileMaker" : "4D" })}
          </Text>
        </View>

        {/* Petit bouton historique */}
        <Pressable
          onPress={() => router.push("/admin/stock")}
          hitSlop={10}
          style={{
            height: 36,
            width: 36,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: ui.card,
            borderWidth: 1,
            borderColor: ui.outline,
          }}
        >
          <Ionicons name="time-outline" size={18} color={ui.tint} />
        </Pressable>
      </View>

      {/* Toolbar */}
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        {/* Search */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 12,
            backgroundColor: ui.card,
            borderRadius: 12,
            height: 44,
            borderWidth: 1,
            borderColor: ui.outline,
          }}
        >
          <Ionicons name="search" size={18} color={ui.tertiary} />
          <TextInput
            placeholder={t("search.placeholder")}
            placeholderTextColor={ui.tertiary}
            value={q}
            onChangeText={setQ}
            style={{ flex: 1, marginLeft: 8, color: ui.label, paddingVertical: 8 }}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
          {q.length > 0 && (
            <Pressable onPress={() => setQ("")} hitSlop={12}>
              <Ionicons name="close-circle" size={18} color={ui.tertiary} />
            </Pressable>
          )}
        </View>

        {/* Segmented */}
        <View
          style={{
            backgroundColor: ui.card,
            borderRadius: 10,
            padding: 4,
            flexDirection: "row",
            borderWidth: 1,
            borderColor: ui.outline,
          }}
        >
          {([
            { key: "all", label: t("seg.all") },
            { key: "active", label: t("seg.active") },
            { key: "inactive", label: t("seg.inactive") },
          ] as { key: FilterKey; label: string }[]).map((seg) => {
            const active = filter === seg.key;
            return (
              <Pressable
                key={seg.key}
                onPress={() => setFilter(seg.key)}
                style={{
                  flex: 1,
                  height: 32,
                  borderRadius: 8,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: active ? ui.tint : "transparent",
                }}
              >
                <Text style={{ color: active ? "white" : ui.label, fontWeight: "700" }}>
                  {seg.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Liste produits */}
      <FlatList
        data={filtered}
        keyExtractor={(e) => String(e.ID)}
        onRefresh={refresh}
        refreshing={loading}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => {
          const available = item.available ?? 0;
          const out = available <= 0;

          return (
            <View
              style={{
                backgroundColor: ui.card,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: ui.outline,
                overflow: "hidden",
              }}
            >
              <View style={{ flexDirection: "row", padding: 12, alignItems: "center" }}>
                {/* Thumb : SmartImage (FM) / URL directe (4D) */}
                <SmartImage
                  logLabel={`list:${item.ID}`}
                  url={item.imageUrl}
                  dataUri={undefined}
                  height={56}
                  backend={backendKind === "fm" ? "fm" : "4d"}
                  bustKey={String(item.__STAMP ?? 0)} // utilisé seulement côté 4D
                  style={{ width: 56, borderRadius: 10, borderWidth: 1, borderColor: ui.outline, backgroundColor: "#EFEFF0" }}
                />

                {/* Middle */}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={{ fontSize: 17, fontWeight: "700", color: ui.label }} numberOfLines={1}>
                    {item.name || "—"}
                  </Text>
                  <Text style={{ color: ui.secondary, marginTop: 1 }} numberOfLines={1}>
                    {t("list.skuAndPrice", {
                      sku: item.sku || "—",
                      price:
                        typeof item.price === "number"
                          ? item.price.toFixed(2)
                          : String(item.price),
                    })}
                  </Text>
                  <Text style={{ color: out ? ui.destructive : ui.tertiary, marginTop: 2 }}>
                    {out ? t("list.outOfStock") : t("list.stock", { count: available })}
                  </Text>
                </View>

                {/* Actions */}
                <View style={{ alignItems: "flex-end", gap: 8, marginLeft: 8 }}>
                  <View style={{ alignItems: "center" }}>
                    <Text style={{ fontSize: 12, color: ui.secondary, marginBottom: 4 }}>
                      {item.isActive ? t("list.active") : t("list.inactive")}
                    </Text>
                    <Switch
                      value={!!item.isActive}
                      onValueChange={(v) => toggleActive(item as Row, v)}
                      disabled={busyId === item.ID}
                      ios_backgroundColor="#D1D1D6"
                      trackColor={{ true: ui.tint, false: "#D1D1D6" }}
                    />
                  </View>

                  <TouchableOpacity
                    onPress={() => openEdit(item)}
                    style={{
                      height: 32,
                      paddingHorizontal: 10,
                      backgroundColor: "#F2F2F7",
                      borderRadius: 8,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 1,
                      borderColor: ui.outline,
                      flexDirection: "row",
                      gap: 4,
                    }}
                  >
                    <Text style={{ color: ui.label, fontWeight: "700" }}>{t("actions.edit")}</Text>
                    <Ionicons name="chevron-forward" size={16} color={ui.tertiary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          !loading ? (
            <View
              style={{
                marginTop: 40,
                alignItems: "center",
                padding: 16,
                backgroundColor: ui.card,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: ui.outline,
              }}
            >
              <Ionicons name="cube-outline" size={28} color={ui.tertiary} />
              <Text style={{ marginTop: 8, color: ui.secondary }}>{t("empty.none")}</Text>
            </View>
          ) : null
        }
      />

      {/* Sheet d’édition */}
      <Modal
        visible={open}
        onRequestClose={() => setOpen(false)}
        animationType="slide"
        presentationStyle="fullScreen"
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            {/* Header sheet */}
            <View
              style={{
                paddingHorizontal: 16,
                paddingBottom: 6,
                paddingTop: 16,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <TouchableOpacity
                onPress={() => {
                  setOpen(false);
                  setCur(null);
                  originalRef.current = null;
                }}
              >
                <Text style={{ color: ui.tint, fontSize: 17, fontWeight: "700" }}>{t("actions.close")}</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 17, fontWeight: "800", color: ui.label }}>{t("edit.title")}</Text>
              <TouchableOpacity onPress={save} disabled={saving || !cur}>
                <Text style={{ color: saving || !cur ? "#9EB7FF" : ui.tint, fontSize: 17, fontWeight: "800" }}>
                  {t("actions.save")}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Form group */}
            <View style={{ padding: 16, gap: 16 }}>
              {/* Image */}
              <View
                style={{
                  backgroundColor: ui.card,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: ui.outline,
                  padding: 12,
                }}
              >
                <Text style={{ color: ui.secondary, marginBottom: 8 }}>{t("image.title")}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {cur?.imageDataNew ? (
                    <ExpoImage
                      source={{ uri: cur.imageDataNew }}
                      style={{ width: 70, height: 70, borderRadius: 10, borderWidth: 1, borderColor: ui.outline }}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <SmartImage
                      logLabel={`edit:${cur?.ID}`}
                      url={cur?.imageUrl}
                      dataUri={undefined}
                      height={70}
                      backend={backendKind === "fm" ? "fm" : "4d"}
                      bustKey={String(cur?.__STAMP ?? 0)} // 4D seulement
                      style={{ width: 70, borderRadius: 10, borderWidth: 1, borderColor: ui.outline, backgroundColor: "#EFEFF0" }}
                    />
                  )}

                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => setChooseOpen(true)}
                      style={{
                        paddingHorizontal: 12,
                        height: 36,
                        backgroundColor: ui.tint,
                        borderRadius: 8,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ color: "white", fontWeight: "800" }}>{t("image.choose")}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setCur((s) => (s ? { ...s, imageDataNew: undefined, removeImage: true } : s))}
                      style={{
                        paddingHorizontal: 12,
                        height: 36,
                        backgroundColor: "#F2F2F7",
                        borderRadius: 8,
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: 1,
                        borderColor: ui.outline,
                      }}
                    >
                      <Text style={{ color: ui.destructive, fontWeight: "800" }}>{t("image.delete")}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {/* Champs */}
              <View style={{ backgroundColor: ui.card, borderRadius: 12, borderWidth: 1, borderColor: ui.outline }}>
                <Field
                  label={t("form.name")}
                  value={cur?.name ?? ""}
                  onChangeText={(v) => setCur((s) => (s ? { ...s, name: v } : s))}
                  placeholder={t("form.namePh")}
                />
                <Separator />
                <Field
                  label={t("form.sku")}
                  value={cur?.sku ?? ""}
                  onChangeText={(v) => setCur((s) => (s ? { ...s, sku: v } : s))}
                  autoCapitalize="characters"
                  placeholder={t("form.skuPh")}
                />
                <Separator />
                <Field
                  label={t("form.price")}
                  value={
                    cur?.price != null ? (typeof cur.price === "number" ? cur.price.toString() : String(cur.price)) : ""
                  }
                  onChangeText={(v) => setCur((s) => (s ? { ...s, price: v } : s))}
                  keyboardType="decimal-pad"
                  placeholder={t("form.pricePh")}
                />
              </View>

              {/* Toggle actif */}
              <View
                style={{
                  backgroundColor: ui.card,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: ui.outline,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: 17, color: ui.label }}>{t("form.active")}</Text>
                <Switch
                  value={!!cur?.isActive}
                  onValueChange={(v) => setCur((s) => (s ? { ...s, isActive: v } : s))}
                  ios_backgroundColor="#D1D1D6"
                  trackColor={{ true: ui.tint, false: "#D1D1D6" }}
                />
              </View>

              {/* ---- Bloc Stock ---- */}
              <View
                style={{
                  backgroundColor: ui.card,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: ui.outline,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  gap: 10,
                }}
              >
                <Text style={{ fontSize: 13, color: ui.secondary, marginBottom: 2 }}>Stock</Text>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {/* - */}
                  <Pressable
                    onPress={() => setStockEdit(s => Math.max(0, Math.round(Number(s || 0)) - 1))}
                    hitSlop={8}
                    style={{
                      height: 36, width: 36, borderRadius: 8, alignItems: "center", justifyContent: "center",
                      backgroundColor: "#F2F2F7", borderWidth: 1, borderColor: ui.outline,
                    }}
                  >
                    <Ionicons name="remove" size={18} color={ui.label} />
                  </Pressable>

                  {/* Input */}
                  <View
                    style={{
                      flex: 1,
                      height: 44,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: ui.outline,
                      backgroundColor: ui.card,
                      paddingHorizontal: 10,
                      justifyContent: "center",
                    }}
                  >
                    <TextInput
                      value={String(Math.round(Number(stockEdit ?? 0)))}
                      onChangeText={(v) => {
                        const n = Number(v.replace(/[^\d-]/g, ""));
                        setStockEdit(Number.isFinite(n) ? n : 0);
                      }}
                      placeholder="0"
                      placeholderTextColor="#8E8E93"
                      style={{ color: ui.label, fontSize: 17, paddingVertical: Platform.OS === "ios" ? 6 : 0 }}
                      keyboardType="number-pad"
                      returnKeyType="done"
                    />
                  </View>

                  {/* + */}
                  <Pressable
                    onPress={() => setStockEdit(s => Math.round(Number(s || 0)) + 1)}
                    hitSlop={8}
                    style={{
                      height: 36, width: 36, borderRadius: 8, alignItems: "center", justifyContent: "center",
                      backgroundColor: "#F2F2F7", borderWidth: 1, borderColor: ui.outline,
                    }}
                  >
                    <Ionicons name="add" size={18} color={ui.label} />
                  </Pressable>
                </View>

                {/* Delta + appliquer */}
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  {(() => {
                    const current = Number(originalRef.current?.available ?? 0);
                    const target = Math.round(Number(stockEdit ?? current));
                    const delta = target - current;
                    const txt = delta === 0 ? "Aucun changement" : (delta > 0 ? `Δ +${delta}` : `Δ ${delta}`);
                    const color = delta === 0 ? ui.secondary : (delta > 0 ? "#34C759" : "#FF3B30");
                    return <Text style={{ color, fontWeight: "700" }}>{txt}</Text>;
                  })()}

                  <TouchableOpacity
                    onPress={applyStockChange}
                    disabled={stockBusy}
                    style={{
                      paddingHorizontal: 12,
                      height: 36,
                      backgroundColor: stockBusy ? "#D1D1D6" : ui.tint,
                      borderRadius: 8,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: "white", fontWeight: "800" }}>
                      {stockBusy ? "..." : "Appliquer"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {saving ? (
                <View style={{ alignItems: "center", marginTop: 4 }}>
                  <ActivityIndicator />
                </View>
              ) : null}
            </View>
          </KeyboardAvoidingView>

          {/* Bottom sheet : source image */}
          <Modal
            visible={chooseOpen}
            onRequestClose={() => setChooseOpen(false)}
            transparent
            animationType="fade"
            statusBarTranslucent
            presentationStyle="overFullScreen"
            onDismiss={() => {
              if (Platform.OS === "ios" && pendingPickRef.current) {
                const fn = pendingPickRef.current;
                pendingPickRef.current = null;
                InteractionManager.runAfterInteractions(() => {
                  Promise.resolve(fn());
                });
              }
            }}
          >
            {/* Backdrop */}
            <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.25)" }} onPress={() => setChooseOpen(false)} />

            {/* Sheet */}
            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 12 }}>
              {/* Bloc options */}
              <View
                style={{
                  backgroundColor: "#FFFFFF",
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: ui.outline,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => {
                    if (Platform.OS === "ios") {
                      pendingPickRef.current = takePhoto;
                      setChooseOpen(false);
                    } else {
                      closeSheetThen(takePhoto);
                    }
                  }}
                  style={{ height: 54, alignItems: "center", justifyContent: "center" }}
                  android_ripple={{ color: "#eee" }}
                >
                  <Text style={{ fontSize: 17, fontWeight: "700", color: ui.label }}>{t("image.takePhoto")}</Text>
                </Pressable>

                <View style={{ height: 1, backgroundColor: ui.outline }} />

                <Pressable
                  onPress={() => {
                    if (Platform.OS === "ios") {
                      pendingPickRef.current = pickFromLibrary;
                      setChooseOpen(false);
                    } else {
                      closeSheetThen(pickFromLibrary);
                    }
                  }}
                  style={{ height: 54, alignItems: "center", justifyContent: "center" }}
                  android_ripple={{ color: "#eee" }}
                >
                  <Text style={{ fontSize: 17, fontWeight: "700", color: ui.label }}>
                    {t("image.pick")}
                  </Text>
                </Pressable>
              </View>

              {/* Bouton Annuler */}
              <View style={{ height: 8 }} />
              <Pressable
                onPress={() => setChooseOpen(false)}
                style={{
                  height: 54,
                  borderRadius: 14,
                  backgroundColor: "#FFFFFF",
                  borderWidth: 1,
                  borderColor: ui.outline,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                android_ripple={{ color: "#eee" }}
              >
                <Text style={{ fontSize: 17, fontWeight: "800", color: ui.tint }}>{t("common.cancel")}</Text>
              </Pressable>
            </View>
          </Modal>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

/* ======================= UI Helpers ======================= */
function Separator() {
  return <View style={{ height: 1, backgroundColor: Colors.light.border }} />;
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "decimal-pad";
  autoCapitalize?: "none" | "words" | "sentences" | "characters";
}) {
  return (
    <View style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
      <Text style={{ fontSize: 13, color: Colors.light.lowText, marginBottom: 4 }}>{label}</Text>
      <View
        style={{
          height: 44,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: Colors.light.border,
          backgroundColor: Colors.light.card,
          paddingHorizontal: 10,
          justifyContent: "center",
        }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#8E8E93"
          style={{ color: Colors.light.text, fontSize: 17, paddingVertical: Platform.OS === "ios" ? 6 : 0 }}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          returnKeyType="done"
        />
      </View>
    </View>
  );
}
