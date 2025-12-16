import React from "react";
import { Pressable, ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

/**
 * Micro-interaction de “press” :
 * - léger compress (0.96) à l’appui
 * - retour élastique (spring) au relâchement
 */
export default function PressableScale({
  children,
  onPress,
  style,
  disabled,
}: {
  children: React.ReactNode;
  onPress?: () => void | Promise<void>;
  style?: ViewStyle | ViewStyle[];
  disabled?: boolean;
}) {
  const s = useSharedValue(1);
  const aStyle = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }), []);

  return (
    <Animated.View style={[aStyle, style]}>
      <Pressable
        disabled={disabled}
        onPressIn={() => {
          if (disabled) return;
          s.value = withTiming(0.96, { duration: 80 });
        }}
        onPressOut={() => {
          s.value = withSpring(1, { damping: 14, stiffness: 220 });
        }}
        onPress={onPress}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
