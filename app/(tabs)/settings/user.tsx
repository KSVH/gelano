// app/(tabs)/settings/user.tsx
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "expo-router";
import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  getBackend,
  getCurrentWebUser,
  updateCurrentWebUser,
  whoami,
  type WebUserProfile,
} from "../../../api/login";
import { Colors } from "../../../constants/Colors";

type EditKey = "firstName" | "lastName" | "email";

export default function WebUserScreen() {
  const nav = useNavigation();
  const { t } = useTranslation("account");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [backend, setBackend] = useState<"fm" | "4d">("4d");
  const theme = backend === "fm" ? Colors.filemaker : Colors.FourD;

  const [profile, setProfile] = useState<WebUserProfile | null>(null);
  const [canEditAdmin, setCanEditAdmin] = useState(false);

  // Modal d’édition
  const [visible, setVisible] = useState(false);
  const [editKey, setEditKey] = useState<EditKey | null>(null);
  const [editValue, setEditValue] = useState("");

  useLayoutEffect(() => {
    nav.setOptions({
      title: t("title"),
      headerRight: undefined,
    });
  }, [nav, t]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const b = await getBackend();
      setBackend(b);
      const me = await whoami();
      setCanEditAdmin(!!me?.isAdmin);

      const p = await getCurrentWebUser();
      setProfile(p);
      setLoading(false);
    })();
  }, []);

  const rows = useMemo(() => {
    const dash = t("values.dash");
    const base = [
      {
        key: "firstName" as const,
        label: t("fields.firstName"),
        value: (profile?.firstName?.trim() || dash),
        editable: true,
        placeholder: t("placeholders.firstName"),
      },
      {
        key: "lastName" as const,
        label: t("fields.lastName"),
        value: (profile?.lastName?.trim() || dash),
        editable: true,
        placeholder: t("placeholders.lastName"),
      },
      {
        key: "email" as const,
        label: t("fields.email"),
        value: (profile?.email?.trim() || dash),
        editable: true,
        placeholder: t("placeholders.email"),
      },
      {
        key: "userId" as const,
        label: t("fields.userId"),
        value: (profile?.userId || dash),
        editable: false,
      },
    ];
    if (profile?.isAdmin) {
      base.push({
        key: "isAdmin" as const,
        label: t("fields.isAdmin"),
        value: t("values.yes"),
        editable: false,
      });
    }
    return base;
  }, [profile, t]);


  function openEdit(k: EditKey) {
    if (!profile) return;
    setEditKey(k);
    setEditValue(String((profile as any)[k] ?? ""));
    setVisible(true);
  }

  async function saveEdit() {
    if (!profile || !editKey) return;

    // Validation email
    if (editKey === "email" && editValue && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editValue)) {
      Alert.alert(t("alerts.title"), t("errors.invalidEmail"));
      return;
    }

    try {
      setSaving(true);
      const patch: Partial<WebUserProfile> = { [editKey]: editValue } as any;
      const next = await updateCurrentWebUser(patch);
      setProfile(next);
      setVisible(false);
      // (Optionnel) retour utilisateur :
      // Alert.alert(t("alerts.title"), t("alerts.updated"));
    } catch (e: any) {
      Alert.alert(t("alerts.title"), t("errors.update"));
    } finally {
      setSaving(false);
    }
  }

  const currentRow = useMemo(
    () => rows.find((r) => r.key === editKey),
    [rows, editKey]
  );

  const modalTitle = useMemo(() => {
    if (!editKey) return "";
    const fieldLabel =
      editKey === "firstName"
        ? t("fields.firstName")
        : editKey === "lastName"
          ? t("fields.lastName")
          : t("fields.email");
    // "Edit First name" / "Modifier Prénom" (simple et robuste)
    return `${t("actions.edit")} ${fieldLabel}`;
  }, [editKey, t]);

  if (loading && !profile) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: "#F7F8FA",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#F7F8FA" }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        {/* Carte en lecture */}
        <View style={styles.card}>
          {rows.map((r, idx) => (
            <View key={String(r.key)}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>{r.label}</Text>
                  <Text style={styles.rowValue} numberOfLines={1}>
                    {r.value}
                  </Text>
                </View>

                {/* Crayon pour champs éditables */}
                {r.editable && (
                  <Pressable
                    onPress={() => openEdit(r.key as EditKey)}
                    hitSlop={10}
                    style={({ pressed }) => [
                      { opacity: pressed ? 0.5 : 1, paddingLeft: 12 },
                    ]}
                  >
                    <Ionicons
                      name="pencil"
                      size={18}
                      color={theme.title ?? theme.tint}
                    />
                  </Pressable>
                )}
              </View>

              {idx < rows.length - 1 && <View style={styles.divider} />}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* MODAL d’édition */}
      <Modal
        transparent
        animationType="slide"
        visible={visible}
        onRequestClose={() => setVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.select({ ios: "padding", android: undefined })}
            style={{ width: "100%" }}
          >
            <View style={[styles.modalCard, { borderColor: "#E5E7EB" }]}>
              <View style={styles.modalHeader}>
                <Pressable onPress={() => setVisible(false)} hitSlop={8}>
                  <Text style={[styles.modalLink, { color: "#6E6E73" }]}>
                    {t("actions.cancel")}
                  </Text>
                </Pressable>
                <Text style={styles.modalTitle}>{modalTitle}</Text>
                <Pressable
                  onPress={saveEdit}
                  hitSlop={8}
                  disabled={saving}
                  style={({ pressed }) => [
                    { opacity: saving || pressed ? 0.6 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalLink,
                      { color: theme.title ?? theme.tint },
                    ]}
                  >
                    {saving ? "…" : t("actions.save")}
                  </Text>
                </Pressable>
              </View>

              <View style={{ marginTop: 8 }}>
                <TextInput
                  value={editValue}
                  onChangeText={setEditValue}
                  placeholder={currentRow?.placeholder}
                  style={styles.modalInput}
                  autoCapitalize={editKey === "email" ? "none" : "words"}
                  keyboardType={editKey === "email" ? "email-address" : "default"}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={saveEdit}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingHorizontal: 14,
    paddingVertical: 4,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  rowLabel: { color: "#6B7280", fontSize: 12, marginBottom: 2 },
  rowValue: { fontSize: 16, fontWeight: "700", color: "#111827" },
  divider: { height: 1, backgroundColor: "#F3F4F6" },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.32)",
    justifyContent: "flex-end",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "white",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalLink: { fontWeight: "700", fontSize: 16 },
  modalTitle: { fontWeight: "800", fontSize: 16, color: "#111827" },
  modalInput: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: "#111827",
  },
});
