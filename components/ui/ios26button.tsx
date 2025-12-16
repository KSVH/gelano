import React from "react";
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { Colors } from "../../constants/Colors";

type Variant = "filled" | "outline" | "gray";

type SizeToken = "xs" | "sm" | "md" | "lg" | "xl" | "rounded";
type SizeCustom = {
  height?: number;
  fontSize?: number;
  paddingHorizontal?: number;
  radius?: number;
  icon?: number;
  gap?: number;
};
type SizeProp = SizeToken | SizeCustom;

type Props = Omit<PressableProps, "style"> & {
  title: string;
  loading?: boolean;
  disabled?: boolean;
  variant?: Variant;
  fullWidth?: boolean;
  size?: SizeProp;
  style?: ViewStyle | ViewStyle[];
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  /** Utilise la palette FileMaker si true (sinon 4D) */
  filemaker?: boolean;
  /** Optionnel: override direct de la couleur d’accent */
  tint?: string;
};

const IOS_GRAY_BG = "#F2F2F7";
const IOS_GRAY_BORDER = "#CED4DA";

const SIZE_MAP: Record<SizeToken, Required<SizeCustom>> = {
  xs: { height: 36, fontSize: 14, paddingHorizontal: 12, radius: 10, icon: 16, gap: 6 },
  sm: { height: 42, fontSize: 16, paddingHorizontal: 14, radius: 11, icon: 18, gap: 7 },
  md: { height: 48, fontSize: 18, paddingHorizontal: 16, radius: 12, icon: 20, gap: 8 },
  lg: { height: 56, fontSize: 20, paddingHorizontal: 18, radius: 14, icon: 22, gap: 10 },
  xl: { height: 64, fontSize: 22, paddingHorizontal: 20, radius: 16, icon: 24, gap: 12 },
  rounded: { height: 32, fontSize: 22, paddingHorizontal: 20, radius: 100, icon: 24, gap: 12 },
};

function resolveSize(size?: SizeProp): Required<SizeCustom> {
  if (!size) return SIZE_MAP.md;
  if (typeof size === "string") return SIZE_MAP[size] ?? SIZE_MAP.md;
  return { ...SIZE_MAP.md, ...size };
}

export default function IOSButton26({
  title,
  onPress,
  loading,
  disabled,
  variant = "filled",
  fullWidth,
  style,
  leftIcon,
  rightIcon,
  size,
  filemaker,
  tint,
  ...rest
}: Props) {
  const s = resolveSize(size);
  const isDisabled = disabled || loading;

  // 🎨 Palette dynamique (4D par défaut)
  const palette = filemaker ? Colors.filemaker : Colors.FourD;
  const TINT = tint ?? palette?.tint ?? "#007AFF";
  const TEXT_ON_FILLED = "#FFFFFF";

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isDisabled}
      hitSlop={8}
      style={({ pressed }) => [
        styles.base,
        { minHeight: s.height, paddingHorizontal: s.paddingHorizontal, borderRadius: s.radius },
        fullWidth && styles.full,

        variant === "filled" && { backgroundColor: TINT, borderColor: TINT },
        variant === "outline" && { backgroundColor: "#FFF", borderColor: TINT },
        variant === "gray" && { backgroundColor: IOS_GRAY_BG, borderColor: IOS_GRAY_BORDER },

        pressed && !isDisabled && { opacity: 0.9, transform: [{ scale: 0.98 }] },
        isDisabled && { opacity: 0.5 },
        style,
      ]}
      {...rest}
    >
      <View style={[styles.content, { minHeight: s.height, gap: s.gap }]}>
        {leftIcon ? (
          <View style={[styles.icon, { width: s.icon }]}>{leftIcon}</View>
        ) : (
          <View style={{ width: s.icon }} />
        )}

        <Text
          style={[
            styles.text,
            { fontSize: s.fontSize },
            variant === "filled" ? { color: TEXT_ON_FILLED } : { color: TINT },
            variant === "gray" && { color: "#111" },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>

        {loading ? (
          <ActivityIndicator
            style={[styles.icon, { width: s.icon }]}
            size="small"
            color={variant === "filled" ? TEXT_ON_FILLED : TINT}
          />
        ) : rightIcon ? (
          <View style={[styles.icon, { width: s.icon }]}>{rightIcon}</View>
        ) : (
          <View style={{ width: s.icon }} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  full: { alignSelf: "stretch" },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  text: { fontWeight: "600", includeFontPadding: false },
  icon: { alignItems: "center" },
});
