// app/(tabs)/settings/_layout.tsx
import { Stack } from "expo-router";

export default function SettingsStack() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        animation: "slide_from_right",
        presentation: "card",
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="user" options={{ title: "Profil WebUsers" }} />
    </Stack>
  );
}
