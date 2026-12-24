/**
 * The documents just before the match's last ball, worked out from those
 * after it: the mirror of `ballDocsAfter`, for an undo the scoring screen
 * shows at once (`entryFromDocs` in `~/lib/scoring-undo`).
 *
 * The engine's undo recomputes the innings from its log without the ball,
 * at the crease and with the bowler the ball was bowled with. The phone has
 * the last overs only: they are replayed with the ball and without it, by
 * the same recompute, and the difference is taken off the innings' figures.
 */

import {
  ballLogOf,
  ballsPerOverOf,
  battingRowsOf,
  bowlingRowsOf,
  lastBallOf,
  lastOverBowlerOf,
  partnershipRowsOf,
  type OversRow,
} from "../scorecard";
import type { BallByBallRow, InningsRow, MatchesRow } from "../types";
import { canApplyIncrementally, hasBattedIn } from "./ball-docs";
import {
  addToStand,
  batterCreditOf,
  isLegalDelivery,
  NEW_STAND_SPLIT,
  oversFromBalls,
  recomputeInnings,
} from "./recompute";

/**
 * `stored` without the ball: its numbers less by what the ball adds (`withIt`
 * against `without`), and all else as it is `without`.
 */
function less<T extends object>(stored: T, withIt: object, without: object): T {
  const out = { ...stored } as Record<string, unknown>;
  for (const key of Object.keys(stored)) {
    const after = (withIt as Record<string, unknown>)[key];
    const before = (without as Record<string, unknown>)[key];
    if (typeof before === "number" && typeof after === "number") {
      out[key] = Number(out[key] ?? 0) + before - after;
    } else if (before !== undefined) out[key] = before;
  }
  return out as T;
}

/**
 * The innings and its overs at hand without its last ball, as the engine's
 * undo leaves them. Null when they do not tell for sure: that ball's over
 * and the one before it must be at hand, and the entry must name both
 * batters (not one made with an end empty, or runs to the fielding side).
 */
export function docsBeforeLast(
  match: MatchesRow & { id: string },
  innings: InningsRow & { id: string },
  overs: readonly OversRow[],
): { innings: InningsRow & { id: string }; overs: OversRow[] } | null {
  const last = innings.last_ball;
  if (!last || !canApplyIncrementally(match, innings)) return null;
  const bpo = ballsPerOverOf(match);
  const first = Math.max(0, last.over_number - 1);
  const log = ballLogOf(overs.filter((o) => o.over_number >= first));
  const rest = log.slice(0, -1);
  const ball = log.at(-1);
  if (!ball || ball.id !== last.id) return null;
  // Full overs before these: a replay may start here.
  const legal = log.filter(isLegalDelivery).length;
  if (legal !== (innings.total_balls ?? 0) - first * bpo) return null;
  // With this many balls its over may have been full before a correction, and
  // the next one, not at hand, begun by then: a number is missing in that case.
  const inOver = rest.filter((b) => b.over_number === last.over_number).length;
  if (inOver >= bpo && rest.at(-1)!.seq !== ball.seq! - 1) return null;

  const { batsman_id: striker, non_striker_id: nonStriker } = ball;
  if (!striker || !nonStriker) return null;
  const out = ball.dismissed_player_id ?? striker;
  if (out !== striker && out !== nonStriker) return null;

  const replay = (balls: BallByBallRow[]) =>
    recomputeInnings({
      match,
      innings,
      balls,
      existingBatting: battingRowsOf(innings),
      existingBowling: bowlingRowsOf(innings),
      now: innings.updated_at ?? "",
      crease: { striker, nonStriker, bowler: ball.bowler_id ?? null },
    });
  const withIt = replay(log);
  const without = replay(rest);

  const totals = less(innings, withIt.inningsPatch, without.inningsPatch);
  const total = totals.total_balls ?? 0;
  // An over a correction left short: who bowled the one before is not at hand.
  if (total >= bpo && Math.floor(total / bpo) <= first) return null;

  // The ball may have been a stand's first, and may have ended it.
  const falls = [...innings.fall_of_wickets!];
  if (without.fallOfWickets.length < withIt.fallOfWickets.length) falls.pop();
  const stands = [...innings.partnerships!];
  // Kept before the batters' shares were: the engine's recompute adds them.
  if (stands.some((p) => p.batsman1_runs == null || p.batsman2_runs == null)) return null;
  const stand = without.partnerships.at(-1);
  if (without.partnerships.length < withIt.partnerships.length) stands.pop();
  else if (stands.length > 0) {
    // By this stand's first and second batter: the replay's can be the other way round.
    const none = { ...partnershipRowsOf(innings).at(-1)!, runs: 0, balls: 0, ...NEW_STAND_SPLIT };
    const its = { ...none };
    addToStand(its, ball, batterCreditOf(match, ball));
    stands.push(less(stands.pop()!, its, none));
  }
  if (Boolean(stand) !== stands.length > 0) return null;
  if (stand?.is_current) {
    stands.push({ ...stands.pop()!, is_current: true, end_over: null, wicket_number: null });
  }

  const rowOf = <R extends { user_id: string }>(rows: R[], id: string) =>
    rows.find((r) => r.user_id === id);
  const batting = innings.batting!.flatMap((row) => {
    const id = row.user_id;
    if (id === striker || id === nonStriker) {
      return [less(row, rowOf(withIt.batting, id)!, rowOf(without.batting, id)!)];
    }
    // Chosen since the ball, for the first time: gone with it.
    return hasBattedIn({ batting: [row], partnerships: stands }, id)
      ? [{ ...row, is_current_batsman: false, is_striker: false }]
      : [];
  });
  for (const id of [striker, nonStriker]) {
    // Out by another ball too (an old correction), or back for this ball
    // after retiring in an over not at hand.
    const named = rest.some((b) => b.batsman_id === id || b.non_striker_id === id);
    if (falls.some((f) => f.batsman_out_id === id)) return null;
    if (!named && hasBattedIn({ batting, partnerships: stands }, id)) return null;
  }

  const bowling = innings.bowling!.flatMap((row) => {
    const before = rowOf(without.bowling, row.user_id);
    const now = before ? less(row, rowOf(withIt.bowling, row.user_id)!, before) : row;
    const bowled = (now.balls_bowled ?? 0) + (now.wides ?? 0) + (now.no_balls ?? 0) > 0;
    return before || bowled
      ? [{ ...now, overs_bowled: oversFromBalls(now.balls_bowled ?? 0, bpo), is_current_bowler: before?.is_current_bowler ?? false }]
      : [];
  });
  // One chosen since goes too, unless named by runs awarded in an over not at hand.
  const awarded = (i: Partial<InningsRow>) => (i.extras_penalties ?? 0) + (i.extras_bonuses ?? 0);
  if (bowling.length < innings.bowling!.length && awarded(innings) !== awarded(withIt.inningsPatch)) return null;

  return {
    innings: {
      ...totals,
      total_overs: oversFromBalls(total, bpo),
      batting,
      bowling,
      fall_of_wickets: falls,
      partnerships: stands,
      last_ball: lastBallOf(rest),
      last_over_bowler_id: lastOverBowlerOf(rest, total, bpo),
    },
    overs: overs
      .map((o) => ({ ...o, balls: o.balls.filter((b) => b.id !== ball.id) }))
      .filter((o) => o.balls.length > 0),
  };
}
