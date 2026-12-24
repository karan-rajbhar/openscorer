import { CircleDot } from "lucide-react-native";
import { memo, startTransition, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from "react";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ball } from "@/ui/ball";
import { Card, Divider } from "@/ui/card";
import { Press } from "@/ui/press";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { alpha, radius, useColors, type Colors } from "@/ui/theme";
import { chosenBalls, feedOf, inningsChoices, type FeedBall, type FeedFilter, type FeedOver } from "~/lib/ball-feed";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { BallEvent, Match } from "~/lib/match-types";
import { InningsTabs } from "./innings-tabs";
import { isLive } from "./match-words";

type Place = RefObject<ComponentRef<typeof View> | null>;

/** Every ball in words, the latest on top, as live commentary reads. */
export function Balls({ match }: { match: Match }) {
  const log = useMatchBallLogQuery(match.id);
  const list = useRef<ComponentRef<typeof View>>(null);
  const balls = useSteady(log.data, list) as BallEvent[] | undefined;
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState<FeedFilter>("all");
  // The innings being played: the last with a ball in it, not the one that waits at a break.
  const begun = match.innings?.filter((i) => balls?.some((b) => b.innings_id === i.id)).sort((a, b) => a.innings_number - b.innings_number) ?? [];
  const inn = match.innings?.find((i) => i.id === picked) ?? begun.at(-1);
  const feed = useMemo(() => (inn && balls ? feedOf(match, inn, balls) : []), [match, inn, balls]);

  if (log.isLoading) return <><Bone height={52} /><Bone height={250} round={radius.lg} /><Bone height={250} round={radius.lg} /></>;
  if (log.error && !log.data) return <CouldNotLoad what="the balls" error={log.error} onRetry={() => void log.refetch()} />;
  if (!inn) return <Empty icon={CircleDot} title="No balls yet" note={isLive(match) ? "Each one comes here as it is bowled." : "This match was not scored ball by ball."} />;
  return (
    <View style={{ gap: 12 }}>
      <InningsTabs items={inningsChoices(match)} value={inn.id} onChange={setPicked} />
      <Filter value={filter} onChange={setFilter} />
      <View ref={list} collapsable={false}>
        {feed.length === 0 ? <T c="muted" center style={{ paddingVertical: 24 }}>{inn.total_balls > 0 ? "This innings was not scored ball by ball." : "No balls yet."}</T>
          : filter === "all" ? <Overs key={inn.id} feed={feed} list={list} />
          : <Chosen key={`${inn.id}${filter}`} balls={chosenBalls(feed, filter)} none={filter === "wickets" ? "No wickets in this innings." : "No fours or sixes in this innings."} list={list} />}
      </View>
    </View>
  );
}

/**
 * The balls as they were while somebody reads further down: a new one on top
 * would push the line away from under their eyes. It comes in when the top of
 * the list is in sight again.
 */
function useSteady<D>(latest: D, list: Place): D {
  const [held, setHeld] = useState(latest);
  const shown = held ?? latest;
  const inset = useSafeAreaInsets();
  // Below the phone's own bar and most of the tabs that stay.
  const top = inset.top + 60;
  useEffect(() => {
    if (held === latest) return;
    const look = () => {
      if (!list.current) setHeld(latest);
      else list.current.measureInWindow((_x, y) => { if (y > top) setHeld(latest); });
    };
    const soon = setTimeout(look, 0);
    const again = setInterval(look, 400);
    return () => {
      clearTimeout(soon);
      clearInterval(again);
    };
  }, [held, latest, list, top]);
  return shown;
}

/**
 * How many of `total` to draw: the first at once, more whenever the end is
 * less than two screens away. The page scrolls as a whole, so the list looks
 * for itself. Drawn aside, so that a tap goes first.
 */
function useSteps(total: number, first: number, list: Place): number {
  const { height } = useWindowDimensions();
  const [drawn, setDrawn] = useState(first);
  useEffect(() => {
    if (drawn >= total) return;
    const look = setInterval(() => {
      list.current?.measureInWindow((_x, y, _w, h) => {
        if (y + h < height * 3) startTransition(() => setDrawn(drawn + first));
      });
    }, 120);
    return () => clearInterval(look);
  }, [drawn, total, first, height, list]);
  return drawn;
}

const FILTERS: readonly [FeedFilter, string][] = [["all", "All"], ["boundaries", "4s and 6s"], ["wickets", "Wickets"]];

function Filter({ value, onChange }: { value: FeedFilter; onChange: (value: FeedFilter) => void }) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Which balls" style={{ flexDirection: "row", gap: 8 }}>
      {FILTERS.map(([v, label]) => {
        const on = v === value;
        return (
          <Press
            key={v}
            testID={`balls-${v}`}
            feel="tick"
            ink={on ? colors.onPrimary : undefined}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={label}
            hitSlop={{ top: 7, bottom: 7 }}
            onPress={() => onChange(v)}
            style={{ minHeight: 34, justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1, borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : colors.card }}
          >
            <T v="label" c={on ? "onPrimary" : "foreground"}>{label}</T>
          </Press>
        );
      })}
    </View>
  );
}

/** Three overs fill the screen; the rest follows the finger. */
function Overs({ feed, list }: { feed: FeedOver[]; list: Place }) {
  const drawn = useSteps(feed.length, 4, list);
  return (
    <View style={{ gap: 12 }}>
      {feed.slice(0, drawn).map((over) => <Over key={over.over} over={over} />)}
      {drawn < feed.length && <Bone height={250} round={radius.lg} />}
    </View>
  );
}

/** The wickets of an innings, or its fours and sixes, each with the score after it. */
function Chosen({ balls, none, list }: { balls: FeedBall[]; none: string; list: Place }) {
  const drawn = useSteps(balls.length, 24, list);
  if (balls.length === 0) return <T c="muted" center style={{ paddingVertical: 24 }}>{none}</T>;
  return (
    <Card style={{ overflow: "hidden" }}>
      {balls.slice(0, drawn).map((ball, i) => (
        <View key={ball.id}>
          {i > 0 && <Divider />}
          <Line ball={ball} scored />
        </View>
      ))}
    </Card>
  );
}

/** An over: what it brought and where it left the score, then its balls. Drawn again only when something in it changed. */
const Over = memo(function Over({ over }: { over: FeedOver }) {
  const colors = useColors();
  return (
    <Card style={{ overflow: "hidden" }}>
      <View accessible accessibilityRole="header" accessibilityLabel={over.spoken} style={{ gap: 3, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: colors.muted }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10 }}>
          <T v="strong">Over {over.over}</T>
          <T v="small" c="muted" figures style={{ flex: 1 }}>{over.sum}</T>
          {over.score && <T v="heading" figures>{over.score}</T>}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T v="small" c="muted" figures numberOfLines={2} style={{ flex: 1 }}>{over.bowlers}</T>
          {/* Read from left to right, as they were bowled. */}
          <View style={{ flexDirection: "row-reverse", gap: 4 }}>
            {over.balls.map((b) => <View key={b.id} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dotOf(b, colors) }} />)}
          </View>
        </View>
      </View>
      {over.balls.map((ball) => <Line key={ball.id} ball={ball} />)}
    </Card>
  );
}, (a, b) => sameOver(a.over, b.over));

const sameOver = (a: FeedOver, b: FeedOver): boolean =>
  a === b || (a.spoken === b.spoken && a.balls.length === b.balls.length && a.balls.every((ball, i) => ball.id === b.balls[i]!.id && ball.spoken === b.balls[i]!.spoken));

const dotOf = ({ kind }: FeedBall, colors: Colors): string => (kind === "dot" ? colors.input : kind === "run" ? colors.mutedText : colors[kind]);

/** One ball: where, what it was, who to whom, and what came of it. */
function Line({ ball, scored = false }: { ball: FeedBall; scored?: boolean }) {
  const colors = useColors();
  const { kind, wicket } = ball;
  const tone = { color: wicket ? colors.danger : kind === "four" ? colors.four : kind === "six" ? colors.six : colors.foreground };
  const score = wicket || scored ? ball.score : null;
  return (
    <View
      accessible
      accessibilityLabel={ball.spoken}
      style={{ flexDirection: "row", gap: 8, minHeight: 42, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: wicket ? alpha(colors.wicket, 0.1) : undefined }}
    >
      <T v="tiny" c="muted" figures maxFontSizeMultiplier={1.2} style={{ width: 34, lineHeight: 24 }}>{ball.place}</T>
      <View style={{ width: 34, alignItems: "center" }}><Ball kind={kind} label={ball.label} size={24} /></View>
      <View style={{ flex: 1, minWidth: 0, justifyContent: "center", minHeight: 24 }}>
        {wicket && ball.who ? <T v="small" c="muted">{ball.who}</T> : null}
        <T v="small" c="muted">
          {!wicket && ball.who ? `${ball.who}, ` : null}
          <T v="label" style={tone}>{!wicket && ball.who ? within(ball.said) : ball.said}</T>
        </T>
        {ball.left ? <T v="small" figures>{ball.left}</T> : null}
        {ball.reached ? <T v="small" figures>{ball.reached}</T> : null}
        {ball.note ? <T v="small" c="muted">{ball.note}</T> : null}
      </View>
      {score ? <T v="strong" figures style={{ lineHeight: 24 }}>{score}</T> : null}
    </View>
  );
}

/** "... to A Mehta, no run": the words go on after a comma. */
const within = (said: string): string => said.charAt(0).toLowerCase() + said.slice(1);
