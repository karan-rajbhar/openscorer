import { View } from "react-native";
import { Card } from "./card";
import { T } from "./text";

export type FigureRow = readonly [label: string, value: string | number];

/** Figures side by side, three to a line, each with its name below. */
export function Figures({ title, rows, big = false }: { title?: string; rows: readonly FigureRow[]; big?: boolean }) {
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      {title ? <T v="strong">{title}</T> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14 }}>
        {rows.map(([label, value]) => (
          <View key={label} style={{ width: big ? "25%" : "33.33%" }} accessible accessibilityLabel={`${label}: ${value}`}>
            <T v={big ? "heading" : "strong"} figures numberOfLines={1} adjustsFontSizeToFit>{value}</T>
            <T v="tiny" c="muted" numberOfLines={1}>{label}</T>
          </View>
        ))}
      </View>
    </Card>
  );
}
