/**
 * The score a scoring action was entered against: the current innings and
 * its legal balls, runs and wickets as the scorer's screen showed them.
 *
 * Two phones can score one match. A phone that loses signal keeps its
 * deliveries queued, still showing the score from before; meanwhile the
 * other phone scores those same deliveries. Without a check, the queued
 * deliveries were applied on top when the signal came back: recorded twice
 * when the batters happened to match, refused as "batsmen out of sync"
 * when they did not. Every action the scoring screen sends carries this
 * basis, and the engine refuses one whose basis is no longer the score
 * (`scored_elsewhere`), so the phone re-reads instead.
 *
 * Every delivery moves the basis (a legal ball adds a ball, a wide or a
 * no-ball at least a run), so a ball scored elsewhere always shows; an
 * undo there moves it back. A change of the crease or the bowler leaves it
 * as it was: the engine's own crease / bowler checks catch those.
 *
 * Behind something the phone cannot work out (runs to the fielding side, an
 * innings ended by hand) it knows the innings and its balls only, and those
 * are checked alone.
 */

export interface ScoreBasis {
  /** `innings_number` of the current innings. */
  innings: number;
  /** Its legal balls (`total_balls`). */
  balls: number;
  /** Absent, with `wickets`: the phone counts its own balls, no more. */
  runs?: number;
  wickets?: number;
}

/** What an innings document (or a screen's copy of one) holds of it. */
export interface BasisInnings {
  innings_number?: number | null;
  total_balls?: number | null;
  total_runs?: number | null;
  total_wickets?: number | null;
}

/** The basis of `innings`, the current innings (null: none). */
export function scoreBasisOf(
  innings: BasisInnings | null | undefined,
): ScoreBasis | null {
  if (!innings || typeof innings.innings_number !== "number") return null;
  return {
    innings: innings.innings_number,
    balls: innings.total_balls ?? 0,
    runs: innings.total_runs ?? 0,
    wickets: innings.total_wickets ?? 0,
  };
}

/** Whether `now` is the score `basis` names, as far as it names it. */
export function sameScoreBasis(basis: ScoreBasis, now: ScoreBasis): boolean {
  return (
    basis.innings === now.innings &&
    basis.balls === now.balls &&
    (basis.runs === undefined ||
      (basis.runs === now.runs && basis.wickets === now.wickets))
  );
}

/**
 * Whether an action entered against `basis` may be taken at the score `now`.
 * With the balls alone: unless there are more of them by now, from another
 * phone. Fewer are the phone's own, one refused before this action.
 */
export function fitsScore(basis: ScoreBasis, now: ScoreBasis): boolean {
  return basis.runs === undefined
    ? basis.innings === now.innings && basis.balls >= now.balls
    : sameScoreBasis(basis, now);
}

const count = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;

/** A basis from untrusted input (an rpc argument); null when not one. */
export function parseScoreBasis(value: unknown): ScoreBasis | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!count(v.innings) || !count(v.balls)) return null;
  const counted = { innings: v.innings, balls: v.balls };
  if (v.runs === undefined && v.wickets === undefined) return counted;
  if (!count(v.runs) || !count(v.wickets)) return null;
  return { ...counted, runs: v.runs, wickets: v.wickets };
}
