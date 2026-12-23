import { ScrollView } from "react-native";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";

/** One season for the whole page; null: all time. Any number of them, sideways. */
export function SeasonPicker({ years, value, onChange }: { years: number[]; value: number | null; onChange: (year: number | null) => void }) {
  const colors = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel="Season" style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {[null, ...years].map((year) => {
        const on = year === value;
        return (
          <Press
            key={year ?? "all"}
            testID={`season-${year ?? "all"}`}
            hitSlop={6}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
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
