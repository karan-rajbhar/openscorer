"use client";

/**
 * The score bar without its look: what it says at every moment of a match
 * ({@link useBar}), and the parts of it that measure or move. A look draws
 * the rest.
 *
 * At the left end stands who bats, at the right one who bowls, the score
 * between them. Under the score is one line: what matters now ("Need 19 from
 * 8 balls"), which gives way to one other thing at a time and comes back.
 */

import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Match } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";
import { MotionPreferenceContext, motionAllowed } from "../motion";
import { bowlerNow, overSlotsLeft, thisOverBalls, type BatterNow, type BowlerNow, type OverBall } from "./derive";
import { ballsPerOverOf, inningsBreakOf, overlayPhaseOf, oversLimitOf, oversText, type OverlayPhase } from "./facts";
import { Fit } from "./fit";
import { INFO_TURN_MS, InfoTurnContext, infoNow, infoTurns, type InfoFact, type InfoNow, type InfoTurn } from "./info";
import { battingMarks, inningsMark, madeBy, resultForms, scoreText, teamMarks, withCodes, type MatchSide } from "./marks";
import { useCrease } from "./use-crease";

/** One thing said under the score. */
export interface BarLine {
  /** Stays the same while its figures change. */
  id: "now" | InfoTurn["id"];
  /** What matters now: it stands out. */
  strong: boolean;
  /** A sentence and its shorter forms, or null: {@link facts}. */
  text: string[] | null;
  /** Of a chase's sentence what it is made of: "Need" 19, "Balls" 8. */
  facts: InfoFact[];
}

export interface BarPlay {
  runs: number;
  wickets: number;
  /** "18.4", and how many there are; null without a limit. */
  overs: string;
  of: number | null;
  /** What the side that bats second is after. */
  target: number | null;
  /** Each in a row of their own for as long as they are in. */
  batters: readonly [BatterNow | null, BatterNow | null];
  /** The last batter bats on alone: one row, in the middle. */
  alone: boolean;
  bowler: BowlerNow | null;
  balls: OverBall[];
  toCome: number;
  powerplay: boolean;
  freeHit: boolean;
}

export interface Bar {
  phase: OverlayPhase;
  /** Who bats, or bats next; before and after the match team 1. */
  left: MatchSide;
  right: MatchSide;
  /** Null when no ball is in play: {@link facing}. */
  play: BarPlay | null;
  /** The two sides facing each other: what each made, and what stands between them. */
  facing: { left: string | null; right: string | null; middle: string[] } | null;
  line: BarLine | null;
}

/** What the bar says now. `sponsorLine`: a producer's short line, one of the turns. */
export function useBar({ state, match, sponsorLine }: { state: LiveMatchState; match: Match | null; sponsorLine: string | null }): Bar {
  const batters = useCrease(state, match);
  const phase = overlayPhaseOf(state);
  // Lunch or stumps: the score stands as it is.
  const inPlay = phase === "live" || (phase === "break" && !!state.play_break);
  const line = useBarLine(infoNow(state, match), infoTurns(state, match, sponsorLine), (text) => withCodes(state, text));
  if (inPlay) {
    const perOver = ballsPerOverOf(match);
    const balls = thisOverBalls(state);
    const { bat, bowl } = battingMarks(state);
    return {
      phase,
      left: bat,
      right: bowl,
      play: {
        runs: state.total_runs ?? 0,
        wickets: state.total_wickets ?? 0,
        overs: oversText(state.total_balls, perOver),
        of: oversLimitOf(state),
        target: state.target_runs ?? null,
        batters,
        alone: !!state.bats_alone,
        bowler: bowlerNow(state, perOver),
        balls,
        toCome: overSlotsLeft(balls, perOver),
        powerplay: !!state.powerplay,
        freeHit: !!state.free_hit,
      },
      facing: null,
      line,
    };
  }
  return { phase, play: null, line, ...facingOf(state, match, phase) };
}

function facingOf(state: LiveMatchState, match: Match | null, phase: OverlayPhase): Pick<Bar, "left" | "right" | "facing"> {
  const [one, two] = teamMarks(state);
  if (phase === "break") {
    const over = inningsBreakOf(state, match?.innings ?? []);
    const batted = over ? inningsMark(state, match, over.innings) : two;
    const next = batted.no === 1 ? two : one;
    return {
      left: next,
      right: batted,
      facing: {
        left: null,
        right: over && scoreText(over.innings.total_runs, over.innings.total_wickets),
        middle: over?.target ? needed(state, match, over.target) : ["Innings break"],
      },
    };
  }
  const made = (side: MatchSide) => (phase === "done" ? (madeBy(state, match, side)?.score ?? null) : null);
  return { left: one, right: two, facing: { left: made(one), right: made(two), middle: phase === "done" ? resultForms(state) : ["v"] } };
}

/** "Need 157 from 20 overs", for a super over "from 6 balls"; then without the overs. */
export function needed(state: LiveMatchState, match: Match | null, target: number): string[] {
  const limit = oversLimitOf(state);
  if (!limit) return [`Need ${target} to win`, `Need ${target}`];
  const from = limit === 1 ? `${ballsPerOverOf(match)} balls` : `${limit} overs`;
  return [`Need ${target} from ${from}`, `Need ${target}`];
}

/**
 * One thing at a time: what matters now, then one of the turns, then what
 * matters again. Where nothing presses the turns go round by themselves.
 */
export function useBarLine(
  now: InfoNow | null,
  turns: readonly InfoTurn[],
  forms: (text: string) => string[] = (text) => [text],
): BarLine | null {
  const held = useContext(InfoTurnContext);
  const [at, setAt] = useState<{ turn: InfoTurn["id"] | null; now: boolean }>({ turn: null, now: true });
  const latest = useRef({ now, turns });
  useEffect(() => {
    latest.current = { now, turns };
  });
  const many = held === null && turns.length + (now ? 1 : 0) > 1;
  useEffect(() => {
    if (!many) return;
    const timer = setInterval(
      () =>
        setAt((was) => {
          const { now, turns } = latest.current;
          if (now && !was.now) return { ...was, now: true };
          // Without anything that matters the first turn is already on.
          const last = turns.findIndex((t) => t.id === was.turn);
          const next = last < 0 && !now ? 1 : last + 1;
          return { turn: turns[next % turns.length]?.id ?? null, now: false };
        }),
      INFO_TURN_MS,
    );
    return () => clearInterval(timer);
  }, [many]);

  const strong: BarLine | null = now && { id: "now", strong: true, text: [now.text], facts: now.facts };
  const say = (turn: InfoTurn | undefined): BarLine | null => {
    if (!turn) return strong;
    const [first, ...more] = turn.facts;
    const sentence = first && !first.label && !more.length;
    return { id: turn.id, strong: false, text: sentence ? forms(first.value) : null, facts: sentence ? [] : turn.facts };
  };
  if (held !== null) {
    const all = [strong, ...turns.map(say)].filter((l) => l !== null);
    return all.length ? all[held % all.length]! : null;
  }
  if (strong && at.now) return strong;
  return say(turns.find((t) => t.id === at.turn) ?? turns[0]);
}

/** A sentence with its numbers set apart: "Need 19 from 8 balls". */
export const Numbers = ({ text, className }: { text: string; className?: string }) => (
  <>
    {text.split(/(\d+)/).map((part, i) =>
      i % 2 ? (
        <b key={i} className={className}>
          {part}
        </b>
      ) : (
        part
      ),
    )}
  </>
);

/**
 * Facts beside each other in one line, in the middle of it: as many as have
 * room, the most wanted first (the others wrap out of sight). One that has
 * the line to itself gets smaller where it is too long.
 */
export function LineFacts({
  facts,
  height,
  gap,
  max,
  min,
  labelClass,
  valueClass,
}: {
  facts: readonly InfoFact[];
  height: number;
  gap: number;
  /** Of a value's letters, px. */
  max: number;
  min: number;
  labelClass?: string;
  valueClass?: string;
}) {
  return (
    <span style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", width: "100%", height, columnGap: gap, overflow: "hidden" }}>
      {facts.map((f) => (
        <span key={f.label ?? f.value} style={{ display: "flex", alignItems: "center", height, maxWidth: "100%", columnGap: "0.35em", fontSize: max }}>
          {f.label && (
            <span className={labelClass} style={{ flexShrink: 0, whiteSpace: "nowrap" }}>
              {f.label}
            </span>
          )}
          <Value text={f.value} max={max} min={min} className={valueClass} />
        </span>
      ))}
    </span>
  );
}

/** As wide as it is, and where that is too wide as large as it fits. */
const Value = ({ text, max, min, className }: { text: string; max: number; min: number; className?: string }) => (
  <span style={{ display: "grid", minWidth: 0 }}>
    <span aria-hidden="true" className={className} style={{ gridArea: "1 / 1", visibility: "hidden", height: 0, overflow: "hidden", whiteSpace: "nowrap", fontSize: max }}>
      {text}
    </span>
    <Fit forms={text} max={max} min={min} className={className} style={{ gridArea: "1 / 1" }} />
  </span>
);

// ---- the balls of the over ------------------------------------------------------

/** What is written on a ball, three letters at the most: "4", "W", "wd", "nb4", "+5" (runs awarded). */
export function ballText({ token }: Pick<OverBall, "token">): string {
  if (token.startsWith("W")) return "W";
  const awarded = /^(?:p|bon)(\d+)$/.exec(token);
  if (awarded) return `+${awarded[1]}`;
  return token.replace(/^(wd|nb)\+(\d+)[a-z]*$/, "$1$2");
}

/**
 * How large the over's balls are drawn in `room` px: `size` for a plain over,
 * smaller for a long one, never under `least`. Of an over that is longer
 * still the last balls stay. `letter`: how wide a letter is, as part of the
 * ball's height.
 */
export function trayOf(
  balls: readonly OverBall[],
  toCome: number,
  { room, size: most, least, gap, letter }: { room: number; size: number; least: number; gap: number; letter: number },
): { shown: OverBall[]; size: number } {
  const wide = (list: readonly OverBall[], size: number) =>
    list.reduce((sum, b) => sum + Math.max(size, ballText(b).length * letter * size + 10) + gap, toCome * (size + gap) - gap);
  let shown = [...balls];
  let size = most;
  while (size > least && wide(shown, size) > room) size -= 1;
  while (shown.length > 1 && wide(shown, size) > room) shown = shown.slice(1);
  return { shown, size };
}

// ---- running text ---------------------------------------------------------------

/** Px a second: what can be read while it runs. */
const PACE = 130;

/** A text that runs through its line without an end, always at the same pace. (`data-deco`: at both ends of its line it is always cut.) */
export function Crawl({ text, className, style }: { text: string; className?: string; style?: CSSProperties }) {
  const { respectReducedMotion } = useContext(MotionPreferenceContext);
  const box = useRef<HTMLSpanElement>(null);
  const run = useRef<HTMLSpanElement>(null);
  const [times, setTimes] = useState(1);
  useLayoutEffect(() => {
    let moving: Animation | undefined;
    const measure = () => {
      const [line, belt] = [box.current, run.current];
      const width = (belt?.firstElementChild as HTMLElement | null)?.offsetWidth;
      if (!line || !belt || !width) return;
      setTimes(Math.ceil(line.clientWidth / width));
      moving?.cancel();
      if (!motionAllowed(respectReducedMotion)) return;
      // When the first has run out, the next one stands where it began.
      moving = belt.animate?.([{ transform: "translateX(0)" }, { transform: `translateX(-${width}px)` }], { duration: (width / PACE) * 1000, iterations: Infinity });
    };
    measure();
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      moving?.cancel();
      document.fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, [text, respectReducedMotion]);
  return (
    <span ref={box} data-deco="" className={className} style={{ display: "block", overflow: "hidden", whiteSpace: "nowrap", ...style }}>
      <span ref={run} style={{ display: "inline-flex" }}>
        {Array.from({ length: times + 1 }, (_, i) => (
          <span key={i} aria-hidden={i > 0} style={{ paddingRight: "4em" }}>
            {text}
          </span>
        ))}
      </span>
    </span>
  );
}

/** What was there before `now`, to stay under it until it has faded in: a sponsor's turn. */
export function useBefore<T extends { id: string }>(now: T): T | null {
  const [seen, setSeen] = useState<{ now: T; before: T | null }>({ now, before: null });
  if (seen.now.id !== now.id) setSeen({ now, before: seen.now });
  return seen.before;
}
