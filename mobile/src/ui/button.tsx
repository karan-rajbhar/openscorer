import type { LucideIcon } from "lucide-react-native";
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from "react-native";
import { Press } from "./press";
import { T } from "./text";
import { radius, TOUCH, useColors, type Colors } from "./theme";

const LOOK: Record<string, (c: Colors) => { bg: string; fg: keyof Colors; line?: string }> = {
  primary: (c) => ({ bg: c.primary, fg: "onPrimary" }),
  soft: (c) => ({ bg: c.soft, fg: "onSoft" }),
  outline: (c) => ({ bg: c.card, fg: "foreground", line: c.input }),
  ghost: () => ({ bg: "transparent", fg: "foreground" }),
  danger: (c) => ({ bg: c.danger, fg: "onDanger" }),
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  look?: "primary" | "soft" | "outline" | "ghost" | "danger";
  icon?: LucideIcon;
  size?: "md" | "sm";
  busy?: boolean;
  disabled?: boolean;
  /** As wide as what holds it. */
  wide?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
}

export function Button({
  label, onPress, look = "primary", icon: Icon, size = "md", busy = false, disabled = false, wide = false, style, ...rest
}: ButtonProps) {
  const colors = useColors();
  const { bg, fg, line } = LOOK[look]!(colors);
  const small = size === "sm";
  return (
    <Press
      shrink
      once
      ink={colors[fg]}
      feel={look === "ghost" ? "tap" : "press"}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      hitSlop={small ? 6 : 0}
      {...rest}
      style={[
        {
          minHeight: small ? 40 : TOUCH + 2,
          paddingHorizontal: small ? 14 : 20,
          paddingVertical: wide ? 8 : 0,
          borderRadius: radius.full,
          backgroundColor: bg,
          borderWidth: line ? 1 : 0,
          borderColor: line,
          alignSelf: wide ? "stretch" : "flex-start",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
        {busy ? (
          <ActivityIndicator size="small" color={colors[fg]} />
        ) : (
          Icon && <Icon size={small ? 16 : 18} color={colors[fg]} />
        )}
        {/* Two choices that differ only in the end of a name must not look the same. */}
        <T v={small ? "label" : "strong"} c={fg} center numberOfLines={wide ? 2 : 1} style={{ flexShrink: 1 }}>
          {label}
        </T>
      </View>
    </Press>
  );
}

/** A round button with only an icon: `label` is what it is called. */
export function IconButton({ icon: Icon, label, onPress, look = "ghost", size = 44, disabled }: {
  icon: LucideIcon; label: string; onPress: () => void; look?: "ghost" | "soft" | "outline"; size?: number; disabled?: boolean;
}) {
  const colors = useColors();
  const { bg, fg, line } = LOOK[look]!(colors);
  return (
    <Press
      ink={colors[fg]}
      onPress={onPress}
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={4}
      style={{
        width: size, height: size, borderRadius: size / 2, backgroundColor: bg,
        borderWidth: line ? 1 : 0, borderColor: line, alignItems: "center", justifyContent: "center",
      }}
    >
      <Icon size={21} color={colors[fg]} />
    </Press>
  );
}
