import type { ReactNode } from "react";
import { Platform, Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { felt } from "@/bridge/haptics";
import type { Feel } from "@/feel/patterns";
import { alpha, useColors } from "./theme";

interface PressProps extends Omit<PressableProps, "style" | "children"> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Shrinks a little under the finger (keys, buttons, cards). */
  shrink?: boolean;
  /** In the hand, when what it does has no feel of its own; null: none. */
  feel?: Feel | null;
}

/** Anything tapped answers at once, to the eye (a ripple on Android, a dip on iPhone) and to the hand. */
export function Press({ style, shrink = false, disabled, children, feel = "tap", onPress, ...rest }: PressProps) {
  const colors = useColors();
  const android = Platform.OS === "android";
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: alpha(colors.foreground, 0.1), foreground: true }}
      disabled={disabled}
      {...rest}
      onPress={onPress ? (e: GestureResponderEvent) => felt(feel, () => onPress(e)) : undefined}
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
