import type { ReactNode } from "react";
import { View } from "react-native";
import { Card } from "./card";
import { T } from "./text";

/** A club, team, player or tournament in a list. */
export function EntityCard({ title, note, lead, end, onPress }: { title: string; note?: string | null; lead?: ReactNode; end?: ReactNode; onPress: () => void }) {
  return (
    <Card onPress={onPress} label={[title, note].filter(Boolean).join(", ")} style={{ padding: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {lead}
        <View style={{ flex: 1, gap: 2 }}>
          <T v="strong" numberOfLines={2}>{title}</T>
          {note ? <T v="small" c="muted" numberOfLines={1}>{note}</T> : null}
        </View>
        {end}
      </View>
    </Card>
  );
}

/** The top of a page about one of them. */
export function EntityHead({ title, note, lead, children }: { title: string; note?: string | null; lead: ReactNode; children?: ReactNode }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        {lead}
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title" accessibilityRole="header" numberOfLines={3}>{title}</T>
          {note ? <T v="small" c="muted">{note}</T> : null}
        </View>
      </View>
      {children}
    </View>
  );
}
