import { Colors } from "@/constants/Colors";
import { DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Stack } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import i18n from "../188n";

function makeNavTheme() {
  const c = Colors.light;
  return {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      primary: c.tint,
      background: c.background,
      card: c.card,
      text: c.text,
      border: c.border,
      notification: c.tint,
    },
  };
}

export default function RootLayout() {
  const navTheme = makeNavTheme();
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        if (Platform.OS !== "web") {
          const saved = (await SecureStore.getItemAsync("lang")) as "fr" | "en" | null;
          const next = saved ?? "fr"; // fallback safe
          if (!cancelled && i18n.language !== next) {
            await i18n.changeLanguage(next);
          }
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <StatusBar
        style="dark"
        backgroundColor={Colors.light.background}
      />
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider value={navTheme}>
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: Colors.light.background },
            headerStyle: { backgroundColor: Colors.light.card },
            headerTintColor: Colors.light.text,
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" />
        </Stack>
        <StatusBar
          style="dark"
          backgroundColor={Colors.light.background}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
