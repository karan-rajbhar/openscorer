import { useState } from "react";
import { View } from "react-native";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { allInnings, type ReportInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";

const NUM = { width: 34, textAlign: "right" } as const;
const WIDE = { width: 46, textAlign: "right" } as const;

/** One innings at a time, as on paper: batting, extras, bowling, wickets. */
export function Scorecard({ match }: { match: Match }) {
  const all = allInnings(match);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = all.find((i) => i.id === picked) ?? all.findLast((i) => i.inProgress) ?? all.at(-1);
  if (!shown) return <T c="muted" center>No innings yet.</T>;
  return (
    <View style={{ gap: 14 }}>
      {all.length > 1 && (
        <Segmented label="Innings" value={shown.id} onChange={setPicked} items={all.map((i) => ({ value: i.id, label: `${i.team.shortName || i.team.name} ${i.score}` }))} />
      )}
      <Innings inn={shown} />
    </View>
  );
}

function Innings({ inn }: { inn: ReportInnings }) {
  const colors = useColors();
  const line = { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, minHeight: 48, borderTopWidth: 1, borderTopColor: colors.border } as const;
  const head = { ...line, minHeight: 36, borderTopWidth: 0, backgroundColor: colors.muted } as const;
  const open = (id: string | null) => (id ? () => go(`/players/${id}`) : undefined);
  return (
    <>
      <Card style={{ overflow: "hidden" }}>
        <View style={{ padding: 16, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <T v="strong" style={{ flex: 1 }} numberOfLines={2}>{inn.team.name}</T>
          <T v="heading" figures>{inn.score}</T>
          <T v="small" c="muted" figures>{inn.overs} ov</T>
        </View>
        <View style={head}>
          <T v="tiny" c="muted" style={{ flex: 1 }}>Batter</T>
          <T v="tiny" c="muted" style={NUM}>R</T><T v="tiny" c="muted" style={NUM}>B</T><T v="tiny" c="muted" style={NUM}>4s</T><T v="tiny" c="muted" style={NUM}>6s</T><T v="tiny" c="muted" style={WIDE}>SR</T>
        </View>
        {inn.batters.map((b) => (
          <Press key={b.userId ?? b.name} onPress={open(b.userId)} disabled={!b.userId} accessibilityLabel={`${b.name}, ${b.runs} off ${b.balls}, ${b.dismissal}`}>
            <View style={{ ...line, paddingVertical: 8 }}>
              <View style={{ flex: 1 }}>
                <T v="label" numberOfLines={1}>{b.name}</T>
                <T v="tiny" c={b.notOut ? "success" : "muted"} numberOfLines={2}>{b.dismissal}</T>
              </View>
              <T v="strong" figures style={NUM}>{b.runs}</T><T v="small" figures style={NUM}>{b.balls}</T><T v="small" figures style={NUM}>{b.fours}</T><T v="small" figures style={NUM}>{b.sixes}</T><T v="small" c="muted" figures style={WIDE}>{b.strikeRate}</T>
            </View>
          </Press>
        ))}
        <View style={line}>
          <T v="label" style={{ flex: 1 }}>Extras</T>
          <T v="small" c="muted">{inn.extras.detail}</T>
          <T v="strong" figures style={NUM}>{inn.extras.total}</T>
        </View>
        {inn.didNotBat.length > 0 && (
          <View style={{ ...line, paddingVertical: 10 }}>
            <T v="small" c="muted" style={{ flex: 1 }}>Did not bat: {inn.didNotBat.join(", ")}</T>
          </View>
        )}
      </Card>
      <Card style={{ overflow: "hidden" }}>
        <View style={head}>
          <T v="tiny" c="muted" style={{ flex: 1 }}>Bowler</T>
          <T v="tiny" c="muted" style={WIDE}>O</T><T v="tiny" c="muted" style={NUM}>M</T><T v="tiny" c="muted" style={NUM}>R</T><T v="tiny" c="muted" style={NUM}>W</T><T v="tiny" c="muted" style={WIDE}>Econ</T>
        </View>
        {inn.bowlers.map((b) => (
          <Press key={b.userId ?? b.name} onPress={open(b.userId)} disabled={!b.userId} accessibilityLabel={`${b.name}, ${b.wickets} for ${b.runs} in ${b.overs} overs`}>
            <View style={line}>
              <T v="label" numberOfLines={1} style={{ flex: 1 }}>{b.name}</T>
              <T v="small" figures style={WIDE}>{b.overs}</T><T v="small" figures style={NUM}>{b.maidens}</T><T v="small" figures style={NUM}>{b.runs}</T><T v="strong" figures style={NUM}>{b.wickets}</T><T v="small" c="muted" figures style={WIDE}>{b.economy}</T>
            </View>
          </Press>
        ))}
      </Card>
      {inn.fallOfWickets.length > 0 && (
        <Card style={{ padding: 16, gap: 8 }}>
          <T v="strong">Fall of wickets</T>
          {inn.fallOfWickets.map((f) => (
            <View key={`${f.score}${f.over}`} style={{ flexDirection: "row", gap: 10 }}>
              <T v="label" figures style={{ width: 62 }}>{f.score}</T>
              <T v="small" numberOfLines={1} style={{ flex: 1 }}>{f.name}</T>
              <T v="small" c="muted" figures>{f.over} ov</T>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}
