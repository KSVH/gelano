// app/admin-stockmoves.tsx
import { listFmStockMovesPaged, resolveFmProductLabels } from "@/api/fm";
import { whoami } from "@/api/login";
import { Colors } from "@/constants/Colors";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  SafeAreaView,
  StatusBar,
  Text,
  View,
} from "react-native";

// Type d'une ligne (dérivé de l'API paginée)
type StockMoveRow = Awaited<ReturnType<typeof listFmStockMovesPaged>>[number];

const PAGE_SIZE = 100;
type BackendKind = "fm" | "4d";

export default function AdminStockMovesScreen() {
  const { t } = useTranslation("stock");

  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState<null | boolean>(null);

  const [items, setItems] = useState<StockMoveRow[]>([]);
  const [labels, setLabels] = useState<Map<string, { name: string; sku?: string }>>(new Map());

  const [page, setPage] = useState(0);
  const [initialLoading, setInitialLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const loadedIdsRef = useRef<Set<number>>(new Set()); // évite les doublons

  // Thème selon backend (FM vs 4D) + couleurs globales
  const [backendKind, setBackendKind] = useState<BackendKind>("fm");
  useEffect(() => {
    SecureStore.getItemAsync("backend").then((v) => {
      setBackendKind(v === "4d" ? "4d" : "fm");
    });
  }, []);

  const theme = backendKind === "fm" ? Colors.filemaker : Colors.FourD;
  const ui = useMemo(
    () => ({
      tint: theme.tint,
      icon: theme.icon ?? Colors.light.icon,
      title: theme.title ?? Colors.light.title,
      bg: theme.background || "#F2F2F7",
      card: Colors.light.card,
      label: theme.text || "#1C1C1E",
      secondary: theme.lowText || "#6E6E73",
      outline: Colors.light.border,
    }),
    [theme]
  );

  /* ---------- Auth ---------- */
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          setChecking(true);
          const me = await whoami();
          if (!alive) return;
          if (!me?.connected) return Alert.alert("Session expirée");
          setAllowed(!!me.isAdmin);
        } catch (e: any) {
          console.log("auth error:", e);
          Alert.alert("Erreur", String(e?.message ?? e));
        } finally {
          if (alive) setChecking(false);
        }
      })();
      return () => { alive = false; };
    }, [])
  );

  /* ---------- Chargement page 0 ---------- */
  const loadFirstPage = useCallback(async () => {
    try {
      setInitialLoading(true);
      setPage(0);
      setHasMore(true);
      loadedIdsRef.current.clear();

      // ✅ offset 0-based (0..99)
      const rows = await listFmStockMovesPaged({ limit: PAGE_SIZE, offset: 0 });
      rows.forEach((r) => loadedIdsRef.current.add(r.id));
      setItems(rows);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (e: any) {
      Alert.alert("Erreur", String(e?.message ?? e));
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => { loadFirstPage(); }, [loadFirstPage]);

  /* ---------- Voir plus (page suivante) ---------- */
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore) return;
    try {
      setLoadingMore(true);
      const nextPage = page + 1;

      // ✅ offsets 0-based (100..199, 200..299, etc.)
      const nextOffset = nextPage * PAGE_SIZE;

      const rows = await listFmStockMovesPaged({
        limit: PAGE_SIZE,
        offset: nextOffset,
      });

      // merge sans doublons
      const merged: StockMoveRow[] = [];
      for (const r of rows) {
        if (!loadedIdsRef.current.has(r.id)) {
          loadedIdsRef.current.add(r.id);
          merged.push(r);
        }
      }
      setItems((prev) => [...prev, ...merged]);
      setPage(nextPage);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (e: any) {
      Alert.alert("Erreur", String(e?.message ?? e));
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, page]);

  /* ---------- Résolution libellés produit ---------- */
  useEffect(() => {
    (async () => {
      if (!items.length) return;
      const keys = Array.from(new Set(items.map((i) => i.productRaw).filter(Boolean)));
      try {
        const map = await resolveFmProductLabels(keys);
        setLabels(map);
      } catch (e) {
        console.log("resolve labels error:", e);
      }
    })();
  }, [items]);

  const getLabel = useCallback(
    (key: string) => {
      const v = labels.get(key);
      return v ? `${v.name}${v.sku ? ` (${v.sku})` : ""}` : key;
    },
    [labels]
  );

  /* ---------- UI ---------- */
  if (checking) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: ui.bg }}>
        <ActivityIndicator />
      </View>
    );
  }
  if (allowed === false) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: ui.bg }}>
        <Text style={{ color: ui.secondary }}>Accès réservé aux administrateurs</Text>
      </View>
    );
  }

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/admin"); // fallback si on arrive direct
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
      <StatusBar barStyle="dark-content" />

      {/* Header : bouton retour + titre (Colors.*.title) */}
      <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable
            onPress={goBack}
            hitSlop={12}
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
            <Ionicons name="chevron-back" size={18} color={ui.icon} />
          </Pressable>

          <Text
            style={{ fontSize: 34, fontWeight: "800", color: ui.title, flexShrink: 1 }}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {t("header.title")}
          </Text>
        </View>

        <Text style={{ color: ui.secondary, marginTop: 2 }}>
          {t("header.subtitle", { backend: backendKind === "fm" ? "FileMaker" : "4D" })}
        </Text>
      </View>

      {/* Toolbar : compteur + refresh (icône/texte en icon, mot 'mouvements' en tint) */}
      <View style={{ paddingHorizontal: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: ui.tint }}>
          {items.length} <Text style={{ color: ui.tint }}>{t("toolbar.movements")}</Text>
        </Text>

        <Pressable onPress={loadFirstPage} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Ionicons name="refresh" size={18} color={ui.icon} />
          <Text style={{ color: ui.icon, fontWeight: "700" }}>{t("toolbar.refresh")}</Text>
        </Pressable>
      </View>

      {/* Liste */}
      {initialLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={ui.tint} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(e) => String(e.id)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          renderItem={({ item }) => <Row item={item} ui={ui} getLabel={getLabel} />}
          ListEmptyComponent={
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
              <Ionicons name="cube-outline" size={28} color={ui.icon} />
              <Text style={{ marginTop: 8, color: ui.secondary }}>{t("list.empty")}</Text>
            </View>
          }
          ListFooterComponent={
            hasMore ? (
              <View style={{ paddingVertical: 16, alignItems: "center" }}>
                {loadingMore ? (
                  <ActivityIndicator color={ui.tint} />
                ) : (
                  <Pressable
                    onPress={loadMore}
                    style={{
                      paddingHorizontal: 16,
                      height: 40,
                      borderRadius: 10,
                      backgroundColor: ui.card,
                      borderWidth: 1,
                      borderColor: ui.outline,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: ui.tint, fontWeight: "800" }}>{t("actions.more")}</Text>
                  </Pressable>
                )}
              </View>
            ) : null
          }
        />
      )}
    </SafeAreaView>
  );
}

/* ---------- Ligne ---------- */
function Row({
  item,
  ui,
  getLabel,
}: {
  item: StockMoveRow;
  ui: any;
  getLabel: (key: string) => string;
}) {
  const label = getLabel(item.productRaw || "");
  const color =
    item.kind === "IN"
      ? "#34C759"
      : item.kind === "OUT"
        ? "#FF3B30"
        : item.kind === "RESERVE"
          ? "#FFD60A"
          : "#8E8E93";

  return (
    <View
      style={{
        backgroundColor: ui.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: ui.outline,
        padding: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: ui.label }} numberOfLines={1}>
          {label}
        </Text>
        <Text style={{ fontSize: 14, color: ui.secondary, marginTop: 2 }}>
          {item.kind} • {item.qty} unités
        </Text>
        {item.createdAt ? (
          <Text style={{ fontSize: 12, color: ui.secondary, marginTop: 2 }}>{item.createdAt}</Text>
        ) : null}
      </View>

      <View
        style={{
          minWidth: 26,
          minHeight: 26,
          borderRadius: 13,
          backgroundColor: color,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 10,
        }}
      >
        <Text style={{ color: "white", fontWeight: "800" }}>{item.kind}</Text>
      </View>
    </View>
  );
}
