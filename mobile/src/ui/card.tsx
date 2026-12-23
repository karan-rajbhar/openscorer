import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Press, SCROLL_DELAY } from "./press";
import { radius, useColors, useIsDark } from "./theme";

/** The app's surface: white, round, with a soft shadow (a line in the dark). */
export function Card({ children, style, onPress, onHold, holdLabel, label }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string;
  /** Held under the finger; `holdLabel` says what for, to who cannot see it. */
  onHold?: () => void; holdLabel?: string;
}) {
  const colors = useColors();
  const dark = useIsDark();
  const look: ViewStyle = {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: dark ? colors.border : "transparent",
    boxShadow: dark ? undefined : `0 1px 2px hsla(0, 0%, 0%, 0.04), 0 8px 24px -8px hsla(0, 0%, 0%, 0.10)`,
  };
  if (!onPress) return <View style={[look, style]}>{children}</View>;
  return (
    <Press
      onPress={onPress}
      onLongPress={onHold}
      accessibilityActions={onHold && [{ name: "longpress", label: holdLabel }]}
      onAccessibilityAction={onHold}
      shrink
      unstable_pressDelay={SCROLL_DELAY}
      accessibilityLabel={label}
      style={[look, style]}
    >
      {children}
    </Press>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const colors = useColors();
  return <View style={{ height: 1, backgroundColor: colors.border, marginLeft: inset }} />;
}
