import { useSyncExternalStore } from "react";
import { Dimensions, Platform, StyleSheet, Text, type TextProps, type TextStyle } from "react-native";
import { font, useColors, type Colors } from "./theme";

const VARIANT = {
  title: { fontFamily: font.bold, fontSize: 28, lineHeight: 34 },
  heading: { fontFamily: font.bold, fontSize: 19, lineHeight: 24 },
  strong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: font.medium, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: font.semibold, fontSize: 14, lineHeight: 19 },
  small: { fontFamily: font.medium, fontSize: 14, lineHeight: 19 },
  tiny: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>;

export interface TProps extends TextProps {
  v?: keyof typeof VARIANT;
  /** A colour of the theme by name; `muted` for what matters less. */
  c?: keyof Colors | "muted";
  /** Figures that line up and do not jump as they count. */
  figures?: boolean;
  center?: boolean;
}

/** Text grows to this much of its size at most, unless it says otherwise. */
const MOST = 1.4;

const watch = (changed: () => void) => {
  const watching = Dimensions.addEventListener("change", changed);
  return () => watching.remove();
};
const asked = () => Dimensions.get("window").fontScale;

/**
 * By how much text is drawn larger here than it is written.
 *
 * On Android we enlarge it ourselves: it stops the letters at `most`, but not
 * the line they stand in, so on a phone set to 200 % they were cut in every box
 * that was measured for them. And since 14 it enlarges small text more than
 * large, by tables no page could measure with. An iPhone does both as we do.
 */
export const useTextScale = (most = MOST): number => Math.min(useSyncExternalStore(watch, asked), most);

/** What to ask for where the phone itself enlarges a text and knows no limit, as in the bar at the top. */
export const useSizeInBar = (size: number): number => size * Math.min(1, MOST / useSyncExternalStore(watch, asked));

/** Letters and line of a text, both `by` as large. */
function grown(v: keyof typeof VARIANT, style: TProps["style"], by: number): TextStyle {
  const { fontSize = VARIANT[v].fontSize, lineHeight = VARIANT[v].lineHeight }: TextStyle = StyleSheet.flatten(style) ?? {};
  return { fontSize: fontSize * by, lineHeight: lineHeight * by };
}

/** All text of the app. It grows with the phone's text size, within reason. */
export function T({ v = "body", c = "foreground", figures, center, style, allowFontScaling = true, maxFontSizeMultiplier, ...rest }: TProps) {
  const colors = useColors();
  const most = maxFontSizeMultiplier ?? MOST;
  const by = useTextScale(most);
  const ours = Platform.OS === "android" && allowFontScaling;
  return (
    <Text
      {...rest}
      allowFontScaling={allowFontScaling && !ours}
      maxFontSizeMultiplier={most}
      style={[
        VARIANT[v],
        { color: c === "muted" ? colors.mutedText : colors[c] },
        figures && { fontVariant: ["tabular-nums"] },
        center && { textAlign: "center" },
        style,
        ours && by !== 1 && grown(v, style, by),
      ]}
    />
  );
}
