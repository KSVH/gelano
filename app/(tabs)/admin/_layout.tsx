// app/stock/_layout.tsx
import { Stack } from "expo-router";

export default function StockStack() {
    return (
        <Stack
            screenOptions={{
                headerShown: false,          // 👈 masque le header partout
                headerShadowVisible: false,
                animation: "slide_from_right",
                presentation: "card",
            }}
        >
            <Stack.Screen name="index" />
            <Stack.Screen name="stock-moves" />
        </Stack>
    );
}
