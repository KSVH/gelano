import IOSButton26 from "@/components/ui/ios26button";
import IOSIconButton26 from "@/components/ui/ios26iconbutton";
import IOSInput26 from "@/components/ui/ios26input";
import { Colors } from "@/constants/Colors";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { GestureHandlerRootView, Swipeable } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// === APIs 4D existantes
import {
  createEmployee as createEmployee4D,
  deleteEmployee as deleteEmployee4D,
  listEmployees as listEmployees4D,
  updateEmployee as updateEmployee4D,
  type Employee,
} from "../../api/api";

// === APIs FileMaker
import {
  createFmEmployee,
  deleteFmEmployee,
  listFmEmployees,
  updateFmEmployee,
} from "../../api/fm";

// whoami unifié (4D / FM)
import { whoami } from "../../api/login";

const BTN_H = 56;

/* ======================= Helpers dates ======================= */
function toISODate(input?: string | null): string {
  if (!input) return "";
  const s = String(input).trim();

  let m = s.match(/^!!(\d{4})-(\d{2})-(\d{2})!!$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;

  m = s.match(/^(\d{1,2})!(\d{1,2})!(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;

  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;

  return "";
}

function toDisplayDate(iso?: string | null): string {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "—";
  return `${m[3]}/${m[2]}/${m[1]}`;
}
/* ============================================================= */

/* ======================= Helpers UI ======================= */
const opac = (hex: string, a = 0.12) => {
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

const initials = (e: Employee) =>
  `${(e.firstName?.[0] ?? "").toUpperCase()}${(e.lastName?.[0] ?? "").toUpperCase()}` || "•";

const pastel = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360;
  return `hsl(${h} 70% 90%)`;
};

const ageFrom = (iso?: string) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  const today = new Date();
  let age = today.getFullYear() - y;
  const beforeBirthday =
    today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  if (beforeBirthday) age--;
  return age;
};
/* ============================================================= */

type Order = "az" | "za";

export default function EmployeesScreen() {
  const { t } = useTranslation("employees");

  const [checking, setChecking] = useState(true);
  const [items, setItems] = useState<Employee[]>([]);
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState<Partial<Employee>>({});
  const [birthdayText, setBirthdayText] = useState("");
  const [saving, setSaving] = useState(false);
  const [backendKind, setBackendKind] = useState<"4d" | "fm">("4d");

  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("az");
  const [refreshing, setRefreshing] = useState(false);

  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 0);
  const FAB = BTN_H;

  const theme = backendKind === "fm" ? Colors.filemaker : Colors.FourD;
  const TINT = theme.tint ?? "#4f46e5";

  useEffect(() => {
    SecureStore.getItemAsync("backend").then((v) => {
      setBackendKind(v === "fm" ? "fm" : "4d");
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setChecking(true);
      (async () => {
        const me1 = await whoami();
        if (!alive) return;
        if (me1?.connected) {
          setChecking(false);
          return;
        }
        await new Promise((r) => setTimeout(r, 350));
        const me2 = await whoami();
        if (!alive) return;
        if (me2?.connected) setChecking(false);
        else router.replace("/login");
      })();
      return () => {
        alive = false;
      };
    }, [])
  );

  const load = useCallback(async () => {
    if (checking) return;
    try {
      const data = backendKind === "fm" ? await listFmEmployees() : await listEmployees4D();
      setItems(data);
    } catch (e: any) {
      Alert.alert(t("errors.generic"), String(e?.message ?? e));
    }
  }, [checking, backendKind, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!isFocused) return;

    let timer: any = null;
    let active = true;

    const tick = async () => {
      try {
        const fresh = backendKind === "fm" ? await listFmEmployees() : await listEmployees4D();
        if (!active) return;
        setItems(fresh);
      } catch {
        /* ignore */
      }
    };

    tick();
    timer = setInterval(tick, 4000);

    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") {
        tick();
        if (!timer) timer = setInterval(tick, 4000);
      } else {
        clearInterval(timer);
        timer = null;
      }
    });

    return () => {
      active = false;
      clearInterval(timer);
      timer = null;
      sub.remove();
    };
  }, [isFocused, backendKind]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const visibleItems = useMemo(() => {
    const base = items.filter((e) => {
      const s = `${e.firstName ?? ""} ${e.lastName ?? ""}`.toLowerCase();
      return s.includes(query.trim().toLowerCase());
    });
    base.sort((a, b) => {
      const A = `${a.lastName ?? ""} ${a.firstName ?? ""}`.toLowerCase();
      const B = `${b.lastName ?? ""} ${b.firstName ?? ""}`.toLowerCase();
      return order === "az" ? A.localeCompare(B) : B.localeCompare(A);
    });
    return base;
  }, [items, query, order]);

  const add = () => {
    setCur({ firstName: "", lastName: "", birthday: "" });
    setBirthdayText("");
    setOpen(true);
  };

  const edit = (e: Employee) => {
    setCur(e);
    setBirthdayText(toISODate(e.birthday || "") || "");
    setOpen(true);
  };

  const remove = async (e: Employee) => {
    try {
      setSaving(true);
      if (backendKind === "fm") await deleteFmEmployee(e);
      else await deleteEmployee4D(e);
      await load();
    } catch (err: any) {
      Alert.alert(t("errors.delete"), String(err?.message ?? err));
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    try {
      setSaving(true);
      const iso = toISODate(birthdayText);
      const payload: Partial<Employee> = { ...cur, birthday: iso || "" };

      const isUpdate =
        backendKind === "fm"
          ? typeof cur.ID === "number"
          : !!cur.__KEY && typeof cur.__STAMP === "number";

      if (backendKind === "fm") {
        if (isUpdate) await updateFmEmployee(payload as Employee);
        else await createFmEmployee(payload);
      } else {
        if (isUpdate) await updateEmployee4D(payload as Employee);
        else await createEmployee4D(payload);
      }

      await load();
      setOpen(false);
      setCur({});
      setBirthdayText("");
    } catch (err: any) {
      Alert.alert(t("errors.save"), String(err?.message ?? err));
    } finally {
      setSaving(false);
    }
  };

  if (checking) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  const count = visibleItems.length;
  const countLabel =
    count === 1 ? t("count", { count }) : t("count_plural", { count });

  return (
    <View style={{ flex: 1 }}>
      {/* Aura douce en haut */}
      <TopRightAura tint={TINT} />

      <View style={{ flex: 1, paddingLeft: 24, paddingRight: 24, paddingBottom: 24, paddingTop: 60 }}>
        {/* Header */}
        <View style={{ marginBottom: 6 }}>
          <Text style={{ fontSize: 32, fontWeight: "800", color: theme.title ?? TINT }}>
            {t("title")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }}>
            <Text style={{ fontSize: 14, color: "#6E6E73" }}>
              {countLabel} •{" "}
            </Text>
            <View
              style={{
                backgroundColor: opac(TINT, 0.18),
                borderColor: opac(TINT, 0.35),
                borderWidth: 0.6,
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: theme.title ?? TINT }}>
                {backendKind === "fm" ? t("backend.fm") : t("backend.4d")}
              </Text>
            </View>
          </View>
        </View>

        {/* Recherche + tri */}
        <View style={{ gap: 10, marginBottom: 12 }}>
          <IOSInput26
            placeholder={t("searchPlaceholder")}
            value={query}
            onChangeText={setQuery}
            leftIconName="search-outline"
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Chip label={t("sort.az")} active={order === "az"} tint={TINT} onPress={() => setOrder("az")} />
            <Chip label={t("sort.za")} active={order === "za"} tint={TINT} onPress={() => setOrder("za")} />
          </View>
        </View>

        <GestureHandlerRootView style={{ flex: 1 }}>
          <FlatList
            data={visibleItems}
            keyExtractor={(e) => String(e.ID)}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={TINT} />
            }
            contentContainerStyle={{ paddingBottom: FAB + bottomOffset }}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            renderItem={({ item }) => (
              <EmployeeRow
                item={item}
                saving={saving}
                onEdit={() => edit(item)}
                onDelete={() => remove(item)}
              />
            )}
            ListEmptyComponent={
              <View style={{ paddingVertical: 24, alignItems: "center" }}>
                <Text style={{ color: "#6E6E73" }}>{t("empty")}</Text>
              </View>
            }
          />

          {/* FAB coloré */}
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View style={[styles.fabWrap, { bottom: bottomOffset, height: FAB, alignItems: "flex-end", paddingRight: 8 }]}>
              <IOSIconButton26
                diameter={FAB}
                onPress={add}
                // @ts-ignore
                filemaker={backendKind === "fm"}
              />
            </View>
          </View>

          {/* Modal édition */}
          <Modal visible={open} onRequestClose={() => setOpen(false)} animationType="slide">
            <View style={styles.modal}>
              <Text style={{ fontSize: 22, fontWeight: "700", color: theme.title ?? TINT, marginBottom: 6 }}>
                {backendKind === "fm"
                  ? typeof cur.ID === "number"
                    ? t("modal.edit")
                    : t("modal.new")
                  : cur.__KEY
                    ? t("modal.edit")
                    : t("modal.new")}
              </Text>

              <IOSInput26
                label={t("fields.firstName")}
                placeholder={t("fields.firstName")}
                value={cur.firstName || ""}
                onChangeText={(v) => setCur({ ...cur, firstName: v })}
                leftIconName="person-outline"
              />
              <IOSInput26
                label={t("fields.lastName")}
                placeholder={t("fields.lastName")}
                value={cur.lastName || ""}
                onChangeText={(v) => setCur({ ...cur, lastName: v })}
              />
              <IOSInput26
                label={t("fields.birthday")}
                placeholder={t("fields.birthdayPlaceholder")}
                value={birthdayText}
                onChangeText={setBirthdayText}
                keyboardType="numbers-and-punctuation"
                rightIconName="calendar-outline"
              />

              <View style={{ flexDirection: "row", gap: 12, marginTop: 8, justifyContent: "space-between" }}>
                <IOSButton26
                  title={t("actions.save")}
                  onPress={save}
                  disabled={saving}
                  // @ts-ignore
                  filemaker={backendKind === "fm"}
                />
                <IOSButton26
                  title={t("actions.close")}
                  variant="outline"
                  onPress={() => setOpen(false)}
                  // @ts-ignore
                  filemaker={backendKind === "fm"}
                />
              </View>

              {saving ? <ActivityIndicator style={{ marginTop: 12 }} /> : null}
            </View>
          </Modal>
        </GestureHandlerRootView>
      </View>
    </View>
  );
}

/* ---------- Petits composants ---------- */
function Chip({
  label,
  active,
  tint,
  onPress,
}: {
  label: string;
  active: boolean;
  tint: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        {
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: "#EFF1F3",
          borderWidth: 0.5,
          borderColor: "transparent",
        },
        active && { backgroundColor: tint, borderColor: tint },
      ]}
    >
      <Text style={[{ fontWeight: "700", color: "#111" }, active && { color: "#fff" }]}>{label}</Text>
    </TouchableOpacity>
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

/* ---------- Composants auxiliaires ---------- */
const formatBirthday = (s?: string) => toDisplayDate(s || "");

function RightAction({
  progress,
  onPress,
}: {
  progress: Animated.AnimatedInterpolation<any>;
  onPress: () => void;
}) {
  const { t } = useTranslation("employees");
  const trans = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [96, 0],
  });
  return (
    <Animated.View style={[styles.rightActionWrap, { transform: [{ translateX: trans }] }]}>
      <TouchableOpacity style={styles.rightActionBtn} onPress={onPress}>
        <Text style={styles.rightActionText}>{t("actions.delete")}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

function EmployeeRow({
  item,
  saving,
  onEdit,
  onDelete,
}: {
  item: Employee;
  saving: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("employees");
  const ref = useRef<Swipeable>(null);
  const renderRight = (p: Animated.AnimatedInterpolation<any>) => (
    <RightAction
      progress={p}
      onPress={() => {
        ref.current?.close();
        onDelete();
      }}
    />
  );

  const nameKey = `${item.firstName ?? ""}${item.lastName ?? ""}`;
  const age = ageFrom(toISODate(item.birthday || ""));

  return (
    <Swipeable ref={ref} enabled={!saving} friction={2} rightThreshold={40} renderRightActions={renderRight}>
      <TouchableOpacity activeOpacity={0.85} onPress={onEdit} style={styles.cardRow}>
        <View style={[styles.avatar, { backgroundColor: pastel(nameKey) }]}>
          <Text style={{ fontWeight: "800", color: "#333" }}>{initials(item)}</Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{(item.firstName || "—") + " " + (item.lastName || "")}</Text>
          <Text style={styles.subtitle}>
            {t("labels.birth")} {formatBirthday(item.birthday)}
          </Text>
        </View>

        <View style={styles.ageBadge}>
          <Text style={{ fontWeight: "800", color: "#111" }}>
            {(age ?? "—")}{t("labels.yearsSuffix")}
          </Text>
        </View>

        <Feather name="chevron-right" size={20} color="#C2C7CE" />
      </TouchableOpacity>
    </Swipeable>
  );
}

/* ---------- Styles ---------- */
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E6E6E6",
    backgroundColor: "white",
    borderRadius: 16,
    shadowColor: "#959da533",
    shadowOpacity: 0.16,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 24,
    elevation: 3,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  ageBadge: {
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: "#F2F2F7",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
  },
  title: { fontWeight: "800", fontSize: 16, color: "#11181C" },
  subtitle: { marginTop: 4, color: "#6E6E73" },

  rightActionWrap: { width: 96, justifyContent: "center", alignItems: "center" },
  rightActionBtn: {
    width: 88,
    height: 48,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#FF3B30",
  },
  rightActionText: { color: "white", fontWeight: "700" },

  fabWrap: {
    position: "absolute",
    left: 16,
    right: 0,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 12,
    elevation: 6,
    justifyContent: "center",
  },

  modal: {
    flex: 1,
    padding: 16,
    gap: 12,
    marginTop: 50,
    backgroundColor: "white",
  },
});
