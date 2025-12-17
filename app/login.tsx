// app/login.tsx
import IOSButton26 from "@/components/ui/ios26button";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Animated,
  Easing,
  Image,
  Keyboard,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View
} from "react-native";
import i18n from "../188n"; // même instance que l'app
import { BASE } from "../api/api";
import {
  setBackend,
  login as unifiedLogin,
  type BackendKind,
  type FMConfig,
  type FourDConfig,
} from "../api/login";
import { Colors } from "../constants/Colors";

// ---------- Input STABLE (hors composant) ----------
const ThemedInput = forwardRef<TextInput, TextInputProps>((props, ref) => (
  <TextInput
    ref={ref}
    placeholderTextColor="#8E8E93"
    clearButtonMode="while-editing"
    returnKeyType={props.returnKeyType ?? "done"}
    autoCapitalize={props.autoCapitalize ?? "none"}
    autoCorrect={props.autoCorrect ?? false}
    keyboardAppearance="light"
    selectionColor={props.selectionColor ?? "#007AFF"}
    underlineColorAndroid="transparent"
    {...props}
  />
));
ThemedInput.displayName = "ThemedInput";

const opac = (hex: string, a = 0.12) => {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};

export default function Login() {
  const { t } = useTranslation("login");

  const [backend, setBackendChoice] = useState<BackendKind>("4d");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");

  // --- Segmented (backend) ---
  const [segW, setSegW] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;

  // --- Langue (FR/EN) via badge ---
  const [lang, setLang] = useState<"fr" | "en">(i18n.language === "en" ? "en" : "fr");

  const userRef = useRef<TextInput>(null);
  const passRef = useRef<TextInput>(null);
  const accessoryId = "done-bar";

  useEffect(() => {
    Animated.timing(slide, {
      toValue: backend === "fm" ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [backend, slide]);

  // helper couleur alpha
  const withA = (hex: string, a = 0.5) => {
    const h = hex.replace("#", "");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  };

  // ---- Backends ----
  const fourdCfg = useMemo<FourDConfig>(() => ({ kind: "4d", baseUrl: BASE }), []);
  function getExtra<T = any>(key: string, fallback?: T): T | undefined {
    const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, any>;
    return (extra[key] ?? (process.env as any)?.[key] ?? fallback) as T | undefined;
  }

  const fmCfg: FMConfig = {
    kind: "fm",
    host: process.env.EXPO_PUBLIC_FM_HOST ?? "",
    db: process.env.EXPO_PUBLIC_FM_DB ?? "Gestion",
    layoutUsers: process.env.EXPO_PUBLIC_FM_LAYOUT_USERS ?? "WebUsers",
    apiUser: process.env.FM_API_USER ?? "",
    apiPass: process.env.FM_API_PASS ?? "",
  };

  // init backend + langue persistées
  useEffect(() => {
    (async () => {
      const savedBackend = await SecureStore.getItemAsync("backend");
      const kind = savedBackend === "fm" ? "fm" : "4d";
      setBackendChoice(kind);
      setBackend(kind === "fm" ? fmCfg : fourdCfg);

      const savedLang = (await SecureStore.getItemAsync("lang")) as "fr" | "en" | null;
      const nextLang = savedLang === "en" ? "en" : "fr";
      if (nextLang !== lang) setLang(nextLang);
      if (i18n.language !== nextLang) await i18n.changeLanguage(nextLang);
    })();
  }, [fourdCfg]); // eslint-disable-line react-hooks/exhaustive-deps

  const theme = useMemo(
    () => (backend === "fm" ? Colors.filemaker : Colors.FourD),
    [backend]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        input: {
          height: 42,
          paddingHorizontal: 16,
          borderRadius: 14,
          borderWidth: 0.6,
          borderColor: opac(theme.text ?? "#000", 0.1),
          backgroundColor: "rgba(255,255,255,0.94)",
          fontSize: 16,
          color: theme.text ?? "#000",
          ...Platform.select({
            ios: {
              shadowColor: "#000",
              shadowOpacity: 0.08,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 6 },
            },
            android: { elevation: 0 },
          }),
        },
        segPill: {
          position: "relative",
          flexDirection: "row",
          padding: 4,
          borderRadius: 14,
          borderWidth: 0.6,
          overflow: "hidden",
        },
        segItem: {
          flex: 1,
          paddingVertical: 8,
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1,
        },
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
        card: {
          borderRadius: 22,
          padding: 24,
          backgroundColor: "rgba(255,255,255,0.80)",
          borderWidth: 0.6,
          borderColor: opac(theme.tint, 0.18),
          ...Platform.select({
            ios: {
              shadowColor: "#000",
              shadowOpacity: 0.12,
              shadowRadius: 18,
              shadowOffset: { width: 0, height: 10 },
            },
            android: { elevation: 2 },
          }),
        },
        pillText: { fontSize: 15, fontWeight: "700" },
        label: { fontSize: 16, fontWeight: "600", color: theme.title ?? theme.tint },
        bigTitle: { fontSize: 44, fontWeight: "700", color: "white", textAlign: "right" },
        brand: { fontSize: 18, fontWeight: "700", color: theme.title ?? theme.tint, textAlign: "right" },
        link: { color: theme.tint, fontWeight: "600" },

        // Badge langue
        langBadge: {
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: opac(theme.tint, 0.16),
          borderWidth: 0.6,
          borderColor: opac(theme.tint, 0.35),
        },
        langText: { fontWeight: "800", color: theme.title ?? theme.tint, letterSpacing: 0.5 },

        accessBar: {
          backgroundColor: "rgba(255,255,255,0.96)",
          borderTopWidth: 0.5,
          borderColor: opac(theme.text ?? "#111", 0.15),
          padding: 8,
          alignItems: "flex-end",
        },
        accessBtn: {
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 8,
          backgroundColor: theme.tint,
        },
        accessTxt: { color: "#fff", fontWeight: "700" },
      }),
    [theme]
  );

  // interpolations segmented backend
  const innerW = Math.max(segW - 8, 0);
  const half = innerW / 2;
  const knobTranslateX = slide.interpolate({ inputRange: [0, 1], outputRange: [0, half] });

  const onSubmit = async () => {
    try {
      const r = await unifiedLogin(userId, password);
      if (r.ok) {
        Keyboard.dismiss();
        router.replace("/(tabs)/employees");
      } else {
        Alert.alert(t("alerts.errorTitle"), r.message ?? t("errors.invalidCredentials"));
      }
    } catch (e) {
      Alert.alert(t("alerts.networkTitle"), String(e));
    }
  };

  async function pingFM() {
    try {
      if (!fmCfg.host) {
        Alert.alert("Ping FM", t("errors.fmHostMissing"));
        Alert.alert("FM_HOST =", fmCfg.host);
        Alert.alert("FM_HOST process =", process.env.EXPO_PUBLIC_FM_HOST);
        return;
      }
      const url = `${fmCfg.host}/fmi/data/vLatest/productInfo`;
      const r = await fetch(url);
      const txt = await r.text();
      Alert.alert("Ping FM", `status=${r.status}\n${txt.slice(0, 200)}`);
    } catch (e: any) {
      Alert.alert("Ping FM", String(e?.message ?? e));
    }
  }

  function selectBackend(next: BackendKind) {
    setBackendChoice(next);
    setBackend(next === "fm" ? fmCfg : fourdCfg);
    SecureStore.setItemAsync("backend", next).catch(() => { });
  }

  async function switchLanguage(next: "fr" | "en") {
    if (next === lang) return;
    setLang(next);
    await SecureStore.setItemAsync("lang", next);
    await i18n.changeLanguage(next);
  }

  const toggleLanguage = () => switchLanguage(lang === "fr" ? "en" : "fr");

  const brandText = backend === "fm" ? t("brand.fm") : t("brand.4d");

  function TopRightAura({ tint, title }: { tint: string; title: string }) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <LinearGradient
          colors={[withA(title, 0.55), withA(tint, 0.4), "transparent"]}
          start={{ x: 0.2, y: 0.1 }}
          end={{ x: 1, y: 1 }}
          style={{
            position: "absolute",
            top: -130,
            right: -140,
            width: 420,
            height: 420,
            borderRadius: 420,
            transform: [{ rotate: "-18deg" }],
            opacity: 0.95,
          }}
        />
        <LinearGradient
          colors={[withA(tint, 0.22), "transparent"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            position: "absolute",
            top: -170,
            right: -180,
            width: 560,
            height: 560,
            borderRadius: 560,
            opacity: 0.8,
          }}
        />
        <LinearGradient
          colors={["rgba(255,255,255,0.45)", "rgba(255,255,255,0)"]}
          start={{ x: 0.1, y: 0.0 }}
          end={{ x: 0.8, y: 0.7 }}
          style={{
            position: "absolute",
            top: -30,
            right: 40,
            width: 180,
            height: 180,
            borderRadius: 180,
            opacity: 0.6,
          }}
        />
      </View>
    );
  }

  return (
    <View style={s.bg}>
      <TopRightAura tint={theme.tint} title={theme.title ?? theme.tint} />
      <View style={s.overlay} />

      <SafeAreaView style={s.safe}>
        {/* ── Badge langue + Welcome sur la même ligne ── */}
        <View style={s.topRow}>
          <Pressable
            onPress={toggleLanguage}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Toggle language"
            style={styles.langBadge}
          >
            <Text style={styles.langText}>{lang.toUpperCase()}</Text>
          </Pressable>

          <Text style={[styles.bigTitle, s.topTitle]} numberOfLines={1}>
            {t("welcome")}
          </Text>
        </View>

        {/* Logo + nom + sous-marque */}
        <View>
          <View style={s.brandRow}>
            <Image
              source={require("../assets/images/9047.png")}
              style={s.brandLogo}
              resizeMode="contain"
            />
            <Text style={styles.bigTitle}>Gelano</Text>
          </View>
          <View style={s.brandRow}>
            <Text style={styles.brand}>{brandText}</Text>
          </View>

        </View>

        {/* Carte de connexion */}
        <View style={{ paddingHorizontal: 24, marginTop: 10 }}>
          <View style={[styles.card, { gap: 18 }]}>
            {/* ---- Switch 4D / FileMaker ---- */}
            <View
              onLayout={(e) => setSegW(e.nativeEvent.layout.width)}
              style={[
                styles.segPill,
                { borderColor: opac(theme.tint, 0.35), backgroundColor: opac(theme.tint, 0.16) },
              ]}
            >
              <Animated.View
                style={[styles.segKnob, { width: Math.max(segW - 8, 0) / 2 || 0, transform: [{ translateX: knobTranslateX }] }]}
              />
              <Pressable onPress={() => selectBackend("4d")} style={styles.segItem}>
                <Text style={[styles.pillText, { color: backend === "4d" ? "#111" : opac(theme.text ?? "#111", 0.6) }]}>
                  {t("backend.4d")}
                </Text>
              </Pressable>
              <Pressable onPress={() => selectBackend("fm")} style={styles.segItem}>
                <Text style={[styles.pillText, { color: backend === "fm" ? "#111" : opac(theme.text ?? "#111", 0.6) }]}>
                  {t("backend.fm")}
                </Text>
              </Pressable>
            </View>

            {/* Identifiant */}
            <View style={{ gap: 10 }}>
              <Text style={styles.label}>{t("userId.label")}</Text>
              <ThemedInput
                ref={userRef}
                value={userId}
                onChangeText={setUserId}
                placeholder={t("userId.placeholder")}
                style={styles.input}
                selectionColor={theme.tint}
                returnKeyType="next"
                onSubmitEditing={() => passRef.current?.focus()}
                inputAccessoryViewID={Platform.OS === "ios" ? accessoryId : undefined}
              />
            </View>

            {/* Mot de passe */}
            <View style={{ gap: 10 }}>
              <Text style={styles.label}>{t("password.label")}</Text>
              <ThemedInput
                ref={passRef}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder={t("password.placeholder")}
                style={styles.input}
                selectionColor={theme.tint}
                returnKeyType="go"
                blurOnSubmit={true}
                enablesReturnKeyAutomatically
                onSubmitEditing={() => {
                  Keyboard.dismiss();
                  onSubmit();
                }}
                inputAccessoryViewID={Platform.OS === "ios" ? accessoryId : undefined}
              />
            </View>

            <View style={{ alignItems: "center", marginTop: 8, justifyContent: "center" }}>
              <IOSButton26
                title={t("actions.signIn")}
                onPress={onSubmit}
                {...(backend === "fm" ? { filemaker: true } : {})}
              />
            </View>

            <Pressable onPress={pingFM} style={{ alignSelf: "center" }}>
              <Text style={styles.link}>{t("actions.testConnection")}</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: "#FFFFFF" },
  safe: { flex: 1, justifyContent: "flex-start" },
  overlay: { ...StyleSheet.absoluteFillObject },

  topRow: {
    paddingHorizontal: 24,
    paddingTop: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  topTitle: {
    flex: 1,
    textAlign: "right",
    flexShrink: 1,
  },

  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 0,
    paddingHorizontal: 26,
  },
  brandLogo: { width: 70, height: 70 },
});
