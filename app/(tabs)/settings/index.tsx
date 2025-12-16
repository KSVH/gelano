// app/(tabs)/settings/index.tsx
import { Ionicons } from "@expo/vector-icons"; // 👈 pour l’icône
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Animated,
  Easing,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import i18n from "../../../188n/index"; // 👈 chemin ajusté
import { BASE } from "../../../api/api"; // 👈 chemin ajusté
import {
  setBackend,
  type BackendKind,
  type FMConfig,
  type FourDConfig,
} from "../../../api/login"; // 👈 chemin ajusté
import { Colors } from "../../../constants/Colors"; // 👈 chemin ajusté

/** >>> Cache mémoire pour éviter le flash au remount (lang switch) */
let __LAST_BACKEND: BackendKind | null = null;

// ——— util: lire les extras (comme dans login)
function getExtra<T = any>(key: string, fallback?: T): T | undefined {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, any>;
  return (extra[key] ?? (process.env as any)?.[key] ?? fallback) as T | undefined;
}

// petit util couleur avec opacité
function withA(hex: string, a = 0.5) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
function opac(hex: string, a = 0.16) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export default function SettingsScreen() {
  const { t } = useTranslation("settings");

  const [backend, setBackendChoice] = useState<BackendKind>(__LAST_BACKEND ?? "4d");
  const [hydrated, setHydrated] = useState(false);
  const [segW, setSegW] = useState(0);
  const slide = useRef(new Animated.Value(backend === "fm" ? 1 : 0)).current;

  const [langSegW, setLangSegW] = useState(0);
  const langSlide = useRef(new Animated.Value((i18n.language as any) === "en" ? 1 : 0)).current;
  const [lang, setLang] = useState<"fr" | "en">((i18n.language as any) === "en" ? "en" : "fr");

  const fourdCfg: FourDConfig = useMemo(() => ({ kind: "4d", baseUrl: BASE }), []);
  const fmCfg: FMConfig = useMemo(
    () => ({
      kind: "fm",
      host: getExtra<string>("EXPO_PUBLIC_FM_HOST", "")!,
      db: getExtra<string>("EXPO_PUBLIC_FM_DB", "Gestion")!,
      layoutUsers: getExtra<string>("EXPO_PUBLIC_FM_LAYOUT_USERS", "WebUsers")!,
      apiUser: getExtra<string>("FM_API_USER", "")!,
      apiPass: getExtra<string>("FM_API_PASS", "")!,
    }),
    []
  );

  const effectiveBackend = hydrated ? backend : (__LAST_BACKEND ?? backend);
  const theme = effectiveBackend === "fm" ? Colors.filemaker : Colors.FourD;

  useEffect(() => {
    (async () => {
      const savedBackend = (await SecureStore.getItemAsync("backend")) as BackendKind | null;
      const kind = savedBackend === "fm" ? "fm" : "4d";
      __LAST_BACKEND = kind;
      setBackendChoice(kind);
      slide.setValue(kind === "fm" ? 1 : 0);

      const savedLang = (await SecureStore.getItemAsync("lang")) as "fr" | "en" | null;
      const nextLang = savedLang === "en" ? "en" : "fr";
      setLang(nextLang);
      langSlide.setValue(nextLang === "en" ? 1 : 0);
      if (i18n.language !== nextLang) await i18n.changeLanguage(nextLang);

      setHydrated(true);
    })();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    Animated.timing(slide, {
      toValue: backend === "fm" ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [backend, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    Animated.timing(langSlide, {
      toValue: lang === "en" ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [lang, hydrated]);

  const innerW = Math.max(segW - 8, 0);
  const half = innerW / 2;
  const knobTx = slide.interpolate({ inputRange: [0, 1], outputRange: [0, half] });

  const innerLangW = Math.max(langSegW - 8, 0);
  const halfLang = innerLangW / 2;
  const knobLangTx = langSlide.interpolate({ inputRange: [0, 1], outputRange: [0, halfLang] });

  async function closeCurrentSession() {
    try {
      const cur = (await SecureStore.getItemAsync("backend")) as BackendKind | null;
      const token = await SecureStore.getItemAsync("token");
      if (cur === "fm" && token && fmCfg.host && fmCfg.db) {
        const url = `${fmCfg.host}/fmi/data/vLatest/databases/${encodeURIComponent(
          fmCfg.db
        )}/sessions/${token}`;
        await fetch(url, { method: "DELETE" }).catch(() => { });
      }
    } finally {
      await SecureStore.deleteItemAsync("token");
      await SecureStore.deleteItemAsync("userId");
      await SecureStore.deleteItemAsync("isAdmin");
    }
  }

  async function switchBackend(next: BackendKind) {
    if (next === backend) return;
    try {
      await closeCurrentSession();
      await SecureStore.setItemAsync("backend", next);
      __LAST_BACKEND = next;
      setBackend(next === "fm" ? fmCfg : fourdCfg);
      setBackendChoice(next);
      router.replace("/login");
    } catch (e: any) {
      Alert.alert("Erreur", String(e?.message ?? e));
    }
  }

  async function switchLanguage(next: "fr" | "en") {
    if (next === lang) return;
    setLang(next);
    await SecureStore.setItemAsync("lang", next);
    await i18n.changeLanguage(next);
  }

  return (
    <View style={s.bg}>
      {hydrated && <TopRightAura tint={theme.tint} />}
      <View style={s.overlay} />

      <SafeAreaView style={s.safe}>
        <View style={s.container}>
          {/* Titre + engrenage qui pousse la page "user" */}
          <View style={s.headerRow}>
            <Text style={[s.title, { color: theme.title ?? theme.tint }]}>
              {t("title")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ouvrir le profil WebUsers"
              hitSlop={8}
              onPress={() => router.push("/settings/user")} // 👈 reste dans le Stack de l’onglet
              style={s.gearBtn}
            >
              <Ionicons name="settings-outline" size={22} color={theme.title ?? theme.tint} />
            </Pressable>
          </View>

          {/* LANG */}
          <Text style={s.subtitle}>{t("language.label")}</Text>
          <View
            onLayout={(e) => setLangSegW(e.nativeEvent.layout.width)}
            style={[
              s.segPill,
              { borderColor: opac(theme.tint, 0.35), backgroundColor: opac(theme.tint, 0.16) },
            ]}
          >
            <Animated.View
              style={[s.segKnob, { width: halfLang || 0, transform: [{ translateX: knobLangTx }] }]}
            />
            <Pressable style={s.segItem} onPress={() => switchLanguage("fr")}>
              <Text style={[s.segText, { color: lang === "fr" ? "#111" : "#6E6E73" }]}>
                {t("language.fr")}
              </Text>
            </Pressable>
            <Pressable style={s.segItem} onPress={() => switchLanguage("en")}>
              <Text style={[s.segText, { color: lang === "en" ? "#111" : "#6E6E73" }]}>
                {t("language.en")}
              </Text>
            </Pressable>
          </View>

          {/* BACKEND */}
          <Text style={[s.subtitle, { marginTop: 16 }]}>{t("backendChoice")}</Text>
          <View
            onLayout={(e) => setSegW(e.nativeEvent.layout.width)}
            style={[
              s.segPill,
              { borderColor: opac(theme.tint, 0.35), backgroundColor: opac(theme.tint, 0.16) },
            ]}
          >
            <Animated.View
              style={[s.segKnob, { width: half || 0, transform: [{ translateX: knobTx }] }]}
            />
            <Pressable style={s.segItem} onPress={() => switchBackend("4d")}>
              <Text style={[s.segText, { color: backend === "4d" ? "#111" : "#6E6E73" }]}>
                {t("backend.fourd")}
              </Text>
            </Pressable>
            <Pressable style={s.segItem} onPress={() => switchBackend("fm")}>
              <Text style={[s.segText, { color: backend === "fm" ? "#111" : "#6E6E73" }]}>
                {t("backend.fm")}
              </Text>
            </Pressable>
          </View>

          <View
            style={[
              s.noteBox,
              { backgroundColor: opac(theme.tint, 0.12), borderColor: opac(theme.tint, 0.35) },
            ]}
          >
            <Text style={s.note}>{t("backendNote")}</Text>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function TopRightAura({ tint }: { tint: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[withA(tint, 0.10), "transparent"]}
        start={{ x: 0.2, y: 0.0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: "absolute",
          top: -140,
          right: -160,
          width: 520,
          height: 520,
          borderRadius: 520,
          transform: [{ rotate: "-18deg" }],
        }}
      />
      <LinearGradient
        colors={[withA(tint, 0.06), "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: "absolute",
          top: -170,
          right: -200,
          width: 680,
          height: 680,
          borderRadius: 680,
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: "#F2F2F7" },
  safe: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFillObject },

  container: { flex: 1, padding: 24, paddingTop: 0 },

  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  gearBtn: { padding: 8, borderRadius: 999 },

  title: { fontSize: 32, fontWeight: "800" },
  subtitle: { color: "#6E6E73", marginBottom: 8, marginTop: 6 },

  segPill: {
    position: "relative",
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    borderWidth: 0.6,
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: "#F2F2F7",
  },
  segItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  segText: { fontSize: 16, fontWeight: "700" },
  segKnob: {
    position: "absolute",
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 10,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
    zIndex: 0,
  },

  noteBox: {
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
  },
  note: { color: "#333", fontSize: 13, lineHeight: 18 },
});
