import { useEffect, useRef, type ComponentRef } from "react";
import { ScrollView } from "react-native";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";

/** One season for the whole page; null: all time. Any number of them, sideways. */
export function SeasonPicker({ years, value, onChange }: { years: number[]; value: number | null; onChange: (year: number | null) => void }) {
  const colors = useColors();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const at = useRef(new Map<number | null, number>());
  // Chosen in a table further down, it may be one that is out of sight here.
  useEffect(() => {
    const x = at.current.get(value);
    if (x !== undefined) scroller.current?.scrollTo({ x: Math.max(0, x - 60), animated: true });
  }, [value]);
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel="Season"
      // A scroller cuts off what is touched outside it: the 6 above and below are inside.
      style={{ marginHorizontal: -16, marginVertical: -6, flexGrow: 0 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 6 }}
    >
      {[null, ...years].map((year) => {
        const on = year === value;
        return (
          <Press
            key={year ?? "all"}
            testID={`season-${year ?? "all"}`}
            ink={on ? colors.onSoft : colors.mutedText}
            feel={on ? null : "tick"}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onLayout={(e) => at.current.set(year, e.nativeEvent.layout.x)}
            onPress={() => onChange(year)}
            style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1, borderColor: on ? colors.soft : colors.input, backgroundColor: on ? colors.soft : "transparent" }}
          >
            <T v="label" c={on ? "onSoft" : "muted"} figures>{year ?? "All time"}</T>
          </Press>
        );
      })}
    </ScrollView>
  );
}
