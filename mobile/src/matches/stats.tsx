import { ChartColumn } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { PlayerLine } from "@/leaders/player-line";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Figures } from "@/ui/figures";
import { List, SectionTitle } from "@/ui/list";
import { OverChart } from "@/ui/over-chart";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { alpha, useColors, type Colors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { BallEvent, Match } from "~/lib/match-types";
import { readOver, sidesOf, type Side } from "./match-figures";
import { HOW_RATED, ratingsOf, type Rating } from "./ratings";

/** How the match went: who did most, the race, each over, and what the balls brought. */
export function Stats({ match }: { match: Match }) {
  const rated = useMemo(() => ratingsOf(match), [match]);
  return <><Ratings rated={rated} /><Charts match={match} alone={rated.length === 0} /></>;
}

/** Seen at once; the rest when asked for. */
const FIRST = 8;

/** Nothing until somebody has done something. */
function Ratings({ rated }: { rated: Rating[] }) {
  const { user } = useAuth();
  const [all, setAll] = useState(false);
  if (rated.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Player ratings" />
      <List>
        {rated.slice(0, all ? undefined : FIRST).map((r) => <PlayerLine key={r.id} userId={r.id} name={r.name} avatar={r.url} team={r.team} note={r.note} figure={r.figure} mine={r.id === user?.id} label={r.spoken} />)}
      </List>
      {!all && rated.length > FIRST ? <Button testID="all-ratings" wide look="ghost" label={`Show all ${rated.length}`} onPress={() => setAll(true)} /> : null}
      <T v="tiny" c="muted">{HOW_RATED}</T>
    </View>
  );
}

/** `alone`: nothing else is on the tab, so it says when they will come. */
function Charts({ match, alone }: { match: Match; alone: boolean }) {
  const log = useMatchBallLogQuery(match.id);
  const sides = useMemo(() => sidesOf(match, log.data as BallEvent[] | undefined), [match, log.data]);
  const [over, setOver] = useState<number | null>(null);
  if (!sides.some((s) => s.overs.length > 0)) {
    if (log.isLoading) return <><Bone height={300} /><Bone height={300} /></>;
    if (log.isError) return <CouldNotLoad what="the charts" error={log.error} onRetry={() => void log.refetch()} />;
    return alone ? <Empty icon={ChartColumn} title="No balls to draw yet" note="The charts grow with every over." /> : null;
  }
  // The first two innings race each other; a Test's others have their own figures below.
  const race = sides.slice(0, 2);
  const overs = Math.max(match.overs_per_innings ?? 0, ...race.map((s) => s.overs.at(-1)?.overNumber ?? 0), 1);
  return (
    <>
      <Card style={{ padding: 16, gap: 12 }}>
        <T v="strong">The run race</T>
        <Legend sides={race} over={over} of={(s, o) => { const p = readOver(s, o); return p ? `${p.cumulativeRuns}/${p.cumulativeWickets}` : "–"; }} />
        <OverChart
          kind="lines" overs={overs} over={over} onOver={setOver}
          label={`Runs over by over: ${race.map((s) => `${s.name} ${s.score}`).join(", ")}`}
          series={race.map((s) => ({ key: s.key, label: s.short, points: s.overs.map((o) => ({ over: o.overNumber, value: o.cumulativeRuns, wickets: o.wickets })) }))}
        />
        <T v="tiny" c="muted">Dots are wickets. Slide along a chart to read an over; tap it again for the whole innings.</T>
      </Card>
      <Card style={{ padding: 16, gap: 12 }}>
        <T v="strong">Runs in each over</T>
        <Legend sides={race} over={over} of={(s, o) => { const p = readOver(s, o); return p ? `${p.runs}${p.wickets ? `, ${p.wickets} out` : ""}` : "–"; }} />
        <OverChart
          kind="bars" overs={overs} over={over} onOver={setOver}
          label={`Runs in each over: ${race.map((s) => s.name).join(" and ")}`}
          series={race.map((s) => ({ key: s.key, label: s.short, points: s.overs.map((o) => ({ over: o.overNumber, value: o.runs, wickets: o.wickets })) }))}
        />
      </Card>
      {sides.map((s) => <Balls key={s.key} side={s} />)}
    </>
  );
}

/** Each side's colour and score, or what it had at the over under the finger. */
function Legend({ sides, over, of }: { sides: Side[]; over: number | null; of: (side: Side, over: number) => string }) {
  const colors = useColors();
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
      {sides.map((s, i) => (
        <View key={s.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: i ? colors.series2 : colors.series1 }} />
          <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{s.name}</T>
          <T v="label" figures>{over ? of(s, over) : s.score}</T>
        </View>
      ))}
      <T v="tiny" c="muted" figures>{over ? `Over ${over}` : "Whole innings"}</T>
    </View>
  );
}

const shade = (c: Colors): Record<Side["kinds"][number]["key"], string> => ({
  dot: alpha(c.mutedText, 0.25), one: alpha(c.mutedText, 0.45), two: alpha(c.mutedText, 0.7), more: c.mutedText, four: c.four, six: c.six, extra: c.extra, wicket: c.wicket,
});

/** Every ball of an innings by what it brought, as one bar. */
function Balls({ side }: { side: Side }) {
  const colors = useColors();
  const paint = shade(colors);
  if (side.kinds.length === 0) return null;
  return (
    <View style={{ gap: 14 }}>
      <Card style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
          <T v="strong" numberOfLines={1} style={{ flex: 1 }}>{side.name}</T>
          <T v="strong" figures>{side.score}</T>
        </View>
        <View accessible accessibilityLabel={side.kinds.map((k) => `${k.label}: ${k.count}`).join(", ")} style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden", gap: 2 }}>
            {side.kinds.map((k) => <View key={k.key} style={{ flex: k.count, backgroundColor: paint[k.key] }} />)}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 }}>
            {side.kinds.map((k) => (
              <View key={k.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: paint[k.key] }} />
                <T v="small" c="muted">{k.label}</T>
                <T v="label" figures>{k.count}</T>
              </View>
            ))}
          </View>
        </View>
      </Card>
      <Figures rows={side.figures} />
    </View>
  );
}
