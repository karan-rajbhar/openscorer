/**
 * Instant scoring: the scoring screen shows a delivery, a crease change or
 * a bowler change the moment it is made, before the server has it.
 *
 * Each action goes into the offline queue first (`~/lib/offline-queue`,
 * which saves it in order, survives a reload and replays it with its id as
 * the idempotency key). What the screen shows is the server's last
 * confirmed state with the queued actions applied on top of it
 * ({@link foldPending}), computed by the scoring engine's own pure
 * functions (`~/lib/firebase/scoring/ball-docs`) on the documents the
 * screen holds ({@link PredictionBase}): the current innings and its over
 * documents as stored. The prediction is therefore the server's own
 * computation. When the server's reply arrives (the documents it
 * committed), the confirmed state moves on and the remaining queue is
 * folded again; the server always wins.
 *
 * Retirements and penalty / bonus runs to the batting side are logged as
 * events in the over (`newEventBall`, the same entry the server builds)
 * and predicted the same way (`eventDocsAfter`). A correction of balls of
 * the current innings that are at hand replays the last overs with it
 * (`docsAfterCorrection`).
 *
 * An action the engine would not apply incrementally (an innings without
 * a scorecard, a ball under `max_balls_per_over` rules, a crease the
 * documents do not agree with, an over document the screen has not seen)
 * is not predicted: {@link foldPending} stops there and the screen waits
 * for the server. So does every other action type (Replace, end of innings,
 * penalty runs to the fielding side), and so does a delivery or event
 * that ends the innings: what follows it (the next innings, the result) is
 * the server's to decide. Only a correction or an undo behind it still
 * shows. An undo is predicted as the state just before the ball it undoes
 * ({@link UndoTargets}): the server's undo restores the crease and bowler
 * that ball was bowled with, i.e. that same state.
 */

import type { LoggedBall } from "~/app/matches/[id]/score/ball-correction";
import {
  changesBalls,
  isCorrection,
  withCorrections,
} from "~/app/matches/[id]/score/saving/corrections";
import {
  ballDocsAfter,
  bowlingWithBowler,
  checkBallArgs,
  creaseChangeError,
  creasePatch,
  eventDocsAfter,
  inningsComplete,
  isOut,
  newEventBall,
  penaltyFields,
  retirementFields,
  type BallDocs,
  type RecordBallArgs,
} from "./firebase/scoring/ball-docs";
import {
  ballRowsOf,
  ballsPerOverOf,
  overDocId,
  type OversRow,
} from "./firebase/scorecard";
import { isDecidingInnings, lastBatsOn } from "./firebase/scoring/result";
import { docsAfterCorrection } from "./firebase/scoring/undo-docs";
import type { InningsRow, MatchesRow } from "./firebase/types";
import type {
  AwardPenaltyPayload,
  PendingBallParams,
  QueuedAction,
  QueuedCorrectOverBowler,
  QueuedSwapBatters,
  QueuedUpdateBall,
  RetireBatterPayload,
} from "./offline-queue";
import {
  applyLiveResync,
  scoringPosition,
  type ScoringDelta,
  type ScoringSnapshot,
} from "./scoring-delta";

type UserRef = { id: string; full_name: string | null } | null;
type Names = ReadonlyMap<string, UserRef>;

/** The documents a prediction starts from, as stored on the server. */
export interface PredictionBase {
  /** The current innings document (scorecard arrays included). */
  innings: InningsRow & { id: string };
  /** Over documents of that innings that are at hand. */
  overs: OversRow[];
}

/** A confirmed (or predicted) screen state and the documents behind it. */
export interface ScreenState<M, D> {
  snapshot: ScoringSnapshot<M, D>;
  base: PredictionBase | null;
}

/** Ball ids of predicted deliveries carry this before their random part. */
export const PENDING_BALL_MARK = "~pending-";

/** Whether a ball id is a predicted delivery's (not on the server yet). */
export function isPendingBallId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.includes(PENDING_BALL_MARK);
}

type SnapshotMatch = Parameters<typeof scoringPosition>[0];

function currentInningsId(match: SnapshotMatch): string | null {
  return scoringPosition(match).current?.id ?? null;
}

/**
 * The base after the server committed `innings` / `overs` (a reply's
 * delta, or documents read for a co-scorer's change), for the state
 * `snapshot` now shows. Null when the current innings document is not at
 * hand (a new innings: the next full read brings it).
 */
export function baseWithDocs(
  base: PredictionBase | null,
  snapshot: ScoringSnapshot<SnapshotMatch, unknown>,
  innings: ReadonlyArray<InningsRow & { id: string }>,
  overs: ReadonlyArray<OversRow>,
): PredictionBase | null {
  const currentId = currentInningsId(snapshot.match);
  if (!currentId) return null;
  const doc =
    innings.find((i) => i.id === currentId) ??
    (base?.innings.id === currentId ? base.innings : null);
  if (!doc) return null;
  const kept = (base?.innings.id === currentId ? base.overs : []).filter(
    (o) => !overs.some((w) => w.id === o.id),
  );
  return {
    innings: doc,
    overs: [...kept, ...overs.filter((o) => o.innings_id === currentId)],
  };
}

/** {@link baseWithDocs} for a reply's delta. */
export function baseWithDelta(
  base: PredictionBase | null,
  snapshot: ScoringSnapshot<SnapshotMatch, unknown>,
  delta: ScoringDelta,
): PredictionBase | null {
  return baseWithDocs(base, snapshot, delta.innings, delta.overs);
}

/**
 * The stored over document `overNumber` of the base's innings: the
 * document, null when the over has no ball yet, undefined when unknown.
 */
function overDocOf(
  base: PredictionBase,
  overNumber: number,
): OversRow | null | undefined {
  const doc = base.overs.find(
    (o) => o.innings_id === base.innings.id && o.over_number === overNumber,
  );
  if (doc) return doc;
  // The innings caches its last ball: an over after it has none yet.
  const last = base.innings.last_ball;
  if (last === undefined) return undefined;
  return (last?.over_number ?? -1) < overNumber ? null : undefined;
}

export type Prediction<M, D> =
  | {
      ok: true;
      state: ScreenState<M, D> & { base: PredictionBase };
      /** The delivery ends the innings (or the match). */
      endsInnings: boolean;
    }
  | { ok: false; reason: string };

function fail<M, D>(reason: string): Prediction<M, D> {
  return { ok: false, reason };
}

/** The record_ball arguments of a queued delivery (as `recordBall` sends them). */
export function recordBallArgsOf(
  matchId: string,
  p: PendingBallParams,
): RecordBallArgs {
  return {
    p_match_id: matchId,
    p_bowler_id: p.bowlerId,
    p_batsman_id: p.batsmanId,
    p_non_striker_id: p.nonStrikerId,
    p_runs_scored: p.event.runsScored ?? 0,
    p_extras: p.event.extras ?? 0,
    p_extra_type: p.event.extraType ?? null,
    p_is_wicket: p.event.isWicket ?? false,
    p_dismissal_type: p.event.dismissalType ?? null,
    p_fielder_id: p.event.fielderId ?? null,
    p_commentary: p.event.commentary ?? null,
    p_dismissed_player_id: p.event.dismissedPlayerId ?? null,
    p_shot_zone: p.event.shotZone ?? null,
    p_no_ball_runs: p.event.noBallRuns ?? null,
  };
}

/** The base's innings, when it is the snapshot's current one. */
function currentBase<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
): PredictionBase | null {
  const base = state.base;
  if (!base || base.innings.is_completed) return null;
  const status = (state.snapshot.match as { status?: string | null }).status;
  if (status === "completed" || status === "abandoned") return null;
  return currentInningsId(state.snapshot.match) === base.innings.id
    ? base
    : null;
}

function withInnings<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  base: PredictionBase,
  innings: InningsRow & { id: string },
  over: OversRow | null,
  names: Names,
): ScreenState<M, D> & { base: PredictionBase } {
  const snapshot = applyLiveResync(
    state.snapshot,
    [innings],
    over ? [[over.id, over] as const] : [],
    names,
  );
  if (!snapshot) throw new Unpredictable("snapshot");
  return {
    snapshot,
    base: {
      innings,
      overs: over
        ? [...base.overs.filter((o) => o.id !== over.id), over]
        : base.overs,
    },
  };
}

class Unpredictable extends Error {}

/** A delivery applied to `state` (see the module comment). */
export function predictBall<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  action: { queueId: string; payload: PendingBallParams },
  names: Names,
  now: string,
): Prediction<M, D> {
  const match = state.snapshot.match as unknown as MatchesRow & {
    id: string;
    status?: string | null;
  };
  if (match.status !== "live") return fail("match_not_live");
  const base = currentBase(state);
  if (!base) return fail("no_base");
  const args = recordBallArgsOf(match.id, action.payload);
  const checked = checkBallArgs(args);
  if (!checked.ok) return fail(checked.code);
  const innings = base.innings;
  const overNumber = Math.floor(
    (innings.total_balls ?? 0) / ballsPerOverOf(match),
  );
  const overDoc = overDocOf(base, overNumber);
  if (overDoc === undefined) return fail("over_unknown");
  const docs = ballDocsAfter({
    match,
    innings,
    overDoc,
    args,
    checked: checked.checked,
    ballRandom: `pending-${action.queueId}`,
    now,
  });
  if (!docs) return fail("not_incremental");
  return stateAfterDocs(state, base, match, docs, names);
}

/** `state` with the documents a delivery or an event leaves behind. */
function stateAfterDocs<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  base: PredictionBase,
  match: MatchesRow,
  docs: BallDocs,
  names: Names,
): Prediction<M, D> {
  const innings = base.innings;
  const inningsAfter = { ...innings, ...docs.inningsPatch };
  const overAfter: OversRow = {
    ...docs.overDoc,
    id: overDocId(innings.id, docs.overNumber),
  };
  try {
    return {
      ok: true,
      state: withInnings(state, base, inningsAfter, overAfter, names),
      endsInnings: inningsComplete(match, inningsAfter),
    };
  } catch (err) {
    if (err instanceof Unpredictable) return fail(err.message);
    throw err;
  }
}

/**
 * A retirement or penalty / bonus runs to the batting side, logged as the
 * server logs them (`newEventBall` with `retirementFields` /
 * `penaltyFields`) and applied to `state`.
 */
export function predictEvent<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  action:
    | { queueId: string; type: "retireBatter"; payload: RetireBatterPayload }
    | { queueId: string; type: "awardPenalty"; payload: AwardPenaltyPayload },
  names: Names,
  now: string,
): Prediction<M, D> {
  const match = state.snapshot.match as unknown as MatchesRow & {
    id: string;
    status?: string | null;
  };
  if (match.status !== "live") return fail("match_not_live");
  const base = currentBase(state);
  if (!base) return fail("no_base");
  const innings = base.innings;
  let fields;
  if (action.type === "retireBatter") {
    const { playerId, type, reason } = action.payload;
    if (type !== "retired_hurt" && type !== "retired_out")
      return fail("invalid_input");
    if (isOut(innings.batting, playerId)) return fail("player_already_out");
    fields = retirementFields(innings, playerId, type, reason);
  } else {
    const { teamId, runs, type, reason } = action.payload;
    if (!Number.isFinite(runs) || runs <= 0) return fail("invalid_input");
    // To the fielding side it changes their innings and the target.
    if (teamId && teamId !== innings.team_id) return fail("fielding_side");
    fields = penaltyFields(
      innings,
      runs,
      type === "bonus" ? "bonus" : "penalty",
      reason,
    );
  }
  const event = newEventBall(
    match,
    innings,
    fields,
    now,
    `pending-${action.queueId}`,
  );
  const overDoc = overDocOf(base, event.over_number);
  if (overDoc === undefined) return fail("over_unknown");
  const docs = eventDocsAfter({ match, innings, overDoc, event, now });
  if (!docs) return fail("not_incremental");
  return stateAfterDocs(state, base, match, docs, names);
}

/**
 * The engine's refusal of a crease change that needs no read (the roster is
 * checked by the screen against its squads, and by the server), or null.
 */
function creaseRefusal(
  innings: InningsRow,
  strikerId: string,
  nonStrikerId: string | null,
): string | null {
  const batting = innings.batting ?? [];
  const named = (b: { user_id: string }) =>
    b.user_id === strikerId || b.user_id === nonStrikerId;
  if (batting.some((b) => b.is_out && named(b))) return "player_already_out";
  const distinct = new Set(batting.map((b) => b.user_id));
  if (distinct.size >= 11 && !batting.some(named)) return "too_many_batsmen";
  return creaseChangeError(innings, strikerId, nonStrikerId);
}

/**
 * A crease change (`set_current_batsmen`) applied to `state`. `nonStrikerId`
 * null: the striker bats on alone, and the match is played so from now on.
 */
export function predictBatsmen<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  payload: { strikerId: string; nonStrikerId: string | null },
  names: Names,
): Prediction<M, D> {
  const base = currentBase(state);
  if (!base) return fail("no_base");
  const { strikerId, nonStrikerId } = payload;
  if (strikerId === nonStrikerId) return fail("invalid_input");
  let { snapshot } = state;
  if (nonStrikerId === null) {
    const rules = { ...snapshot.match, last_man_stands: true };
    if (!lastBatsOn(rules as unknown as MatchesRow, base.innings.innings_number)) {
      return fail("invalid_input");
    }
    snapshot = { ...snapshot, match: rules };
  }
  const batting = base.innings.batting;
  if (!Array.isArray(batting)) return fail("no_scorecard");
  const refused = creaseRefusal(base.innings, strikerId, nonStrikerId);
  if (refused) return fail(refused);
  const patch = creasePatch(base.innings, strikerId, nonStrikerId);
  if (!patch) return { ok: true, state: { ...state, base }, endsInnings: false };
  try {
    return {
      ok: true,
      state: withInnings(
        { ...state, snapshot },
        base,
        { ...base.innings, ...patch },
        null,
        names,
      ),
      endsInnings: false,
    };
  } catch (err) {
    if (err instanceof Unpredictable) return fail(err.message);
    throw err;
  }
}

/** A bowler change (`set_current_bowler`) applied to `state`. */
export function predictBowler<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  payload: { bowlerId: string },
  names: Names,
): Prediction<M, D> {
  const base = currentBase(state);
  if (!base) return fail("no_base");
  const { bowlerId } = payload;
  const innings = base.innings;
  if (!Array.isArray(innings.bowling)) return fail("no_scorecard");
  if (
    (innings.batting ?? []).some(
      (b) => b.is_current_batsman === true && b.user_id === bowlerId,
    )
  ) {
    return fail("bowler_is_current_batsman");
  }
  // The engine refuses a bowler who bowled in the previous over; that over
  // must be at hand to tell.
  const match = state.snapshot.match as unknown as MatchesRow;
  const currentOver = Math.floor(
    (innings.total_balls ?? 0) / ballsPerOverOf(match),
  );
  if (currentOver > 0) {
    const previous = overDocOf(base, currentOver - 1);
    if (previous === undefined) return fail("over_unknown");
    if (previous && ballRowsOf(previous).some((b) => b.bowler_id === bowlerId))
      return fail("same_bowler_next_over");
  }
  const next = bowlingWithBowler(innings.bowling, bowlerId);
  if (!next) return { ok: true, state: { ...state, base }, endsInnings: false };
  try {
    return {
      ok: true,
      state: withInnings(state, base, { ...innings, bowling: next }, null, names),
      endsInnings: false,
    };
  } catch (err) {
    if (err instanceof Unpredictable) return fail(err.message);
    throw err;
  }
}

/**
 * For a queued undo: the screen state just before the ball it undoes, as
 * the screen showed it or worked it out (`~/lib/scoring-undo`). An undo the
 * screen has no such state for is not predicted.
 */
export type UndoTargets<M, D> = ReadonlyMap<string, ScreenState<M, D>>;

/**
 * `target` (the state before the undone ball) as the server leaves it
 * after the undo: everything as before the ball, except the ball `seq`
 * counter, which never goes back (the next ball gets a new seq).
 */
function undoneTo<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  target: ScreenState<M, D>,
): ScreenState<M, D> & { base: PredictionBase } {
  const base = target.base!;
  // The counter is carried from innings to innings, so it is the current
  // state's even when the undo goes back into the previous innings.
  const counter = Math.max(
    base.innings.last_ball_seq ?? 0,
    state.base?.innings.last_ball_seq ?? 0,
  );
  if (counter === (base.innings.last_ball_seq ?? 0)) return { ...target, base };
  const innings = { ...base.innings, last_ball_seq: counter };
  return {
    snapshot: {
      ...target.snapshot,
      match: {
        ...target.snapshot.match,
        innings: target.snapshot.match.innings?.map((i) =>
          i.id === innings.id ? { ...i, last_ball_seq: counter } : i,
        ),
      },
    },
    base: { ...base, innings },
  };
}

type QueuedCorrection = QueuedUpdateBall | QueuedSwapBatters | QueuedCorrectOverBowler;

/** Whether what `action` corrects is in the current innings, and at hand. */
export function hasCorrected({ innings, overs }: PredictionBase, action: QueuedCorrection): boolean {
  const has = (id: string) => overs.some((o) => o.balls.some((b) => b.id === id));
  if (action.type === "updateBall") return has(action.payload.ballId);
  const { inningsId } = action.payload;
  if (inningsId !== innings.id) return false;
  if (action.type === "correctOverBowler") {
    const over = overs.find((o) => o.over_number === action.payload.overNumber);
    return Boolean(over?.balls.some((b) => b.bowler_id));
  }
  const { fromBallId, toBallId } = action.payload;
  return has(fromBallId) && (!toBallId || has(toBallId));
}

/**
 * A correction of balls of the current innings applied to `state`: the last
 * overs replayed with it (`docsAfterCorrection`).
 */
function predictCorrection<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  action: QueuedCorrection,
  names: Names,
): Prediction<M, D> {
  const match = state.snapshot.match as unknown as MatchesRow & { id: string };
  if (match.status !== "live") return fail("match_not_live");
  const base = currentBase(state);
  if (!base) return fail("no_base");
  if (!hasCorrected(base, action)) return fail("over_unknown");
  const docs = docsAfterCorrection(
    match,
    base.innings,
    base.overs,
    (log) => withCorrections(log as LoggedBall[], [action]) as typeof log,
    action.type === "swapBatters",
  );
  if (!docs) return fail("not_from_these_overs");
  const snapshot = applyLiveResync(
    state.snapshot,
    [docs.innings],
    docs.overs.map((o) => [o.id, o] as const),
    names,
  );
  if (!snapshot) return fail("snapshot");
  return {
    ok: true,
    state: { snapshot, base: docs },
    endsInnings: inningsComplete(match, docs.innings),
  };
}

/** One queued action applied to `state`, when it can be predicted. */
export function predictAction<M extends SnapshotMatch, D>(
  state: ScreenState<M, D>,
  action: QueuedAction,
  names: Names,
  now: string,
  undoTargets?: UndoTargets<M, D>,
): Prediction<M, D> {
  switch (action.type) {
    case "undoLastBall": {
      const target = undoTargets?.get(action.queueId);
      if (!target?.base) return fail("unpredicted_undoLastBall");
      return { ok: true, state: undoneTo(state, target), endsInnings: false };
    }
    case "recordBall":
      return predictBall(state, action, names, now);
    case "setBatsmen":
      return predictBatsmen(state, action.payload, names);
    case "setBowler":
      return predictBowler(state, action.payload, names);
    case "retireBatter":
    case "awardPenalty":
      return predictEvent(state, action, names, now);
    case "updateBall":
    case "swapBatters":
    case "correctOverBowler":
      return predictCorrection(state, action, names);
    case "addSquadPlayer":
      // The squads are not part of the score: nothing on it changes, and
      // what is queued behind (the new player bowling) is shown as ever.
      return state.base
        ? { ok: true, state: { ...state, base: state.base }, endsInnings: false }
        : fail("no_base");
    default:
      return fail(`unpredicted_${action.type}`);
  }
}

export interface Folded<M, D> {
  /** The confirmed state with every predicted action applied. */
  state: ScreenState<M, D>;
  /** How many of the actions it applied (from the first). */
  applied: number;
  /**
   * The actions after the applied ones cannot be shown before the server
   * has them (see the module comment): the screen waits for it.
   */
  waiting: boolean;
  /** The innings is over with the applied actions. */
  endsInnings: boolean;
  /** Why the action at `applied` could not be predicted. */
  reason: string | null;
}

/** `state` with its innings closed, as the server has it once it was over. */
function closed<M extends SnapshotMatch, D>(
  state: ScreenState<M, D> & { base: PredictionBase },
): ScreenState<M, D> {
  const { match } = state.snapshot;
  const innings = match.innings?.map((i) =>
    i.id === state.base.innings.id ? { ...i, is_completed: true } : i,
  );
  return { ...state, snapshot: { ...state.snapshot, match: { ...match, innings } } };
}

/**
 * `confirmed` with the queued `actions` applied in order, up to the first
 * that cannot be predicted (or that follows the innings' end, unless it is a
 * correction or an undo). `known`: what the first of them come to already.
 */
export function foldPending<M extends SnapshotMatch, D>(
  confirmed: ScreenState<M, D>,
  actions: readonly QueuedAction[],
  names: Names,
  now: string = new Date().toISOString(),
  undoTargets?: UndoTargets<M, D>,
  known?: Folded<M, D>,
): Folded<M, D> {
  let state = known?.state ?? confirmed;
  let over = known?.endsInnings ?? false;
  for (const [i, action] of actions.entries()) {
    if (known && i < known.applied) continue;
    const p: Prediction<M, D> =
      over && !isCorrection(action)
        ? fail("after_innings_end")
        : predictAction(state, action, names, now, undoTargets);
    if (!p.ok) {
      return {
        state,
        applied: i,
        waiting: true,
        endsInnings: over,
        reason: p.reason,
      };
    }
    // The next innings is open by then, and this one stays closed, whatever a
    // correction leaves to come in it. The one that decides the match goes on.
    const match = p.state.snapshot.match as unknown as MatchesRow;
    const decides = isDecidingInnings(match, p.state.base.innings.innings_number);
    const stays: boolean = over && changesBalls(action) && !decides;
    state = stays ? closed(p.state) : p.state;
    over = stays || p.endsInnings;
  }
  return {
    state,
    applied: actions.length,
    waiting: over,
    endsInnings: over,
    reason: null,
  };
}
