import { View } from "react-native";
import { LabelBall, OverStrip } from "@/ui/ball";
import { Card, Divider } from "@/ui/card";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import { inningsBestOf } from "~/lib/innings-best";
import type { BallEvent, Match } from "~/lib/match-types";
import { BestCard, EarlierCard } from "./best-card";
import { Batters, Bowlers, ToPlayer, useLines } from "./innings-table";
import { earlierOf, liveFiguresOf, waitingFor, type LiveFact, type LiveFigures, type Waiting } from "./live-figures";
import { bpoOf, inningsInPlayOf } from "./match-words";

/** A match being played: who is in, who bowls, the last overs and what it takes, or at a break what comes; then what went before. */
export function LiveNow({ match, onInnings }: { match: Match; onInnings: (id: string) => void }) {
  const log = useMatchBallLogQuery(match.id);
  const waiting = waitingFor(match);
  const now = waiting ? null : liveFiguresOf(match, log.data as BallEvent[] | undefined);
  const all = inningsBestOf(match);
  const best = all.find((b) => b.inn.id === inningsInPlayOf(match)?.id);
  const earlier = now && earlierOf(best, now);
  return (
    <>
      {waiting && <Next of={waiting} />}
      {now && <Middle now={now} perOver={bpoOf(match)} loading={log.isLoading} />}
      {now && <Course now={now} />}
      {best && earlier && <EarlierCard team={best.team} {...earlier} onFull={() => onInnings(best.inn.id)} />}
      {all.filter((b) => !b.inn.inProgress).map((b) => <BestCard key={b.inn.id} match={match} best={b} onFull={() => onInnings(b.inn.id)} />)}
    </>
  );
}

function Next({ of: { title, line, note } }: { of: Waiting }) {
  return (
    <Card style={{ padding: 18, gap: 4 }}>
      <T v="label" c="link">{title}</T>
      <T v="title" style={{ fontSize: 22, lineHeight: 28 }}>{line}</T>
      {note ? <T c="muted">{note}</T> : null}
    </Card>
  );
}

/** The two batters, the two bowlers, and the balls of the last overs. */
function Middle({ now: { batters, bowlers, over, before }, perOver, loading }: { now: LiveFigures; perOver: number; loading: boolean }) {
  const { line } = useLines();
  if (batters.length === 0 && bowlers.length === 0 && !over) return null;
  return (
    <Card style={{ overflow: "hidden" }}>
      <Batters rows={batters} />
      <Bowlers rows={bowlers} />
      {over ? (
        <View style={{ ...line, flexDirection: "column", alignItems: "stretch", gap: 8, paddingTop: 10, paddingBottom: 12 }}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <T v="label" style={{ flex: 1 }}>{over.title}</T>
            <T v="small" c="muted" figures>{over.sum}</T>
          </View>
          <OverStrip title={over.title} balls={over.labels} perOver={perOver} />
        </View>
      ) : loading && <View style={{ ...line, paddingVertical: 12 }}><Bone height={64} /></View>}
      {before.map((o) => (
        <View key={o.over} accessible accessibilityLabel={o.spoken} style={{ ...line, minHeight: 38, gap: 10, paddingVertical: 6 }}>
          <T v="small" c="muted" figures style={{ minWidth: 52 }}>Over {o.over}</T>
          <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            {o.labels.map((label, i) => <LabelBall key={i} label={label} size={24} />)}
          </View>
          <T v="label" figures>{o.runs}</T>
        </View>
      ))}
    </Card>
  );
}

/** How it goes: the rates, who is likelier to win, the two together, the last overs and the last wicket. */
function Course({ now: { rates, chance, facts } }: { now: LiveFigures }) {
  if (rates.length + facts.length === 0) return null;
  return (
    <Card style={{ overflow: "hidden" }}>
      {rates.length > 0 && (
        <View style={{ padding: 16, gap: 14 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 10 }}>
            {rates.map(([label, value]) => (
              <View key={label} accessible accessibilityLabel={`${label} ${value}`}>
                <T v="heading" figures>{value}</T>
                <T v="small" c="muted">{label}</T>
              </View>
            ))}
          </View>
          {chance && <Chance chance={chance} />}
        </View>
      )}
      {facts.map((f, i) => <Fact key={f.label} fact={f} first={i === 0 && rates.length === 0} />)}
    </Card>
  );
}

function Fact({ fact: { label, value, under, id, spoken }, first }: { fact: LiveFact; first: boolean }) {
  return (
    <>
      {!first && <Divider />}
      <ToPlayer id={id} said={spoken}>
        <View style={{ gap: 2, paddingHorizontal: 16, paddingVertical: 11 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
            <T v="small" c="muted">{label}</T>
            <T v="label" figures style={{ flex: 1, textAlign: "right" }}>{value}</T>
          </View>
          {under && <T v="small" figures>{under}</T>}
        </View>
      </ToPlayer>
    </>
  );
}

function Chance({ chance: { sides, spoken } }: { chance: NonNullable<LiveFigures["chance"]> }) {
  const colors = useColors();
  const paint = [colors.brand, colors.input];
  return (
    <View accessible accessibilityLabel={spoken} style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", gap: 2 }}>
        {sides.map((s, i) => <View key={i} style={{ flex: s.percent, backgroundColor: paint[i] }} />)}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <T v="small" figures numberOfLines={1} style={{ flexShrink: 1 }}>{sides[0]!.name} {sides[0]!.percent}%</T>
        <T v="small" c="muted">Estimate</T>
        <T v="small" figures numberOfLines={1} style={{ flexShrink: 1 }}>{sides[1]!.percent}% {sides[1]!.name}</T>
      </View>
    </View>
  );
}
