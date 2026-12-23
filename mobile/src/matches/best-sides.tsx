import { View } from "react-native";
import { Avatar, Crest } from "@/ui/avatar";
import { Card, Divider } from "@/ui/card";
import { go } from "@/ui/go";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { TOUCH, useColors } from "@/ui/theme";
import type { BestRow, BestSide } from "./best";

/** Each side and who did it for them. */
export function BestSides({ sides }: { sides: BestSide[] }) {
  return sides.map((s) => <Side key={s.team.id} side={s} />);
}

function Side({ side: { team, score, rows } }: { side: BestSide }) {
  const colors = useColors();
  return (
    <Card style={{ overflow: "hidden" }}>
      <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => go(`/teams/${team.id}`)} accessibilityLabel={[team.name, score?.replaceAll("/", " for ")].filter(Boolean).join(", ")}>
        <View style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.muted }}>
          <Crest name={team.name} short={team.short_name} url={team.logo_url} size={28} />
          <T v="strong" numberOfLines={2} style={{ flex: 1 }}>{team.name}</T>
          {score && <T v="heading" figures>{score}</T>}
        </View>
      </Press>
      {rows.map((r, i) => (
        <View key={r.by}>
          {i > 0 && <Divider inset={64} />}
          <Best row={r} />
        </View>
      ))}
    </Card>
  );
}

function Best({ row }: { row: BestRow }) {
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => go(`/players/${row.id}`)} accessibilityLabel={`${row.name}, ${row.spoken}`}>
      <View style={{ minHeight: TOUCH + 6, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
        <Avatar name={row.name} url={row.url} size={36} />
        <T v="body" numberOfLines={2} style={{ flex: 1 }}>{row.name}</T>
        <T v="heading" figures>{row.figure}</T>
        <T v="small" c="muted" figures style={{ minWidth: 52 }}>{row.under}</T>
      </View>
    </Press>
  );
}
