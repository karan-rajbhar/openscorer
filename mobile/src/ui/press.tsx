import type { ReactNode } from "react";
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { alpha, useColors } from "./theme";

interface PressProps extends Omit<PressableProps, "style" | "children"> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Shrinks a little under the finger (keys, buttons, cards). */
  shrink?: boolean;
}

/** Anything tapped answers at once: a ripple on Android, a dip on iPhone. */
export function Press({ style, shrink = false, disabled, children, ...rest }: PressProps) {
  const colors = useColors();
  const android = Platform.OS === "android";
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: alpha(colors.foreground, 0.1), foreground: true }}
      disabled={disabled}
      {...rest}
      style={({ pressed }) => [
        style,
        android && { overflow: "hidden" },
        pressed && !android && { opacity: 0.7 },
        pressed && shrink && { transform: [{ scale: 0.97 }] },
        disabled && { opacity: 0.45 },
      ]}
    >
      {children}
    </Pressable>
  );
}
