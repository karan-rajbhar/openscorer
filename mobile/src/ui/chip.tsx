import { View } from "react-native";
import { T } from "./text";
import { alpha, radius, useColors, type Colors } from "./theme";

type Tone = "neutral" | "live" | "good" | "warn" | "soft";

/** `fixed`: the same size whatever the phone's text size, for a picture. */
export function Chip({ label, tone = "neutral", fixed = false }: { label: string; tone?: Tone; fixed?: boolean }) {
  const colors = useColors();
  const LOOK: Record<Tone, { bg: string; fg: keyof Colors }> = {
    neutral: { bg: colors.muted, fg: "mutedText" },
    live: { bg: colors.live, fg: "onLive" },
    good: { bg: alpha(colors.success, 0.12), fg: "success" },
    warn: { bg: alpha(colors.warning, 0.12), fg: "warning" },
    soft: { bg: colors.soft, fg: "onSoft" },
  };
  const { bg, fg } = LOOK[tone];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: bg, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 }}>
      {tone === "live" && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors[fg] }} />}
      <T v="tiny" c={fg} numberOfLines={1} allowFontScaling={!fixed}>{label}</T>
    </View>
  );
}
