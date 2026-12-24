import type { ReactNode } from "react";
import { View } from "react-native";
import { Divider } from "@/ui/card";
import { radius, useColors, useIsDark } from "@/ui/theme";

/** One of up to 400 rows, each by itself in the page's list: together they look like one card. */
export function Lined({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  const colors = useColors();
  const dark = useIsDark();
  const [top, bottom] = [first ? radius.lg : 0, last ? radius.lg : 0];
  return (
    <View
      style={{
        overflow: "hidden", backgroundColor: colors.card, borderColor: dark ? colors.border : "transparent",
        borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: first ? 1 : 0, borderBottomWidth: last ? 1 : 0,
        borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom,
      }}
    >
      {first ? null : <Divider inset={64} />}
      {children}
    </View>
  );
}
