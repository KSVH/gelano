// components/ui/ios26input.tsx
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from "react-native";
import { Colors } from "../../constants/Colors";

type IOSInput26Props = TextInputProps & {
  label?: string;
  helpText?: string;
  error?: string;
  leftIconName?: keyof typeof Ionicons.glyphMap;
  rightIconName?: keyof typeof Ionicons.glyphMap;
  onRightIconPress?: () => void;
  containerStyle?: any;

  /** Force la couleur d’accent si besoin (écrase le thème) */
  accentColor?: string;

  /** Utilise la palette FileMaker si true, sinon 4D (par défaut) */
  filemaker?: boolean;
};

export default function IOSInput26({
  label,
  helpText,
  error,
  leftIconName,
  rightIconName,
  onRightIconPress,
  containerStyle,
  accentColor,
  style,
  value,
  onChangeText,
  editable = true,
  filemaker = false,
  ...rest
}: IOSInput26Props) {
  const [focused, setFocused] = useState(false);

  // 🎨 Couleur d’accent en fonction du backend (surchargée par accentColor si fourni)
  const TINT = useMemo(() => {
    const palette = filemaker ? Colors.filemaker : Colors.FourD;
    return accentColor ?? palette?.tint ?? "#0efcc5";
  }, [filemaker, accentColor]);

  const borderColor = useMemo(() => {
    if (error) return "#ff3b30"; // iOS red
    return focused ? TINT : "#E6E6E6";
  }, [focused, error, TINT]);

  const iconColor = focused ? TINT : "#9BA1A6";
  const showClear = !!value && !!onChangeText && editable && !rightIconName;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? (
        <Text style={[styles.label, focused && { color: TINT }]}>{label}</Text>
      ) : null}

      <View
        style={[
          styles.box,
          { borderColor, shadowColor: focused ? TINT : "#000" },
          focused && styles.boxFocused,
          !editable && { opacity: 0.6 },
        ]}
      >
        {leftIconName ? (
          <View style={styles.iconLeft}>
            <Ionicons name={leftIconName} size={18} color={iconColor} />
          </View>
        ) : null}

        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholderTextColor="#9BA1A6"
          selectionColor={TINT}
          style={[styles.input, style]}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={editable}
          {...rest}
        />

        {showClear ? (
          <TouchableOpacity
            onPress={() => onChangeText && onChangeText("")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.iconRight}
          >
            <Ionicons name="close-circle" size={18} color="#C7C7CC" />
          </TouchableOpacity>
        ) : rightIconName ? (
          <TouchableOpacity
            onPress={onRightIconPress}
            disabled={!onRightIconPress}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.iconRight}
          >
            <Ionicons name={rightIconName} size={18} color={iconColor} />
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : helpText ? (
        <Text style={styles.help}>{helpText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },

  label: {
    marginBottom: 6,
    color: "#6E6E73",
    fontWeight: "600",
  },

  box: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 15,
    backgroundColor: "#fff",
    paddingHorizontal: 12,

    // shadow (iOS) / elevation (Android)
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 2,

    flexDirection: "row",
    alignItems: "center",
  },
  boxFocused: {
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },

  input: {
    flex: 1,
    paddingVertical: 10,
    color: "#11181C",
    fontSize: 16,
  },

  iconLeft: { marginRight: 8 },
  iconRight: { marginLeft: 8 },

  help: { marginTop: 6, color: "#8E8E93", fontSize: 12 },
  error: { marginTop: 6, color: "#ff3b30", fontSize: 12, fontWeight: "600" },
});
