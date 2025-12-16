import React, { useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

export default function QtyPill({
  qty,
  onMinus,
  onPlus,
  tint = "#6366F1",
  textColor = "#11181C",
}: {
  qty: number;
  onMinus: () => void;
  onPlus: () => void;
  tint?: string;
  textColor?: string;
}) {
  const scale = useSharedValue(1);
  const flash = useSharedValue(0);

  useEffect(() => {
    scale.value = 1.08;
    scale.value = withSpring(1, { damping: 14, stiffness: 220 });
    flash.value = 1;
    flash.value = withTiming(0, { duration: 200 });
  }, [qty]);

  const pillStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const qtyStyle = useAnimatedStyle(() => ({
    color: interpolateColor(flash.value, [0, 1], [textColor, tint]),
  }));

  // mini guard 120ms par bouton
  const guardMinus = useRef(false);
  const guardPlus = useRef(false);

  const tapMinus = () => {
    if (guardMinus.current) return;
    guardMinus.current = true;
    try { onMinus(); } finally {
      setTimeout(() => (guardMinus.current = false), 120);
    }
  };
  const tapPlus = () => {
    if (guardPlus.current) return;
    guardPlus.current = true;
    try { onPlus(); } finally {
      setTimeout(() => (guardPlus.current = false), 120);
    }
  };

  return (
    <Animated.View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          backgroundColor: "white",
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderWidth: 1,
          borderColor: "#EEE",
          shadowColor: "#000",
          shadowOpacity: 0.08,
          shadowOffset: { width: 0, height: 3 },
          shadowRadius: 6,
          elevation: 3,
        },
        pillStyle,
      ]}
    >
      <Pressable onPress={tapMinus} hitSlop={10} accessibilityRole="button" accessibilityLabel="Minus">
        <Text style={{ fontSize: 18, color: textColor }}>−</Text>
      </Pressable>

      <View style={{ minWidth: 28, alignItems: "center" }}>
        <Animated.Text style={[{ fontWeight: "900" }, qtyStyle]}>
          {String(qty).padStart(2, "0")}
        </Animated.Text>
      </View>

      <Pressable onPress={tapPlus} hitSlop={10} accessibilityRole="button" accessibilityLabel="Plus">
        <Text style={{ fontSize: 18, color: textColor }}>＋</Text>
      </Pressable>
    </Animated.View>
  );
}