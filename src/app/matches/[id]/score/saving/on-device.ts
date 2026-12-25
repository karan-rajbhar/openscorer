/**
 * What the queued actions do to the score on this phone, before the server
 * has them: replayed in order by the offline engine
 * (`~/lib/offline-scoring-engine`).
 */

import {
  LOG_ENTRY_TYPES,
  type AwardPenaltyPayload,
  type QueuedAction,
  type QueuedSwapBatters,
  type QueuedUpdateBall,
  type RetireBatterPayload,
} from "~/lib/offline-queue";
import { type UndoneBall } from "~/lib/scoring-undo";
import {
  processDeliveryLocally,
  deliveriesIn,
  isAlone,
  isInningsOver,
  withBatters,
  withLoneBatter,
  withPlayersIn,
} from "~/lib/offline-scoring-engine";
import type {
  DeliveryResult,
  LocalScoringContext,
} from "~/lib/offline-scoring-engine";
import type { Match } from "~/lib/match-types";
import type { DeliveryToEdit } from "../components/EditBallDialog";
import {
  isChaseInnings,
  nextInningsOnDevice,
  type DeviceInningsMatch,
} from "../innings-notice";
import { changesBalls, isCorrection } from "./corrections";
import { isSquadAddition } from "./queueing";

/** A retirement on the local context (offline): the batter leaves the crease. */
export function retireLocally(
  ctx: ReplayedContext,
  p: RetireBatterPayload,
): ReplayedContext {
  // Retired hurt is not out; retired out is a wicket.
  const isOut = p.type === "retired_out";
  const after = withLoneBatter({
    ...withPlayersIn(ctx, {
      strikerId: ctx.strikerId === p.playerId ? null : ctx.strikerId,
      nonStrikerId: ctx.nonStrikerId === p.playerId ? null : ctx.nonStrikerId,
    }),
    totalWickets: ctx.totalWickets + (isOut ? 1 : 0),
    loneBatterOut: ctx.loneBatterOut || (isOut && ctx.loneBatterId === p.playerId),
  });
  // The last of them: over, as after a ball. Nobody is to come in.
  return isInningsOver(after) ? { ...after, inningsCompleted: true } : after;
}

/**
 * Penalty / bonus runs on the local context (offline): runs to the batting
 * side count at once; runs to the fielding side are credited by the server
 * to that side's own innings.
 */
export function penaltyLocally(
  ctx: LocalScoringContext,
  p: AwardPenaltyPayload,
  match: DeviceInningsMatch | null,
): LocalScoringContext {
  const battingTeam = match?.innings?.find(
    (i) => i.innings_number === ctx.currentInnings,
  )?.team_id;
  return battingTeam && battingTeam === p.teamId
    ? { ...ctx, totalRuns: ctx.totalRuns + p.runs }
    : ctx;
}

/**
 * An innings ended on the local context (offline): `next` opens, with its
 * target (`nextInningsOnDevice`). Null when that end decides the match (a
 * chase, a win by an innings): nothing opens after it.
 */
export function endInningsLocally(
  ctx: LocalScoringContext,
  next: { target: number | null } | null,
): LocalScoringContext {
  if (!next) return ctx;
  return {
    ...ctx,
    currentInnings: (ctx.currentInnings ?? 1) + 1,
    currentOver: 0,
    currentBall: 0,
    totalRuns: 0,
    totalWickets: 0,
    totalBalls: 0,
    strikerId: null,
    nonStrikerId: null,
    bowlerId: null,
    strikerRuns: 0,
    strikerBalls: 0,
    nonStrikerRuns: 0,
    nonStrikerBalls: 0,
    bowlerRunsConceded: 0,
    bowlerBallsBowled: 0,
    bowlerWickets: 0,
    targetRuns: next.target,
    deliveriesInOver: 0,
    figures: undefined,
    loneBatterId: null,
    loneBatterOut: false,
  };
}

/** Deliveries of over `over` among the shown balls (`max_balls_per_over`). */
export function deliveriesThisOver(
  balls: readonly DeliveryToEdit[],
  over: number | null | undefined,
): number {
  return deliveriesIn(balls.filter((d) => d.over_number === (over ?? 0)));
}

/**
 * The match once its current innings has ended on this device (offline),
 * at `runs`: the next one opens as the server will open it
 * (`nextInningsOnDevice`). The end of a chase or a win by an innings
 * decides the match, so nothing opens after it.
 */
export function matchWithInningsEnded(prev: Match, runs: number): Match {
  const n = prev.current_innings ?? 1;
  const next = nextInningsOnDevice(prev, n, runs);
  // Its total kept, for what the next innings' end works out on the device.
  const innings = (prev.innings ?? []).map((i) =>
    i.innings_number === n ? { ...i, is_completed: true, total_runs: runs } : i,
  );
  if (!next) return { ...prev, innings };
  const newInningsNum = n + 1;
  return {
    ...prev,
    current_innings: newInningsNum,
    current_over: 0,
    current_ball: 0,
    innings: [
      ...innings,
      {
        id: `local-inn-${newInningsNum}`,
        match_id: prev.id,
        innings_number: newInningsNum,
        team_id: next.teamId,
        total_runs: 0,
        total_wickets: 0,
        total_balls: 0,
        total_overs: 0,
        is_completed: false,
        target_runs: next.target,
        extras_total: 0,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 0,
        extras_no_balls: 0,
        extras_penalties: 0,
      },
    ],
  };
}

/** The match with a super over begun on this device: who batted second bats first. */
export function matchWithSuperOver(prev: Match): Match {
  const innings = prev.innings ?? [];
  const number =
    Math.max(prev.current_innings ?? 2, ...innings.map((i) => i.innings_number)) + 1;
  return {
    ...prev,
    status: "live",
    current_innings: number,
    current_over: 0,
    current_ball: 0,
    winning_team_id: null,
    result_type: null,
    result_description: "Super Over in progress",
    innings: [
      ...innings.map((i) => (i.is_completed ? i : { ...i, is_completed: true })),
      {
        id: `local-super-over-${number}`,
        match_id: prev.id,
        innings_number: number,
        team_id: innings.find((i) => i.innings_number === 2)?.team_id ?? prev.team2_id,
        total_runs: 0,
        total_wickets: 0,
        total_balls: 0,
        total_overs: 0,
        is_completed: false,
        target_runs: null,
        extras_total: 0,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 0,
        extras_no_balls: 0,
        extras_penalties: 0,
        batting_performances: [],
        bowling_performances: [],
      },
    ],
  };
}

/** The match with `id` out in the innings in play. */
export const matchWithOut = (prev: Match, id: string): Match => ({
  ...prev,
  innings: prev.innings?.map((i) =>
    i.innings_number === prev.current_innings
      ? {
          ...i,
          batting_performances: i.batting_performances?.map((b) =>
            b.user_id === id ? { ...b, is_out: true, dismissal_type: "retired_out" } : b,
          ),
        }
      : i,
  ),
});

/** The match with `id` batting on alone in the innings in play (null: two are in), and by its rules from then on. */
export function matchWithLoneBatter(prev: Match, id: string | null): Match {
  const innings = prev.innings?.map((i) =>
    i.innings_number === prev.current_innings ? { ...i, lone_batter_id: id } : i,
  );
  return { ...prev, innings, ...(id && { last_man_stands: true }) };
}

/** Shown by the offline engine alone: neither predicted nor a correction of balls. */
export const inOfflineMode = (a: QueuedAction): boolean =>
  !a.instant && !isCorrection(a) && !isSquadAddition(a);

/**
 * The queued actions as the device replays them: a queued undo takes back
 * the queued ball-log entry before it, and what came after that entry (the
 * server's undo restores the crease and bowler it was recorded with), but no
 * correction of other balls. An undo of an entry the server already has
 * stays (the device cannot replay it).
 */
export function withoutUndone(actions: readonly QueuedAction[]): QueuedAction[] {
  const out: QueuedAction[] = [];
  for (const a of actions) {
    let at = out.length - 1;
    if (a.type === "undoLastBall") {
      while (at >= 0 && !LOG_ENTRY_TYPES.has(out[at]!.type)) at -= 1;
    }
    if (a.type === "undoLastBall" && at >= 0) {
      out.push(...out.splice(at).slice(1).filter(changesBalls));
    } else out.push(a);
  }
  return out;
}

/** An innings as it stood when it was ended on the device. */
type EndedInnings = Pick<
  NonNullable<Match["innings"]>[number],
  "innings_number" | "total_runs" | "total_wickets" | "total_balls"
>;

/** A local context with what its last delivery left to do (over, crease, innings). */
export type ReplayedContext = LocalScoringContext &
  Partial<DeliveryResult> & {
    lastOverBowlerId?: string | null;
    /** The innings that ended on the way here. */
    ended?: readonly EndedInnings[];
  };

/** What a delivery left to do, settled by what came after it. */
const SETTLED: Partial<ReplayedContext> = {
  lastOverBowlerId: null,
  overCompleted: false,
  needsBatsman: false,
  needsBowler: false,
  inningsCompleted: false,
  matchCompleted: false,
  resultDescription: null,
};

type ReplayStep<A extends QueuedAction = QueuedAction> = (
  ctx: ReplayedContext,
  action: A,
  match: DeviceInningsMatch | null,
) => ReplayedContext;

/** Each queued action on the local context, as the offline engine shows it. */
const REPLAY_STEPS: {
  [T in QueuedAction["type"]]?: ReplayStep<Extract<QueuedAction, { type: T }>>;
} = {
  recordBall: (ctx, { payload: p }) => {
    // Null: bowled to the last batter, on alone.
    const alone = p.nonStrikerId === null;
    const after = processDeliveryLocally(
      withPlayersIn(
        { ...ctx, loneBatterId: alone ? p.batsmanId : ctx.loneBatterId },
        {
          strikerId: p.batsmanId || ctx.strikerId,
          nonStrikerId: alone ? null : p.nonStrikerId || ctx.nonStrikerId,
          bowlerId: p.bowlerId || ctx.bowlerId,
        },
      ),
      p.event,
    );
    return { ...after, lastOverBowlerId: after.overCompleted ? p.bowlerId : ctx.lastOverBowlerId };
  },
  setBatsmen: (ctx, { payload: p }) => ({
    ...withBatters(ctx, p.strikerId, p.nonStrikerId),
    needsBatsman: false,
  }),
  setBowler: (ctx, { payload: p }) => ({
    ...withPlayersIn(ctx, { bowlerId: p.bowlerId }),
    needsBowler: false,
  }),
  reassignOverBowler: (ctx, { payload: p }) => ({ ...ctx, bowlerId: p.bowlerId }),
  // Of the over in play: they bowl on.
  correctOverBowler: (ctx, { payload: p }, match) =>
    p.overNumber === ctx.currentOver &&
    match?.innings?.find((i) => i.id === p.inningsId)?.innings_number === ctx.currentInnings
      ? { ...ctx, bowlerId: p.bowlerId }
      : ctx,
  replaceBatter: (ctx, { payload: p }) => {
    const swap = (x: string | null) => (x === p.fromId ? p.toId : x);
    // Whoever was recorded by mistake has nothing, should they come in later.
    const { batting, bowling } = ctx.figures ?? { batting: {}, bowling: {} };
    return {
      ...ctx,
      figures: { batting: { ...batting, [p.fromId]: [0, 0] }, bowling },
      strikerId: swap(ctx.strikerId),
      nonStrikerId: swap(ctx.nonStrikerId),
      loneBatterId: swap(ctx.loneBatterId ?? null),
    };
  },
  retireBatter: (ctx, { payload }) => retireLocally(ctx, payload),
  awardPenalty: (ctx, { payload }, match) => penaltyLocally(ctx, payload, match),
  endInnings: (ctx, _action, match) => ({
    ...endInningsLocally(
      ctx,
      match
        ? nextInningsOnDevice(match, ctx.currentInnings, ctx.totalRuns)
        : isChaseInnings(null, ctx.currentInnings)
          ? null
          : { target: ctx.totalRuns + 1 },
    ),
    ...SETTLED,
    ended: [
      ...(ctx.ended ?? []),
      {
        innings_number: ctx.currentInnings,
        total_runs: ctx.totalRuns,
        total_wickets: ctx.totalWickets,
        total_balls: ctx.totalBalls,
      },
    ],
  }),
  startSuperOver: (ctx) => ({
    ...ctx,
    ...SETTLED,
    currentInnings: (ctx.currentInnings ?? 2) + 1,
    currentOver: 0,
    currentBall: 0,
    totalRuns: 0,
    totalWickets: 0,
    totalBalls: 0,
    strikerId: null,
    nonStrikerId: null,
    bowlerId: null,
    targetRuns: null,
    oversPerInnings: 1,
    wicketsPerInnings: 2,
    deliveriesInOver: 0,
    figures: undefined,
    lastBatsOn: false,
    loneBatterId: null,
    loneBatterOut: false,
  }),
};

/**
 * The local context after the queued `actions`, replayed by the offline
 * engine from `start`, a state without them (never the screen's copy, which
 * already holds them). `match` names the batting side of each innings, the
 * device's own included.
 */
export function replayOnDevice(
  start: ReplayedContext,
  actions: readonly QueuedAction[],
  match: DeviceInningsMatch | null,
): ReplayedContext {
  let ctx: ReplayedContext = start;
  for (const action of actions) {
    const step = REPLAY_STEPS[action.type] as ReplayStep | undefined;
    if (step) ctx = step(ctx, action, match);
  }
  return ctx;
}

/**
 * The match with the innings that ended on the way to `ctx`, and the target
 * after them: a ball of theirs may have been corrected since.
 */
export const matchWithEnded = (prev: Match, ctx: ReplayedContext): Match => ({
  ...prev,
  innings: prev.innings?.map((i) =>
    i.innings_number === ctx.currentInnings
      ? { ...i, target_runs: ctx.targetRuns }
      : { ...i, ...ctx.ended?.find((e) => e.innings_number === i.innings_number) },
  ),
});

/** Whether the innings in play has ended on the way to `ctx`, and nothing opened after it (a chase). */
export const isEnded = (ctx: ReplayedContext): boolean =>
  ctx.ended?.at(-1)?.innings_number === ctx.currentInnings;

/** Whether two are the same score: innings, balls, runs and wickets. */
export const isSameScore = (a: LocalScoringContext, b: LocalScoringContext): boolean =>
  (["currentInnings", "totalBalls", "totalRuns", "totalWickets"] as const).every(
    (figure) => a[figure] === b[figure],
  );

/**
 * Which of `actions`, replayed from `start`, the score `shown` does not have:
 * those after the last it is level with. Null when it is level with none.
 */
export function missingFrom(
  shown: LocalScoringContext,
  start: ReplayedContext,
  actions: readonly QueuedAction[],
  match: DeviceInningsMatch | null,
): QueuedAction[] | null {
  let ctx = start;
  let level = isSameScore(ctx, shown) ? 0 : null;
  for (const [i, action] of actions.entries()) {
    ctx = replayOnDevice(ctx, [action], match);
    if (isSameScore(ctx, shown) && !isEnded(ctx)) level = i + 1;
  }
  return level === null ? null : actions.slice(level);
}

/**
 * Whether this device cannot tell who is in, and who bowls, once `correction`
 * is saved behind `rest`: it goes on into balls that wait, or moves the batters
 * or the over from under who was picked since the last of them (the server goes
 * by the balls then). `was`: what `rest` is counted from without it, `now`: with.
 */
export function leavesOpen(
  correction: QueuedUpdateBall | QueuedSwapBatters,
  was: ReplayedContext,
  now: ReplayedContext,
  rest: readonly QueuedAction[],
  match: DeviceInningsMatch | null,
): boolean {
  const goesOn =
    correction.type === "swapBatters"
      ? !correction.payload.toBallId
      : Boolean(correction.payload.laterBatterId);
  if (goesOn && rest.some((a) => LOG_ENTRY_TYPES.has(a.type))) return true;
  const settles = (a: QueuedAction) => LOG_ENTRY_TYPES.has(a.type) || a.type === "endInnings";
  const last = rest.map(settles).lastIndexOf(true) + 1;
  const at = (start: ReplayedContext) => {
    const ctx = replayOnDevice(start, rest.slice(0, last), match);
    return [ctx.strikerId, ctx.nonStrikerId, ctx.currentOver].join();
  };
  const isPick = (a: QueuedAction) => a.type === "setBatsmen" || a.type === "setBowler";
  // Runs to the batting side are in this innings' log: behind them the server turns no strike.
  const isInLog = (a: QueuedAction) =>
    a.type === "awardPenalty" && penaltyLocally(was, a.payload, match) !== was;
  return (rest.slice(last).some(isPick) || rest.some(isInLog)) && at(was) !== at(now);
}

/**
 * Whether `action` changed something that was there `before` it. Sent
 * without an answer, it cannot be taken back here: the server may have it,
 * and would refuse what is scored without: every ball after an End innings.
 * After a first pick nothing is lost: the next choice comes to the same.
 */
export function changesWhatWas(action: QueuedAction, before: ReplayedContext): boolean {
  switch (action.type) {
    case "setBatsmen":
      return Boolean(
        before.strikerId && (before.nonStrikerId || isAlone(before)) && !before.needsBatsman,
      );
    case "setBowler":
      return Boolean(before.bowlerId && !before.needsBowler);
    default:
      return !LOG_ENTRY_TYPES.has(action.type);
  }
}

/** The queued action an undo took back on this device, for the keypad's note. */
export function undoneOnDevice(
  action: QueuedAction,
  at: LocalScoringContext,
): UndoneBall | null {
  const where = { seq: -1, over: at.currentOver, ball: at.currentBall + 1 };
  const none = { bowlerId: null, nonStrikerId: null, isEvent: true };
  switch (action.type) {
    case "recordBall":
      return {
        ...where,
        bowlerId: action.payload.bowlerId,
        batsmanId: action.payload.batsmanId,
        nonStrikerId: action.payload.nonStrikerId,
        ...(action.payload.nonStrikerId === null && { alone: true }),
        event: action.payload.event,
        isEvent: false,
      };
    case "retireBatter":
      return {
        ...where,
        ...none,
        batsmanId: action.payload.playerId,
        event: {
          isWicket: true,
          dismissalType: action.payload.type,
          dismissedPlayerId: action.payload.playerId,
        },
      };
    case "awardPenalty":
      return {
        ...where,
        ...none,
        batsmanId: null,
        event: { extraType: action.payload.type, extras: action.payload.runs },
      };
    default:
      return null;
  }
}

/**
 * The match with an innings the device ended open again (its End innings
 * was undone before it was sent): the innings the device opened after it
 * goes.
 */
export function matchWithInningsReopened(prev: Match, inningsNumber: number): Match {
  return {
    ...prev,
    current_innings: inningsNumber,
    innings: (prev.innings ?? [])
      .filter((i) => i.innings_number <= inningsNumber)
      .map((i) =>
        i.innings_number === inningsNumber ? { ...i, is_completed: false } : i,
      ),
  };
}
