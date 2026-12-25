/**
 * The documents once something in the last overs has changed, worked out
 * from those before it, for what the scoring screen shows at once: without
 * the match's last ball (`entryFromDocs` in `~/lib/scoring-undo`), or with a
 * correction (`predictAction` in `~/lib/scoring-prediction`).
 *
 * The engine recomputes the innings from its whole log. The phone has the
 * last overs only: they are replayed as they were and as they are now, by
 * the same recompute, and the innings' figures move by the difference.
 */

import { battingAfterOut } from "../../scoring-correction";
import {
  ballLogOf,
  ballsPerOverOf,
  battingRowsOf,
  bowlingRowsOf,
  lastBallOf,
  lastOverBowlerOf,
  toBallEntry,
  toBattingEntry,
  toBowlingEntry,
  toFallOfWicketEntry,
  toPartnershipEntry,
  type BattingEntry,
  type FallOfWicketEntry,
  type OversRow,
  type PartnershipEntry,
} from "../scorecard";
import type { BallByBallRow, InningsRow, MatchesRow } from "../types";
import { hasBattedIn, hasRunningTotals, loneBatterPatch } from "./ball-docs";
import {
  oversFromBalls,
  recomputeInnings,
  type CreaseOverride,
  type RecomputeOutput,
} from "./recompute";

type Match = MatchesRow & { id: string };
type Innings = InningsRow & { id: string };
/** An innings and those of its overs that are at hand. */
interface Docs {
  innings: Innings;
  overs: OversRow[];
}
type Log = BallByBallRow[];

const TOTALS = [
  "total_runs",
  "total_wickets",
  "total_balls",
  "extras_total",
  "extras_byes",
  "extras_leg_byes",
  "extras_wides",
  "extras_no_balls",
  "extras_penalties",
  "extras_bonuses",
] as const;
const BATTED = ["runs_scored", "balls_faced", "fours", "sixes"] as const;
const BOWLED = [
  "balls_bowled",
  "runs_conceded",
  "wickets_taken",
  "maidens",
  "wides",
  "no_balls",
] as const;
const STOOD = [
  "runs",
  "balls",
  "batsman1_runs",
  "batsman1_balls",
  "batsman2_runs",
  "batsman2_balls",
] as const;

/** `stored` with its `figures` moved by what `now` has more, or less, than `was`. */
function moved<T extends object>(
  stored: T,
  was: object | undefined,
  now: object | undefined,
  figures: readonly (keyof T & string)[],
): T {
  const of = (row: object | undefined, key: string) =>
    Number((row as Record<string, unknown> | undefined)?.[key] ?? 0);
  const next = figures.map((k) => [k, of(stored, k) + of(now, k) - of(was, k)]);
  return { ...stored, ...Object.fromEntries(next) };
}

/** `stored` with the last of them, `was`, as `now`; null when they are not `was`. */
function retold<T>(
  stored: readonly T[],
  was: readonly T[],
  now: readonly T[],
  keys: readonly (keyof T)[],
): T[] | null {
  const before = stored.length - was.length;
  const same = (x: T, i: number) =>
    keys.every((k) => (x[k] ?? null) === (stored[before + i]![k] ?? null));
  return before >= 0 && was.every(same) ? [...stored.slice(0, before), ...now] : null;
}

/** A stand with `id` as its first batter: a replay can have them the other way round. */
const standOf = (p: PartnershipEntry, id: string): PartnershipEntry =>
  p.batsman1_id === id
    ? p
    : {
        ...p,
        batsman1_id: p.batsman2_id,
        batsman1_runs: p.batsman2_runs,
        batsman1_balls: p.batsman2_balls,
        batsman2_id: p.batsman1_id,
        batsman2_runs: p.batsman1_runs,
        batsman2_balls: p.batsman1_balls,
      };

/** The batters `log` names. */
const battersIn = (log: Log) =>
  new Set(log.flatMap((b) => [b.batsman_id, b.non_striker_id, b.dismissed_player_id]));

const rowOf = <R extends { user_id: string }>(rows: readonly R[], id: string) =>
  rows.find((r) => r.user_id === id);

/**
 * `innings` and its `overs` with their log as `change` leaves it, as the
 * engine's recompute does (with this `crease`). Null when they do not tell
 * for sure: the first over that changes and the one before it must be at
 * hand, and what they give must be what the innings has.
 */
function docsWith(
  match: Match,
  { innings, overs }: Docs,
  change: (log: Log) => Log,
  crease?: CreaseOverride,
): Docs | null {
  const last = innings.last_ball;
  if (!last || !hasRunningTotals(match, innings)) return null;
  const bpo = ballsPerOverOf(match);
  const held = ballLogOf(overs);
  const changed = change(held);
  const kept = new Set(changed);
  const touched = held.filter((b) => !kept.has(b)).map((b) => b.over_number);
  if (touched.length === 0) return { innings, overs };
  const from = Math.min(...touched);
  const first = overs.some((o) => o.over_number === from - 1) ? from - 1 : from;
  const log = held.filter((b) => b.over_number >= first);
  const next = changed.filter((b) => b.over_number >= first);
  if (log.at(-1)?.id !== last.id) return null;
  const bowled = (innings.total_balls ?? 0) - first * bpo;
  const replay = (balls: Log) =>
    recomputeInnings({
      match,
      innings: { ...innings, total_balls: bowled },
      balls,
      before: log,
      existingBatting: battingRowsOf(innings),
      existingBowling: bowlingRowsOf(innings),
      now: innings.updated_at ?? "",
      crease,
    });
  const was = replay(log);
  // Full overs before these: a replay may start here.
  if (was.inningsPatch.total_balls !== bowled) return null;
  const now = replay(next);

  const totals = moved(innings, was.inningsPatch, now.inningsPatch, TOTALS);
  const total = totals.total_balls ?? 0;
  // An over a correction left short: who bowled the one before is not at hand.
  if (total >= bpo && Math.floor(total / bpo) <= first) return null;

  // These overs' wickets and stands, counted on from those before them.
  const runs = (innings.total_runs ?? 0) - (was.inningsPatch.total_runs ?? 0);
  const wickets = (innings.total_wickets ?? 0) - (was.inningsPatch.total_wickets ?? 0);
  const over = (n: number) => Math.round((n + first) * 10) / 10;
  const fallsOf = (out: RecomputeOutput) =>
    out.fallOfWickets.map((f): FallOfWicketEntry => ({
      ...toFallOfWicketEntry(f),
      wicket_number: f.wicket_number + wickets,
      runs_at_fall: f.runs_at_fall + runs,
      overs_at_fall: over(f.overs_at_fall ?? 0),
    }));
  const standsOf = (out: RecomputeOutput) =>
    out.partnerships.map((p): PartnershipEntry => ({
      ...toPartnershipEntry(p),
      wicket_number: p.wicket_number === null ? null : p.wicket_number + wickets,
      start_over: over(p.start_over ?? 0),
      end_over: p.end_over === null ? null : over(p.end_over),
    }));
  const falls = retold(innings.fall_of_wickets!, fallsOf(was), fallsOf(now), [
    "wicket_number",
    "batsman_out_id",
    "runs_at_fall",
    "overs_at_fall",
  ]);
  const stored = innings.partnerships!;
  // Kept before the batters' shares were: the engine's recompute adds them.
  if (stored.some((p) => p.batsman1_runs == null || p.batsman2_runs == null)) return null;
  const [stood, stand] = [standsOf(was), standsOf(now)];
  const open = stored[stored.length - stood.length];
  if (open && stood[0] && (open.start_over ?? 0) < first) {
    // It began before these overs, and goes on with the same two.
    const [before, after] = [stood[0], stand[0]].map((p) => p && standOf(p, open.batsman1_id));
    if (after?.batsman1_id !== open.batsman1_id || after.batsman2_id !== open.batsman2_id) return null;
    const whole = (p: PartnershipEntry) => ({
      ...moved(p, before, open, STOOD),
      start_over: open.start_over,
    });
    [stood[0], stand[0]] = [whole(before!), whole(after!)];
  }
  const stands = retold(stored, stood, stand, [
    "batsman1_id",
    "batsman2_id",
    "runs",
    "balls",
    "start_over",
    "end_over",
    "wicket_number",
  ]);
  if (!falls || !stands) return null;

  const [batted, bats] = [battersIn(log), battersIn(next)];
  const batting = innings.batting!.flatMap((row): BattingEntry[] => {
    const id = row.user_id;
    const after = rowOf(now.batting, id);
    const entry = {
      ...moved(row, rowOf(was.batting, id), after, BATTED),
      // How they got out before these overs is not in the replay.
      ...(after && (batted.has(id) || bats.has(id))
        ? {
            is_out: after.is_out,
            dismissal_type: after.dismissal_type,
            bowler_id: after.bowler_id,
            fielder_id: after.fielder_id,
          }
        : {}),
      is_current_batsman: after?.is_current_batsman ?? false,
      is_striker: after?.is_striker ?? false,
    };
    const stays =
      bats.has(id) ||
      entry.is_current_batsman ||
      hasBattedIn({ batting: [entry], partnerships: stands }, id);
    return stays ? [entry] : [];
  });
  // Out before these overs too (an old correction), or back in them after
  // retiring in an over not at hand.
  const earlier = falls.slice(0, falls.length - now.fallOfWickets.length);
  for (const id of [...batted, ...bats]) {
    if (!id) continue;
    if (earlier.some((f) => f.batsman_out_id === id)) return null;
    if (!bats.has(id) && hasBattedIn({ batting, partnerships: stands }, id)) return null;
  }

  const bowling = innings.bowling!.flatMap((row) => {
    const after = rowOf(now.bowling, row.user_id);
    const entry = moved(row, rowOf(was.bowling, row.user_id), after, BOWLED);
    const bowled = BOWLED.some((key) => (entry[key] ?? 0) > 0);
    return after || bowled
      ? [
          {
            ...entry,
            overs_bowled: oversFromBalls(entry.balls_bowled ?? 0, bpo),
            is_current_bowler: after?.is_current_bowler ?? false,
          },
        ]
      : [];
  });
  // One who never bowled goes too, unless named by runs awarded in an over not at hand.
  const awarded = (i: Partial<InningsRow>) => (i.extras_penalties ?? 0) + (i.extras_bonuses ?? 0);
  if (bowling.length < innings.bowling!.length && awarded(innings) !== awarded(was.inningsPatch)) return null;

  const isNew = (rows: readonly { user_id: string }[]) => (r: { user_id: string }) =>
    !rowOf(rows, r.user_id);
  const after: Innings = {
    ...totals,
    // Whoever the entry taken back was bowled to alone, is alone again.
    ...(crease?.alone ? { lone_batter_id: crease.striker } : {}),
    total_overs: oversFromBalls(total, bpo),
    batting: [...batting, ...now.batting.filter(isNew(innings.batting!)).map(toBattingEntry)],
    bowling: [...bowling, ...now.bowling.filter(isNew(innings.bowling!)).map(toBowlingEntry)],
    fall_of_wickets: falls,
    partnerships: stands,
    last_ball: lastBallOf(next),
    last_over_bowler_id: lastOverBowlerOf(next, total, bpo),
  };
  return {
    innings: { ...after, ...loneBatterPatch(match, after) },
    overs: overs
      .map((o) => ({
        ...o,
        balls: changed.filter((b) => b.over_number === o.over_number).map(toBallEntry),
      }))
      .filter((o) => o.balls.length > 0),
  };
}

/**
 * The innings and its overs at hand without its last ball, as the engine's
 * undo leaves them: at the crease and with the bowler it was bowled with.
 * Null when they do not tell for sure, or the entry does not name both
 * batters, nor one alone (one made with an end empty, or runs to the fielding
 * side).
 */
export function docsBeforeLast(match: Match, innings: Innings, overs: OversRow[]): Docs | null {
  const rest = ballLogOf(overs);
  const ball = rest.pop();
  if (!ball?.batsman_id || !(ball.non_striker_id || ball.alone)) return null;
  // With this many balls its over may have been full before a correction, and
  // the next one, not at hand, begun by then: a number is missing in that case.
  const inOver = rest.filter((b) => b.over_number === ball.over_number).length;
  const full = Math.min(ballsPerOverOf(match), match.max_balls_per_over ?? Infinity);
  if (inOver >= full && rest.at(-1)!.seq !== ball.seq! - 1) return null;
  return docsWith(match, { innings, overs }, (log) => log.slice(0, -1), {
    striker: ball.batsman_id,
    nonStriker: ball.non_striker_id,
    bowler: ball.bowler_id ?? ball.on_bowler_id ?? null,
    alone: ball.alone === true,
  });
}

/**
 * The innings and its overs at hand once `correct` has corrected its log, as
 * the engine leaves them; `swaps`: two batters changed places, so the engine
 * numbers the batters anew, in the order they came in. Null when they do not
 * tell for sure, or the engine would refuse it.
 */
export function docsAfterCorrection(
  match: Match,
  innings: Innings,
  overs: OversRow[],
  correct: (log: Log) => Log,
  swaps: boolean,
): Docs | null {
  const log = ballLogOf(overs);
  const next = correct(log);
  const already = battingAfterOut(log);
  if ([...battingAfterOut(next)].some((k) => !already.has(k))) return null;
  const changed = next.filter((b) => !log.includes(b));
  if (changed.some((b) => !b.batsman_id || b.batsman_id === b.non_striker_id)) return null;
  const docs = docsWith(match, { innings, overs }, correct);
  if (!docs || !swaps) return docs;
  const { batting, partnerships } = docs.innings;
  const came = (id: string) => {
    const at = partnerships!.findIndex((p) => p.batsman1_id === id || p.batsman2_id === id);
    return at < 0 ? Infinity : at;
  };
  // With nobody at the other end the log names them, and no stand says when:
  // retired there, or on alone before their first stand.
  const untold = (b: BallByBallRow, i: number) => {
    if (b.non_striker_id || !b.alone) return !b.non_striker_id && b.dismissed_player_id;
    const stand = partnerships![came(b.batsman_id!)];
    const both: BallByBallRow["batsman_id"][] = stand ? [stand.batsman1_id, stand.batsman2_id] : [];
    return !stand || next.slice(i).some((x) => both.includes(x.batsman_id) && both.includes(x.non_striker_id));
  };
  const played = (b: BattingEntry) => b.dismissal_type || (b.balls_faced ?? 0) > 0;
  if (next.some(untold) || batting!.some((b) => played(b) && came(b.user_id) === Infinity)) {
    return null;
  }
  const inOrder = [...batting!].sort(
    (a, b) =>
      came(a.user_id) - came(b.user_id) || (a.batting_position ?? 0) - (b.batting_position ?? 0),
  );
  return {
    ...docs,
    innings: {
      ...docs.innings,
      batting: inOrder.map((r, i) => ({ ...r, batting_position: i + 1 })),
    },
  };
}
