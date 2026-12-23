import { CircleDot } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { OverStrip } from "@/ui/ball";
import { Bat } from "@/ui/bat";
import { Card, Divider } from "@/ui/card";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { alpha, TOUCH, useColors } from "@/ui/theme";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { BallEvent, Match } from "~/lib/match-types";
import { bestOf } from "./best";
import { BestSides } from "./best-sides";
import { liveFiguresOf, waitingFor, type LiveFigures, type Waiting } from "./live-figures";
import { bpoOf } from "./match-words";

/** The play itself: who is in, who bowls, this over, and what it takes. At a break: what comes, and who stood out so far. */
export function LiveNow({ match }: { match: Match }) {
  const log = useMatchBallLogQuery(match.id).data as BallEvent[] | undefined;
  const waiting = waitingFor(match);
  const now = waiting ? null : liveFiguresOf(match, log);
  if (now) return <><Middle now={now} perOver={bpoOf(match)} /><Course now={now} /></>;
  return <>{waiting && <Next of={waiting} />}<BestSides sides={bestOf(match)} /></>;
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

/** The two batters, the bowler, and the balls of the over. */
function Middle({ now: { batters, bowler, over }, perOver }: { now: LiveFigures; perOver: number }) {
  const colors = useColors();
  if (batters.length === 0 && !bowler && !over) return null;
  return (
    <Card style={{ overflow: "hidden" }}>
      {batters.map((b) => (
        <Person key={b.id} id={b.id} name={b.name} more={b.more} spoken={b.spoken} strong={b.facing} icon={<Bat color={b.facing ? colors.link : alpha(colors.mutedText, 0.35)} />}>
          <T v="heading" figures>{b.runs}</T>
          <T v="small" c="muted" figures>({b.balls})</T>
        </Person>
      ))}
      {bowler && (
        <>
          <Divider />
          <Person id={bowler.id} name={bowler.name} more={bowler.more} spoken={bowler.spoken} icon={<CircleDot size={18} color={colors.mutedText} />}>
            <T v="heading" figures>{bowler.figures}</T>
          </Person>
        </>
      )}
      {over && (
        <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 14 }}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <T v="small" c="muted" style={{ flex: 1 }}>{over.title}</T>
            <T v="small" c="muted" figures>{over.sum}</T>
          </View>
          <OverStrip title={over.title} balls={over.labels} perOver={perOver} />
        </View>
      )}
    </Card>
  );
}

/** One line of what matters and a quiet one; it leads to the player. */
function Person({ id, name, more, spoken, strong = false, icon, children }: { id: string; name: string; more: string; spoken: string; strong?: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <Press onPress={() => go(`/players/${id}`)} accessibilityLabel={spoken}>
      <View style={{ minHeight: TOUCH + 4, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 7 }}>
        {icon}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v={strong ? "strong" : "body"} numberOfLines={2}>{name}</T>
          <T v="small" c="muted" figures>{more}</T>
        </View>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>{children}</View>
      </View>
    </Press>
  );
}

/** How it goes: the rates, who is likelier to win, and the wicket that fell last. */
function Course({ now: { rates, chance, lastWicket } }: { now: LiveFigures }) {
  if (rates.length === 0 && !lastWicket) return null;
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
      {lastWicket && (
        <>
          {rates.length > 0 && <Divider />}
          <Press onPress={() => go(`/players/${lastWicket.id}`)} accessibilityLabel={lastWicket.spoken}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="small" c="muted">Last wicket</T>
                <T v="label" figures numberOfLines={2}>{lastWicket.name}</T>
                <T v="small" c="muted" numberOfLines={2}>{lastWicket.how}</T>
              </View>
              <T v="heading" figures>{lastWicket.score}</T>
            </View>
          </Press>
        </>
      )}
    </Card>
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
