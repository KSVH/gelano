import { Ionicons } from "@expo/vector-icons";
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleSheet,
  ViewStyle,
} from "react-native";
import { Colors } from "../../constants/Colors";

type Variant = "filled" | "outline" | "gray";

type Props = Omit<PressableProps, "style"> & {
  diameter?: number;                          // taille (largeur = hauteur)
  variant?: Variant;                          // "filled" par défaut
  iconName?: keyof typeof Ionicons.glyphMap;  // "add" par défaut
  style?: ViewStyle | ViewStyle[];
  loading?: boolean;
  disabled?: boolean;
  /** Utilise la palette FileMaker si true (sinon 4D) */
  filemaker?: boolean;
  /** Optionnel: override direct de la couleur d’accent */
  tint?: string;
};

const IOS_GRAY_BG = "#F2F2F7";
const IOS_GRAY_BORDER = "#CED4DA";

export default function IOSIconButton26({
  diameter = 56,
  variant = "filled",
  iconName = "add",
  loading,
  disabled,
  style,
  filemaker,
  tint,
  ...rest
}: Props) {
  const radius = Math.round(diameter / 2);
  const isDisabled = !!disabled || !!loading;

  // 🎨 Palette dynamique (4D par défaut)
  const palette = filemaker ? Colors.filemaker : Colors.FourD;
  const TINT = tint ?? palette?.tint ?? "#007AFF";

  const bg =
    variant === "filled" ? TINT :
      variant === "outline" ? "#FFF" : IOS_GRAY_BG;

  const border =
    variant === "outline" ? TINT :
      variant === "gray" ? IOS_GRAY_BORDER : TINT;

  const iconColor =
    variant === "filled" ? "#FFF" :
      variant === "gray" ? "#111" : TINT;

  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={10}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        {
          width: diameter,
          height: diameter,
          borderRadius: radius,
          backgroundColor: bg,
          borderColor: border,
        },
        pressed && !isDisabled && { transform: [{ scale: 0.98 }], opacity: 0.92 },
        isDisabled && { opacity: 0.5 },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={iconColor} />
      ) : (
        <Ionicons name={iconName} size={Math.round(diameter * 0.42)} color={iconColor} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    // ombre iOS / élévation Android
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
