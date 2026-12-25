/**
 * Instant undo on the scoring screen.
 *
 * The server's undo removes the match's last ball-log entry and restores the
 * crease and bowler that ball was recorded with: the state just before the
 * ball. The screen works that state out from the documents at hand
 * ({@link entryFromDocs}), so an undo can show it at once while the undo is
 * saved in the background (`UndoTargets` in `~/lib/scoring-prediction`).
 *
 * Where these do not tell, it goes by the state it kept for the recent balls
 * it has seen happen ({@link UndoEntry}). One is only used for the ball it
 * was made for: the match's last entry must still be that ball (its `seq`),
 * and the scorecard after it must still be what it was (a fingerprint of the
 * figures, crease and bowler choices aside), so an edit, a penalty or another
 * scorer's ball in between never brings back a stale state, nor the overs or
 * the target the match had before they were changed. With neither, the screen
 * waits for the server.
 */

import { settingsOf } from "~/app/matches/[id]/score/match-settings";
import type { BallEvent } from "~/app/matches/types";
import type { LastBall } from "./firebase/scorecard";
import { seqCounterOf } from "./firebase/scorecard";
import { penaltyCountsFor } from "./firebase/scoring/recompute";
import { docsBeforeLast } from "./firebase/scoring/undo-docs";
import type { MatchesRow } from "./firebase/types";
import type { Match } from "./match-types";
import { applyLiveResync, type scoringPosition } from "./scoring-delta";
import type { PredictionBase, ScreenState } from "./scoring-prediction";

/** The ball an undo takes back, for showing it and for redo. */
export interface UndoneBall {
  seq: number;
  /** 0-based over and the ball's position in it, as the over strip shows. */
  over: number;
  ball: number;
  bowlerId: string | null;
  batsmanId: string | null;
  nonStrikerId: string | null;
  /** Bowled to the last batter, on alone: with nobody at the other end. */
  alone?: boolean;
  event: BallEvent;
  /** A penalty / retirement entry rather than a delivery (no redo). */
  isEvent: boolean;
}

interface StateLike {
  snapshot: {
    match: {
      id: string;
      last_ball_seq?: number | null;
      innings?: Array<{
        id: string;
        total_runs?: number | null;
        total_wickets?: number | null;
        total_balls?: number | null;
        extras_total?: number | null;
        extras_penalties?: number | null;
        extras_bonuses?: number | null;
        target_runs?: number | null;
        batting_performances?: unknown[];
        bowling_performances?: unknown[];
      }>;
    };
  };
  base: PredictionBase | null;
}

export interface UndoEntry<S extends StateLike = StateLike> {
  /** The ball-log entry this undoes (unique in the match). */
  ballSeq: number;
  /** The innings that entry is in. */
  inningsId: string;
  /** {@link scorecardFingerprint} of that innings right after it. */
  afterFp: string;
  /** {@link rulesOf} the match at that time. None in one an older version kept. */
  rules?: string;
  /** The screen state just before it: what the undo shows. */
  before: S;
  ball: UndoneBall | null;
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : 0);

/**
 * The figures of an innings on the screen: totals and every batter / bowler
 * with something recorded. Crease and bowler choices are left out (they
 * change between balls without changing what an undo restores).
 */
export function scorecardFingerprint(
  snapshot: StateLike["snapshot"],
  inningsId: string,
): string | null {
  const inn = snapshot.match.innings?.find((i) => i.id === inningsId);
  if (!inn) return null;
  const batting = ((inn.batting_performances ?? []) as Row[])
    .filter(
      (b) =>
        num(b.balls_faced) > 0 ||
        num(b.runs_scored) > 0 ||
        Boolean(b.is_out) ||
        Boolean(b.dismissal_type),
    )
    .map((b) => [
      b.user_id,
      num(b.runs_scored),
      num(b.balls_faced),
      num(b.fours),
      num(b.sixes),
      Boolean(b.is_out),
      b.dismissal_type ?? null,
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const bowling = ((inn.bowling_performances ?? []) as Row[])
    .filter(
      (b) =>
        num(b.balls_bowled) > 0 ||
        num(b.runs_conceded) > 0 ||
        num(b.wides) > 0 ||
        num(b.no_balls) > 0,
    )
    .map((b) => [
      b.user_id,
      num(b.balls_bowled),
      num(b.runs_conceded),
      num(b.wickets_taken),
      num(b.maidens),
      num(b.wides),
      num(b.no_balls),
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return JSON.stringify([
    num(inn.total_runs),
    num(inn.total_wickets),
    num(inn.total_balls),
    num(inn.extras_total),
    batting,
    bowling,
  ]);
}

/** Everybody the innings on the screen names. */
function namedIn({ match }: StateLike["snapshot"], inningsId: string): Set<unknown> {
  const inn = match.innings?.find((i) => i.id === inningsId);
  const rows = [...(inn?.batting_performances ?? []), ...(inn?.bowling_performances ?? [])] as Row[];
  return new Set(rows.flatMap((r) => [r.user_id, r.fielder_id]).filter(Boolean));
}

/** What the match is played by: any of it may be set between two balls. */
const rulesOf = ({ match }: StateLike["snapshot"], inningsId: string): string =>
  JSON.stringify([
    settingsOf(match as unknown as Match),
    match.innings?.find((i) => i.id === inningsId)?.target_runs ?? null,
  ]);

/** The match's ball `seq` counter as the state holds it. */
function counterOf(state: StateLike): number | null {
  if (!state.base) return null;
  return seqCounterOf(
    { last_ball_seq: state.snapshot.match.last_ball_seq ?? null },
    state.base.innings,
  );
}

/**
 * The seq of the ball-log entry an undo would take back now, and its
 * innings: the current innings' last ball, or, at the start of an innings
 * (nothing logged in it yet), the entry that closed the previous one (the
 * counter carried over). Null when that cannot be told.
 */
export function undoableSeq(
  state: StateLike,
): { seq: number; sameInnings: boolean } | null {
  const inn = state.base?.innings;
  if (!inn || inn.last_ball === undefined) return null;
  const counter = counterOf(state);
  if (inn.last_ball) {
    // Runs awarded to the side that batted before are logged in its innings:
    // with some there, a later entry than this ball may be such a one.
    const elsewhere =
      counter !== inn.last_ball.seq &&
      state.snapshot.match.innings?.some(
        (i) => i.id !== inn.id && num(i.extras_penalties) + num(i.extras_bonuses) > 0,
      );
    return elsewhere ? null : { seq: inn.last_ball.seq ?? -1, sameInnings: true };
  }
  return counter === null ? null : { seq: counter, sameInnings: false };
}

/** A logged ball as the undo shows (and redoes) it. */
export function undoneBallOf(b: LastBall): UndoneBall {
  return {
    seq: b.seq ?? -1,
    over: b.over_number,
    ball: b.ball_number ?? 0,
    bowlerId: b.bowler_id ?? null,
    batsmanId: b.batsman_id ?? null,
    nonStrikerId: b.non_striker_id ?? null,
    ...(b.alone && { alone: true }),
    isEvent: Boolean(b.penalty_team_id) || !b.bowler_id,
    event: {
      runsScored: b.runs_scored ?? 0,
      extras: b.extras ?? 0,
      ...(b.extra_type ? { extraType: b.extra_type as BallEvent["extraType"] } : {}),
      ...(b.is_wicket
        ? {
            isWicket: true,
            dismissalType: b.dismissal_type ?? undefined,
            fielderId: b.fielder_id ?? null,
            dismissedPlayerId: b.dismissed_player_id ?? null,
          }
        : {}),
      ...(b.commentary ? { commentary: b.commentary } : {}),
      ...(b.shot_zone ? { shotZone: b.shot_zone } : {}),
      // Restoring the ball keeps byes off a no-ball as byes.
      ...(b.no_ball_runs ? { noBallRuns: b.no_ball_runs } : {}),
    },
  };
}

/**
 * The undo entry for a change from `before` to `after` that added exactly
 * one ball-log entry (the counter moved by one) which is now the match's
 * last: a ball the screen predicted, or one it saw confirmed (its own on the
 * waiting path, a co-scorer's, a retirement). Null for anything else, and for
 * a ball that closed the innings unless it is one's `own`: what may have come
 * with it (a correction) does not show from the next innings.
 */
export function entryForChange<S extends StateLike>(
  before: S,
  after: S,
  own = false,
): UndoEntry<S> | null {
  const from = counterOf(before);
  const to = counterOf(after);
  if (from === null || to === null || to !== from + 1) return null;
  const now = undoableSeq(after);
  if (!now || now.seq !== to) return null;
  // The entry is in the innings `before` was batting (it may have closed it).
  const inningsId = now.sameInnings
    ? after.base!.innings.id
    : before.base!.innings.id;
  if (!now.sameInnings && before.base!.innings.id === after.base!.innings.id) {
    return null;
  }
  const afterFp = scorecardFingerprint(after.snapshot, inningsId);
  const rules = rulesOf(after.snapshot, inningsId);
  if (!afterFp || rulesOf(before.snapshot, inningsId) !== rules) return null;
  const last = now.sameInnings ? after.base!.innings.last_ball : null;
  const total = ({ snapshot }: S) =>
    num(snapshot.match.innings?.find((i) => i.id === inningsId)?.total_runs);
  // Penalty runs to the side that has not batted yet are logged here, and
  // count in its own innings.
  const elsewhere = last?.penalty_team_id && !penaltyCountsFor(last, after.base!.innings);
  const added = elsewhere ? 0 : num(last?.runs_scored) + num(last?.extras);
  // Another ball was corrected with it: `before` does not have that.
  if (last ? total(after) - total(before) !== added : !own) return null;
  return {
    ballSeq: to,
    inningsId,
    afterFp,
    rules,
    before,
    ball: last ? undoneBallOf(last) : null,
  };
}

/** Most entries kept (and saved on the device). */
export const UNDO_HISTORY_LIMIT = 12;

/** `stack` with `entry` on top (replacing an entry for the same ball). */
export function pushEntry<S extends StateLike>(
  stack: readonly UndoEntry<S>[],
  entry: UndoEntry<S>,
): UndoEntry<S>[] {
  const kept = stack.filter((e) => e.ballSeq !== entry.ballSeq);
  return [...kept, entry]
    .sort((a, b) => a.ballSeq - b.ballSeq)
    .slice(-UNDO_HISTORY_LIMIT);
}

/**
 * The entry that undoes the match's last ball in `current`, and the stack
 * without it (and without entries for balls no longer in the log). Null
 * entry when the screen cannot vouch for the state before that ball.
 */
export function takeUndo<S extends StateLike>(
  stack: readonly UndoEntry<S>[],
  current: S,
): { entry: UndoEntry<S> | null; stack: UndoEntry<S>[] } {
  const now = undoableSeq(current);
  if (!now) return { entry: null, stack: [...stack] };
  // Balls after the last one were undone (on the server's path) or never
  // happened here: their entries can go.
  const kept = stack.filter((e) => e.ballSeq <= now.seq);
  const top = kept.at(-1);
  if (!top || top.ballSeq !== now.seq) return { entry: null, stack: kept };
  if (now.sameInnings && top.inningsId !== current.base!.innings.id) {
    return { entry: null, stack: kept };
  }
  if (!now.sameInnings && top.inningsId === current.base!.innings.id) {
    return { entry: null, stack: kept };
  }
  const named = namedIn(current.snapshot, top.inningsId);
  if (
    scorecardFingerprint(current.snapshot, top.inningsId) !== top.afterFp ||
    rulesOf(current.snapshot, top.inningsId) !== top.rules ||
    [...namedIn(top.before.snapshot, top.inningsId)].some((id) => !named.has(id))
  ) {
    // Something changed the scorecard since (an edit), or what the match is
    // played by, or somebody recorded by mistake was replaced: that entry's
    // state is stale, and so are those below it.
    return { entry: null, stack: [] };
  }
  return { entry: top, stack: kept.slice(0, -1) };
}

/**
 * The entry for the match's last ball, the state before it worked out from
 * the documents at hand (`docsBeforeLast`). Null when it cannot be.
 */
export function entryFromDocs<
  M extends Parameters<typeof scoringPosition>[0],
  D,
>(
  current: ScreenState<M, D>,
  names: Parameters<typeof applyLiveResync>[3],
): UndoEntry<ScreenState<M, D>> | null {
  const { snapshot, base } = current;
  const match = snapshot.match as unknown as MatchesRow & { id: string };
  if (!base || match.status !== "live" || !undoableSeq(current)?.sameInnings) return null;
  const last = base.innings.last_ball!;
  const docs = docsBeforeLast(match, base.innings, base.overs);
  if (!docs) return null;
  const before = applyLiveResync(
    snapshot,
    [docs.innings],
    // An over the ball began is gone with it.
    base.overs.map(({ id }) => [id, docs.overs.find((o) => o.id === id) ?? null] as const),
    names,
  );
  return before && {
    ballSeq: last.seq ?? -1,
    inningsId: base.innings.id,
    afterFp: scorecardFingerprint(snapshot, base.innings.id)!,
    rules: rulesOf(snapshot, base.innings.id),
    before: { snapshot: before, base: docs },
    ball: undoneBallOf(last),
  };
}

/**
 * "Restore ball" kept on the device across a reload: the balls undone since
 * the last scoring action, and the scorecard right after the undo (so a
 * reload offers them again only while nothing has changed since).
 */
export interface SavedRedo {
  inningsId: string;
  afterFp: string;
  balls: UndoneBall[];
}

/** What to save of `balls` while `current` is on screen (null: nothing). */
export function redoToSave(
  balls: readonly UndoneBall[],
  current: StateLike | null,
): SavedRedo | null {
  if (balls.length === 0 || !current?.base) return null;
  const inningsId = current.base.innings.id;
  const afterFp = scorecardFingerprint(current.snapshot, inningsId);
  return afterFp ? { inningsId, afterFp, balls: [...balls] } : null;
}

/**
 * The saved balls to offer again on the reloaded screen: only in the same
 * innings with the same scorecard (a ball scored, an edit or a co-scorer's
 * change since makes restoring them wrong), and deliveries only.
 */
export function restoredRedo(
  saved: unknown,
  current: StateLike | null,
): UndoneBall[] {
  const s = saved as Partial<SavedRedo> | null;
  if (!s || typeof s.inningsId !== "string" || !Array.isArray(s.balls)) return [];
  if (!current?.base || current.base.innings.id !== s.inningsId) return [];
  if (scorecardFingerprint(current.snapshot, s.inningsId) !== s.afterFp) return [];
  return s.balls.filter(
    (b): b is UndoneBall =>
      Boolean(b) && typeof b === "object" && !b.isEvent && typeof b.seq === "number",
  );
}
