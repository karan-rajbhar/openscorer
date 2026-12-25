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
    // A finger needs 48; a scroller cuts off what is touched outside it, so the 3 above and below are inside.
    // As wide as the page under it, on a tablet too.
    <ScrollView ref={scroller} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ marginVertical: -3, width: "100%", maxWidth: 720, alignSelf: "center" }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingVertical: 3 }}>
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Press
            key={item.value}
            ink={on ? colors.onPrimary : colors.mutedText}
            hitSlop={{ top: 3, bottom: 3, left: 3, right: 3 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onLayout={({ nativeEvent: { layout: { x } } }) => {
              at.current.set(item.value, x);
              // Opened with one that is further along: that one in sight, at once.
              if (on) scroller.current?.scrollTo({ x: Math.max(0, x - 60), animated: false });
            }}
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
            ink={on ? colors.onPrimary : colors.foreground}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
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
