import { Image } from "expo-image";
import { View } from "react-native";
import { storedPicture } from "@/ui/avatar";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";

/** What stands under a logo on a stream: white in most looks, dark in the others. The same by day and by night. */
const UNDER = { light: "#ffffff", dark: "#12151f" } as const;

/** All of a sponsor's logo, never cut. */
export function Logo({ url, on, width, height }: { url: string; on: keyof typeof UNDER; width?: number; height: number }) {
  const colors = useColors();
  return (
    <View style={{ width, height, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: UNDER[on], padding: Math.round(height / 9) }}>
      <Image source={storedPicture(url, height * 2)} contentFit="contain" transition={120} style={{ flex: 1 }} />
    </View>
  );
}

/** A dark logo is lost on a dark look, and a white one on a light look: both are shown before it is on a stream. */
export const OnBoth = ({ url }: { url: string }) => (
  <View style={{ flexDirection: "row", gap: 10 }}>
    {(["light", "dark"] as const).map((on) => (
      <View key={on} accessible accessibilityRole="image" accessibilityLabel={`The logo on a ${on} look`} style={{ flex: 1, gap: 4 }}>
        <Logo url={url} on={on} height={84} />
        <T v="small" c="muted" center>{on === "light" ? "On a light look" : "On a dark look"}</T>
      </View>
    ))}
  </View>
);
