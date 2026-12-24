/**
 * Fixing what was recorded wrong, during or after the match, apart from how
 * it is asked for: the overs with their balls, and what swapping the batters
 * or changing an over's bowler would do. Shared by the site's Fix a mistake
 * and the phone apps' (docs/scoring-corrections.md).
 */

import { deliveryLabelKind, isWicketFall } from "~/lib/cricket";
import type { TeamPlayer } from "~/lib/match-types";
import {
  battingAfterOut,
  overBowlerFixes,
  swapBattersFixes,
  withFixes,
} from "~/lib/scoring-correction";
import type { LoggedBall } from "./ball-correction";
import {
  previewChanges,
  type FigureChange,
  type PreviewRules,
} from "./correction-preview";

/** An innings to correct, in the switch at the top. */
export interface FixInnings {
  id: string;
  number: number;
  /** The batting side. */
  teamId: string;
  /** "1st innings · Lions". */
  label: string;
}

/** A side, with its squad (names and who may bat or bowl). */
export interface FixTeam {
  id: string;
  name: string;
  players: TeamPlayer[];
}

/**
 * Opens straight on one fix (Back closes it, as the screen behind already
 * shows the balls): a wicket given to the wrong batter, what can be fixed
 * on a ball, or who bowled an over (the Balls view's taps).
 */
export type FixStart =
  | {
      inningsId: string;
      ballId: string;
      /** "ends": the batters were at the wrong ends from this ball. */
      mode: "wrong_batter_out" | "ball" | "ends";
    }
  | { inningsId: string; over: number; mode: "bowler" };

/**
 * The ball behind a label of "This over"; null for what is logged between
 * balls. Counted from the end: started without a signal, a phone knows the
 * first ones by their label only, and it may show no more than the last six.
 */
export function ballBehind<T>(
  labels: readonly string[],
  balls: readonly T[],
  index: number,
): T | null {
  const label = labels[index];
  if (!label || deliveryLabelKind(label) === "event") return null;
  return balls.at(index - labels.length) ?? null;
}

/** This innings' deliveries by over, latest over first (no events). */
export function oversToCorrect(
  balls: LoggedBall[],
  inningsId: string,
): Array<{ over: number; balls: LoggedBall[] }> {
  const byOver = new Map<number, LoggedBall[]>();
  for (const b of balls) {
    if (b.innings_id !== inningsId) continue;
    // Retirements and runs awarded are logged between balls: undo them.
    if (!b.bowler_id || b.penalty_team_id) continue;
    if (b.extra_type === "penalty" || b.extra_type === "bonus") continue;
    const over = b.over_number ?? 0;
    byOver.set(over, [...(byOver.get(over) ?? []), b]);
  }
  return Array.from(byOver.entries())
    .sort(([a], [b]) => b - a)
    .map(([over, list]) => ({
      over,
      balls: list.sort((x, y) => (x.seq ?? 0) - (y.seq ?? 0)),
    }));
}

/** Every entry of one innings (events included), in `seq` order. */
export function inningsLog(balls: LoggedBall[], inningsId: string): LoggedBall[] {
  return balls
    .filter((b) => b.innings_id === inningsId)
    .sort(
      (x, y) =>
        (x.seq ?? 0) - (y.seq ?? 0) ||
        (x.over_number ?? 0) - (y.over_number ?? 0) ||
        (x.ball_number ?? 0) - (y.ball_number ?? 0),
    );
}

export const position = (b: { over_number?: number | null; ball_number?: number | null }) =>
  `${b.over_number ?? 0}.${b.ball_number ?? 1}`;

/** The runs an over's balls gave (events between balls aside). */
export function overRuns(balls: LoggedBall[]): number {
  return balls.reduce(
    (sum, b) => sum + (b.runs_scored ?? 0) + (b.extras ?? 0),
    0,
  );
}

/** How far a mix-up of the two batters went. */
export type Until = "over" | "wicket" | "innings";

/** What a correction would do, before it is saved. */
interface Plan {
  /** Null: not worked out on the phone (the server still checks it). */
  changes: FigureChange[] | null;
  /** It changes no ball. */
  nothing: boolean;
}

function untilBall(log: LoggedBall[], from: LoggedBall, until: Until) {
  const rest = log.slice(log.findIndex((b) => b.id === from.id));
  if (until === "innings") return null;
  if (until === "wicket") return rest.find((b) => isWicketFall(b)) ?? null;
  return rest.filter((b) => b.over_number === from.over_number).at(-1) ?? from;
}

/** Where a mix-up that began at `from` can have ended, the nearest first. */
export function swapUntils(
  log: LoggedBall[],
  from: LoggedBall,
): { until: Until; label: string; at: string | null }[] {
  const over = untilBall(log, from, "over");
  const wicket = untilBall(log, from, "wicket");
  return [
    ...(over && over.id !== from.id
      ? [{ until: "over" as const, label: "The end of this over", at: position(over) }]
      : []),
    ...(wicket
      ? [{ until: "wicket" as const, label: "The next wicket, including it", at: position(wicket) }]
      : []),
    { until: "innings", label: "The end of the innings", at: null },
  ];
}

/** The two batters of `from` change places on every ball until then. */
export function planSwap(
  rules: PreviewRules,
  /** The batting side. */
  teamId: string,
  /** The innings' whole log (`inningsLog`). */
  log: LoggedBall[],
  from: LoggedBall,
  until: Until,
): Plan & { toBallId: string | null; blocked: boolean } {
  const toBallId = untilBall(log, from, until)?.id ?? null;
  const fixes = swapBattersFixes(log, from.id, toBallId)?.fixes ?? [];
  const after = withFixes(log, fixes);
  const already = battingAfterOut(log);
  const { batsman_id: a, non_striker_id: b } = from;
  return {
    toBallId,
    nothing: fixes.length === 0,
    // It would leave a batter in after they were out.
    blocked: [...battingAfterOut(after)].some((k) => !already.has(k)),
    changes:
      a && b
        ? previewChanges(
            rules,
            { id: log[0]?.innings_id ?? "", team_id: teamId },
            log,
            after,
            [a, b],
          )
        : null,
  };
}

/** Who the scorecard has bowling this over. */
export const overBowlerOf = (log: LoggedBall[], over: number): string | null =>
  log.find((b) => b.over_number === over && b.bowler_id)?.bowler_id ?? null;

/** Every ball of the over moves to this bowler. */
export function planOverBowler(
  rules: PreviewRules,
  teamId: string,
  log: LoggedBall[],
  over: number,
  bowlerId: string,
): Plan {
  const fixes = overBowlerFixes(log, over, bowlerId)?.fixes ?? [];
  const from = overBowlerOf(log, over);
  return {
    nothing: fixes.length === 0,
    changes: previewChanges(
      rules,
      { id: log[0]?.innings_id ?? "", team_id: teamId },
      log,
      withFixes(log, fixes),
      from ? [from, bowlerId] : [bowlerId],
    ),
  };
}
