// app/(tabs)/_layout.tsx
import { Colors } from "@/constants/Colors";
import { Feather, Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { Tabs, router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity } from "react-native";
import i18n from "../../188n";
import { initCartBadge, subscribeCartBadge } from "../../lib/cartBridge";

import { logout, whoami } from "../../api/login";

type BackendKind = "4d" | "fm";

const opac = (hex: string, a = 0.35) => {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};

export default function TabsLayout() {
  const { t } = useTranslation("tabs");

  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [backend, setBackend] = useState<BackendKind>("4d");
  const [cartCount, setCartCount] = useState(0);
  const loadBackend = useCallback(async () => {
    const v = await SecureStore.getItemAsync("backend");
    setBackend(v === "fm" ? "fm" : "4d");
  }, []);

  useEffect(() => { loadBackend(); }, [loadBackend]);
  useFocusEffect(useCallback(() => { loadBackend(); }, [loadBackend]));

  useEffect(() => {
    let unsub = () => { };
    (async () => {
      await initCartBadge();               // seed depuis SecureStore
      unsub = subscribeCartBadge(setCartCount); // écoute les updates en live
    })();
    return () => unsub();
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await SecureStore.getItemAsync("isAdmin");
      if (alive && cached !== null) setIsAdmin(cached === "1");
      try {
        const w = await whoami();
        if (alive) setIsAdmin(!!w.isAdmin);
      } catch { }
    })();
    return () => { alive = false; };
  }, []);

  const theme = backend === "fm" ? Colors.filemaker : Colors.FourD;
  const active = theme.tint;
  const inactive = opac(theme.lowText, 0.45);
  const tabBg = "#fff";
  const borderTop = opac(theme.tint, 0.12);

  return (
    // Option A (force remount quand langue change) :
    <Tabs
      key={`${backend}-${i18n.language}`} // ← enlève i18n.language si ça “saute” trop
      initialRouteName="employees"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: active,
        tabBarInactiveTintColor: inactive,
        tabBarStyle: {
          backgroundColor: tabBg,
          borderTopColor: borderTop,
          borderTopWidth: 0.5,
        },
        tabBarIconStyle: { marginBottom: -2 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
      }}
    >
      <Tabs.Screen
        name="products"
        options={{
          title: t("products"),
          tabBarLabel: t("products"),
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? "pricetags" : "pricetags-outline"} size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: t("cart"),
          tabBarLabel: t("cart"),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="shopping-cart" size={size} color={color} />
          ),
          tabBarBadge: cartCount > 0 ? (cartCount > 99 ? "99+" : cartCount) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: active, // ta couleur thème
            color: "#fff",
            fontWeight: "800",
          },
        }}
      />
      <Tabs.Screen
        name="employees"
        options={{
          title: t("employees"),
          tabBarLabel: t("employees"),
          tabBarIcon: ({ color, size }) => (
            <Feather name="users" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: t("admin"),
          tabBarLabel: t("admin"),
          href: isAdmin ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="admin-panel-settings" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("settings"),
          tabBarLabel: t("settings"),
          tabBarIcon: ({ color, size }) => (
            <Feather name="sliders" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="logout"
        options={{
          title: t("logout"),
          tabBarLabel: t("logout"),
          tabBarIcon: ({ color, size }) => (
            <Feather name="log-out" size={size} color={color} />
          ),
          tabBarButton: (props) => (
            <TouchableOpacity
              {...props}
              onPress={async () => {
                try { await logout(); } finally { router.replace("/login"); }
              }}
            />
          ),
        }}
      />
    </Tabs>
  );
}
