import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReadOut } from "./read-out";
import { T } from "./text";
import { useColors } from "./theme";

/** Under a page that scrolls: what it is for stays in reach of the thumb, with why it did not work the last time. */
export function Dock({ problem, children }: { problem?: string | null; children: ReactNode }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  useReadOut(problem);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(inset.bottom, 10) }}>
      <View style={{ width: "100%", maxWidth: 688, alignSelf: "center", gap: 8 }}>
        {problem ? <T v="small" c="danger" center accessibilityLiveRegion="polite">{problem}</T> : null}
        {children}
      </View>
    </View>
  );
}
