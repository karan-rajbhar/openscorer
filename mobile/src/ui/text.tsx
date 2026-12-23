import { Text, type TextProps, type TextStyle } from "react-native";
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

/** All text of the app. It grows with the phone's text size, within reason. */
export function T({ v = "body", c = "foreground", figures, center, style, ...rest }: TProps) {
  const colors = useColors();
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[
        VARIANT[v],
        { color: c === "muted" ? colors.mutedText : colors[c] },
        figures && { fontVariant: ["tabular-nums"] },
        center && { textAlign: "center" },
        style,
      ]}
    />
  );
}
