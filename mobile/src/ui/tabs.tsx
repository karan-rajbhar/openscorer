import { useEffect, useRef, type ComponentRef } from "react";
import { ScrollView, View } from "react-native";
import { triggerHaptic } from "~/lib/haptics";
import { Press } from "./press";
import { T } from "./text";
import { radius, useColors } from "./theme";

interface Choice<V extends string> { value: V; label: string }

/** Tabs of a page: the chosen one in navy; they slide when there are many. */
export function Tabs<V extends string>({ items, value, onChange }: { items: readonly Choice<V>[]; value: V; onChange: (v: V) => void }) {
  const colors = useColors();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const at = useRef(new Map<V, number>());
  useEffect(() => {
    const x = at.current.get(value);
    if (x !== undefined) scroller.current?.scrollTo({ x: Math.max(0, x - 60), animated: true });
  }, [value]);
  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Press
            key={item.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onLayout={(e) => at.current.set(item.value, e.nativeEvent.layout.x)}
            onPress={() => { if (!on) { triggerHaptic(); onChange(item.value); } }}
            style={{ minHeight: 42, paddingHorizontal: 16, justifyContent: "center", borderRadius: radius.full, backgroundColor: on ? colors.primary : "transparent" }}
          >
            <T v="label" c={on ? "onPrimary" : "muted"}>{item.label}</T>
          </Press>
        );
      })}
    </ScrollView>
  );
}

/** Two to four choices side by side, all seen at once. */
export function Segmented<V extends string>({ items, value, onChange, label }: { items: readonly Choice<V>[]; value: V | null; onChange: (v: V) => void; label?: string }) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: radius.md, backgroundColor: colors.muted }}>
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Press
            key={item.value}
            accessibilityRole="radio"
            accessibilityLabel={item.label}
            accessibilityState={{ checked: on }}
            onPress={() => { if (!on) { triggerHaptic(); onChange(item.value); } }}
            style={{ flex: 1, minHeight: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, backgroundColor: on ? colors.primary : "transparent" }}
          >
            <T v="label" c={on ? "onPrimary" : "foreground"} numberOfLines={1} adjustsFontSizeToFit>{item.label}</T>
          </Press>
        );
      })}
    </View>
  );
}
