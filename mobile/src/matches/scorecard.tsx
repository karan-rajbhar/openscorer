import { useState } from "react";
import { View } from "react-native";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { Segmented } from "@/ui/tabs";
import { Num } from "@/ui/num";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { allInnings, type ReportInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";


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
          <Num v="tiny" c="muted">R</Num><Num v="tiny" c="muted">B</Num><Num v="tiny" c="muted">4s</Num><Num v="tiny" c="muted">6s</Num><Num w={46} v="tiny" c="muted">SR</Num>
        </View>
        {inn.batters.map((b) => (
          <Press key={b.userId ?? b.name} onPress={open(b.userId)} disabled={!b.userId} accessibilityLabel={`${b.name}, ${b.runs} off ${b.balls}, ${b.dismissal}`}>
            <View style={{ ...line, paddingVertical: 8 }}>
              <View style={{ flex: 1 }}>
                <T v="label" numberOfLines={2}>{b.name}</T>
                <T v="tiny" c={b.notOut ? "success" : "muted"} numberOfLines={2}>{b.dismissal}</T>
              </View>
              <Num v="strong">{b.runs}</Num><Num v="small">{b.balls}</Num><Num v="small">{b.fours}</Num><Num v="small">{b.sixes}</Num><Num w={46} v="small" c="muted">{b.strikeRate}</Num>
            </View>
          </Press>
        ))}
        <View style={line}>
          <T v="label" style={{ flex: 1 }}>Extras</T>
          <T v="small" c="muted">{inn.extras.detail}</T>
          <Num v="strong">{inn.extras.total}</Num>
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
          <Num w={46} v="tiny" c="muted">O</Num><Num v="tiny" c="muted">M</Num><Num v="tiny" c="muted">R</Num><Num v="tiny" c="muted">W</Num><Num w={46} v="tiny" c="muted">Econ</Num>
        </View>
        {inn.bowlers.map((b) => (
          <Press key={b.userId ?? b.name} onPress={open(b.userId)} disabled={!b.userId} accessibilityLabel={`${b.name}, ${b.wickets} for ${b.runs} in ${b.overs} overs`}>
            <View style={line}>
              <T v="label" numberOfLines={2} style={{ flex: 1 }}>{b.name}</T>
              <Num w={46} v="small">{b.overs}</Num><Num v="small">{b.maidens}</Num><Num v="small">{b.runs}</Num><Num v="strong">{b.wickets}</Num><Num w={46} v="small" c="muted">{b.economy}</Num>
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
