import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Press } from "./press";
import { radius, useColors, useIsDark } from "./theme";

/** The app's surface: white, round, with a soft shadow (a line in the dark). */
export function Card({ children, style, onPress, label }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string;
}) {
  const colors = useColors();
  const dark = useIsDark();
  const look: ViewStyle = {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: dark ? colors.border : "transparent",
    boxShadow: dark ? undefined : `0 1px 2px hsla(236, 45%, 25%, 0.05), 0 8px 24px -8px hsla(236, 45%, 25%, 0.14)`,
  };
  if (!onPress) return <View style={[look, style]}>{children}</View>;
  return (
    <Press onPress={onPress} shrink accessibilityLabel={label} style={[look, style]}>
      {children}
    </Press>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const colors = useColors();
  return <View style={{ height: 1, backgroundColor: colors.border, marginLeft: inset }} />;
}
