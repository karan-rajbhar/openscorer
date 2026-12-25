import { ChartColumn } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { PlayerLine } from "@/leaders/player-line";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Figures } from "@/ui/figures";
import { List, SectionTitle } from "@/ui/list";
import { OverChart, type Touched } from "@/ui/over-chart";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { alpha, useColors, type Colors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { BallEvent, Match } from "~/lib/match-types";
import { sidesOf, type Side } from "./match-figures";
import { HOW_RATED, ratingsOf, type Rating } from "./ratings";
import { Shots } from "./shots";

/** How the match went: who did most, the race, each over, where the runs came from, and what the balls brought. */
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

const CHARTS = [["lines", "The run race"], ["bars", "Runs in each over"]] as const;

/** `alone`: nothing else is on the tab, so it says when they will come. */
function Charts({ match, alone }: { match: Match; alone: boolean }) {
  const log = useMatchBallLogQuery(match.id);
  const sides = useMemo(() => sidesOf(match, log.data as BallEvent[] | undefined), [match, log.data]);
  // The first two innings race each other; a Test's others have their own figures below.
  // By hand: the compiler would make it anew at every over touched, and the charts with it.
  const race = useMemo(() => sides.slice(0, 2), [sides]);
  // Both may have been given up before a ball, and the third bowled.
  const raced = race.some((s) => s.overs.length > 0);
  const [touched, setTouched] = useState<Touched | null>(null);
  if (!sides.some((s) => s.overs.length > 0)) {
    if (log.isLoading) return <><Bone height={300} /><Bone height={300} /></>;
    if (log.isError) return <CouldNotLoad what="the charts" error={log.error} onRetry={() => void log.refetch()} />;
    return alone ? <Empty icon={ChartColumn} title="No balls to draw yet" note="The charts grow with every over." /> : null;
  }
  const overs = Math.max(match.overs_per_innings ?? 0, ...race.map((s) => s.overs.at(-1)?.overNumber ?? 0), 1);
  // Its only ball may have been taken back.
  const open = touched && race.some((s) => s.stories.has(touched.over)) ? touched : null;
  return (
    <>
      {raced && CHARTS.map(([kind, title]) => (
        // What is open at a chart lies over the card after it, too.
        <Card key={kind} style={{ padding: 16, gap: 12, zIndex: open?.on === kind ? 1 : 0 }}>
          <T v="strong">{title}</T>
          <Legend sides={race} />
          <OverChart kind={kind} sides={race} overs={overs} open={open} onOpen={setTouched} label={`${title}: ${race.map((s) => `${s.name} ${s.score}`).join(", ")}`} />
          <T v="tiny" c="muted">Touch an over to see what happened. Dots are wickets.</T>
        </Card>
      ))}
      <Shots match={match} log={log.data as BallEvent[] | undefined} />
      {sides.map((s) => <Balls key={s.key} side={s} />)}
    </>
  );
}

/** Each side's colour and score. */
function Legend({ sides }: { sides: Side[] }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      {sides.map((s, i) => (
        <View key={s.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: i ? colors.series2 : colors.series1 }} />
          <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{s.name}</T>
          <T v="label" figures>{s.score}</T>
        </View>
      ))}
    </View>
  );
}

const shade = (c: Colors): Record<Side["kinds"][number]["key"], string> => ({
  dot: alpha(c.mutedText, 0.25), one: alpha(c.mutedText, 0.45), two: alpha(c.mutedText, 0.7), more: c.mutedText, four: c.four, six: c.six, extra: c.extra, wicket: c.wicket,
});

/** How an innings went from phase to phase, and every ball of it by what it brought, as one bar. */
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
        {side.phases.length > 0 && (
          <View style={{ gap: 4 }}>
            {side.phases.map(({ label, score }) => (
              <View key={label} accessible accessibilityLabel={`${label}: ${score.replace("/", " for ")}`} style={{ flexDirection: "row", gap: 12 }}>
                <T v="small" c="muted" figures style={{ flex: 1 }}>{label}</T>
                <T v="label" figures>{score}</T>
              </View>
            ))}
          </View>
        )}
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
