/**
 * Offline Scoring Engine
 * 
 * A pure module for processing cricket deliveries locally without side effects.
 * Calculates state transitions for scores, player stats, and match progression.
 */

import type { ScoringState } from "~/app/matches/types";
import { endsAfterBall, NON_BOWLER_DISMISSALS } from "~/lib/firebase/scoring/recompute";
import {
  inningsLimits,
  isDecidingInnings,
  lastBatsOn,
} from "~/lib/firebase/scoring/result";
import type { MatchesRow } from "~/lib/firebase/types";
import { inningsPerSideOf } from "~/lib/multi-innings";
import type { TeamPlayer } from "~/lib/match-types";

/** By player: a batter's runs and balls; a bowler's runs, legal balls and wickets. */
type Figures = Readonly<Record<string, readonly number[]>>;

/**
 * Context containing all state required to process a delivery.
 */
export interface LocalScoringContext {
  currentInnings: number;
  currentOver: number;
  currentBall: number; // 0-based within over
  totalRuns: number;
  totalWickets: number;
  totalBalls: number; // legal deliveries only
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  strikerRuns: number;
  strikerBalls: number;
  nonStrikerRuns: number;
  nonStrikerBalls: number;
  bowlerRunsConceded: number;
  bowlerBallsBowled: number; // legal balls only
  bowlerWickets: number;
  ballsPerOver: number;
  oversPerInnings: number;
  wicketsPerInnings: number;
  targetRuns: number | null;
  /**
   * The match's balls-faced rules (as the server's engine applies them):
   * a no-ball is faced unless switched off; a wide only when switched on.
   */
  noBallCountsAsFaced?: boolean;
  wideCountsAsFaced?: boolean;
  /**
   * The match's rules that give a wide's / no-ball's extras to the striker
   * as well (byes off a no-ball never are); off unless switched on.
   */
  wideRunsToBatter?: boolean;
  noBallExtrasToBatter?: boolean;
  /**
   * The match's cap on deliveries per over (`max_balls_per_over`: wides
   * and no-balls count; null or absent: none), and the deliveries of the
   * current over so far.
   */
  maxBallsPerOver?: number | null;
  deliveriesInOver?: number;
  /**
   * Innings each side bats (`innings_per_side`): 2 in a two-innings match,
   * whose 4th innings, not its 2nd, decides it. Absent: 1.
   */
  inningsPerSide?: 1 | 2;
  /** What those who are not in have in this innings: they may come back. */
  figures?: { batting: Figures; bowling: Figures };
  /** The last batter bats on alone in this innings (`last_man_stands`). */
  lastBatsOn?: boolean;
  /** Who does (`InningsRow.lone_batter_id`): once they are out, it is over. */
  loneBatterId?: string | null;
  /** Who is out in this innings, and how. */
  out?: Readonly<Record<string, string | null>>;
}

/** Whether the one who is in bats on alone: nobody is waited for. */
export const isAlone = (ctx: LocalScoringContext): boolean =>
  Boolean(ctx.loneBatterId && ctx.strikerId === ctx.loneBatterId && !ctx.nonStrikerId);

/** `ctx` once who is in has changed: who bats on alone now, as the engine has it (`loneBatterPatch`). */
export function withLoneBatter<C extends LocalScoringContext>(ctx: C): C {
  const { strikerId, nonStrikerId } = ctx;
  const one = strikerId ?? nonStrikerId;
  if (!one) return ctx;
  if (strikerId && nonStrikerId) return ctx.loneBatterId ? { ...ctx, loneBatterId: null } : ctx;
  const unasked = ctx.lastBatsOn && ctx.totalWickets >= ctx.wicketsPerInnings;
  if (!ctx.loneBatterId && !unasked) return ctx;
  const alone = { ...ctx, loneBatterId: one };
  return strikerId ? alone : withPlayersIn(alone, { strikerId: one, nonStrikerId: null });
}

/** `ctx` with who was picked to bat. `nonStrikerId` null: the striker bats on alone, and so does the last one from now on. */
export function withBatters<C extends LocalScoringContext>(
  ctx: C,
  strikerId: string,
  nonStrikerId: string | null,
): C {
  const now = withPlayersIn(ctx, { strikerId, nonStrikerId });
  return withLoneBatter(
    nonStrikerId ? now : { ...now, lastBatsOn: true, loneBatterId: strikerId },
  );
}

/** `ctx` with these players in, each with their own figures. Who leaves keeps theirs. */
export function withPlayersIn<C extends LocalScoringContext>(
  ctx: C,
  players: Partial<Pick<LocalScoringContext, "strikerId" | "nonStrikerId" | "bowlerId">>,
): C {
  const batting = {
    ...ctx.figures?.batting,
    ...(ctx.strikerId && { [ctx.strikerId]: [ctx.strikerRuns, ctx.strikerBalls] }),
    ...(ctx.nonStrikerId && { [ctx.nonStrikerId]: [ctx.nonStrikerRuns, ctx.nonStrikerBalls] }),
  };
  const bowling = {
    ...ctx.figures?.bowling,
    ...(ctx.bowlerId && {
      [ctx.bowlerId]: [ctx.bowlerRunsConceded, ctx.bowlerBallsBowled, ctx.bowlerWickets],
    }),
  };
  const now = { ...ctx, ...players, figures: { batting, bowling } };
  const [strikerRuns = 0, strikerBalls = 0] = batting[now.strikerId ?? ""] ?? [];
  const [nonStrikerRuns = 0, nonStrikerBalls = 0] = batting[now.nonStrikerId ?? ""] ?? [];
  const [bowlerRunsConceded = 0, bowlerBallsBowled = 0, bowlerWickets = 0] =
    bowling[now.bowlerId ?? ""] ?? [];
  return {
    ...now,
    strikerRuns,
    strikerBalls,
    nonStrikerRuns,
    nonStrikerBalls,
    bowlerRunsConceded,
    bowlerBallsBowled,
    bowlerWickets,
  };
}

/** Whether the context's innings decides the match when it ends. */
function decidesMatch(ctx: LocalScoringContext): boolean {
  return isDecidingInnings(
    { innings_per_side: ctx.inningsPerSide ?? 1 },
    ctx.currentInnings,
  );
}

/**
 * Extended context that also contains the resulting match state after the delivery.
 */
export interface DeliveryResult extends LocalScoringContext {
  overCompleted: boolean;
  needsBatsman: boolean;
  needsBowler: boolean;
  inningsCompleted: boolean;
  matchCompleted: boolean;
  resultDescription: string | null;
}

/**
 * Simplified event representing a single delivery.
 */
export interface BallInput {
  runsScored?: number;  // runs by batsman
  extras?: number;      // extra runs
  extraType?: 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'penalty' | 'bonus' | null;
  isWicket?: boolean;
  dismissalType?: string | null;
  dismissedPlayerId?: string | null;
  /** On a no-ball: the runs completed were byes / leg byes (in `extras`). */
  noBallRuns?: 'bat' | 'bye' | 'leg_bye' | null;
}

/**
 * Structure of match data expected by the helper function.
 */
export interface MatchLike {
  current_innings: number;
  current_over: number;
  current_ball: number;
  /** Null in a two-innings match with no overs limit (a Test). */
  overs_per_innings: number | null;
  balls_per_over?: number | null;
  innings_per_side?: number | null;
  match_format?: string | null;
  dls_revision?: MatchesRow["dls_revision"];
  max_balls_per_over?: number | null;
  wickets_per_innings?: number | null;
  noball_counts_as_ball_faced?: boolean | null;
  wide_counts_as_ball_faced?: boolean | null;
  wide_runs_to_batsman?: boolean | null;
  noball_extras_to_batsman?: boolean | null;
  last_man_stands?: boolean | null;
  innings?: Array<{
    innings_number: number;
    total_runs: number;
    total_wickets: number;
    total_balls: number;
    target_runs?: number | null;
    lone_batter_id?: string | null;
    batting_performances?: Array<{
      user_id: string;
      runs_scored: number;
      balls_faced: number;
      is_out?: boolean | null;
      dismissal_type?: string | null;
    }>;
    bowling_performances?: Array<{
      user_id: string;
      runs_conceded: number;
      balls_bowled: number;
      wickets_taken: number;
    }>;
  }>;
}

/** Whether a ball counts towards the cap on deliveries (penalty / bonus runs do not). */
function isDelivery(ball: BallInput): boolean {
  return ball.extraType !== "penalty" && ball.extraType !== "bonus";
}

/**
 * Counts `ball` among the over's deliveries and, at the cap on deliveries
 * (`max_balls_per_over`) before the over's legal balls are bowled, ends the
 * over as the server's engine does: it counts as complete, for the innings
 * and for its bowler, so the next ball starts the next over.
 */
function endAtCap(ctx: LocalScoringContext, ball: BallInput): void {
  if (!isDelivery(ball)) return;
  ctx.deliveriesInOver = (ctx.deliveriesInOver ?? 0) + 1;
  const cap = ctx.maxBallsPerOver;
  if (cap == null || ctx.deliveriesInOver < cap) return;
  const rest = ctx.ballsPerOver - ctx.currentBall;
  if (rest <= 0) return;
  ctx.totalBalls += rest;
  ctx.bowlerBallsBowled += rest;
  ctx.currentBall = ctx.ballsPerOver;
}

/** Whether the side is all out, as the engine has it (`inningsComplete`). */
function isAllOut(ctx: LocalScoringContext): boolean {
  if (ctx.loneBatterId) return ctx.loneBatterId in (ctx.out ?? {});
  const batsOn = ctx.lastBatsOn && (ctx.strikerId ?? ctx.nonStrikerId) !== null;
  return ctx.totalWickets >= ctx.wicketsPerInnings && !batsOn;
}

/** Whether the innings is over: all out, its overs bowled, or the target reached. */
export function isInningsOver(ctx: LocalScoringContext): boolean {
  const isOversExhausted =
    ctx.oversPerInnings > 0 &&
    (ctx.totalBalls >= ctx.oversPerInnings * ctx.ballsPerOver ||
      (ctx.currentOver >= ctx.oversPerInnings && ctx.currentBall === 0));
  const isTargetChased =
    ctx.targetRuns !== null && ctx.totalRuns >= ctx.targetRuns;
  return isAllOut(ctx) || isOversExhausted || isTargetChased;
}

/**
 * Processes a single cricket delivery and returns the next scoring context state.
 * 
 * @param ctx The current scoring context state before the delivery
 * @param ball Information about the delivery
 * @returns The resulting delivery state including match progression flags
 */
export function processDeliveryLocally(ctx: LocalScoringContext, ball: BallInput): DeliveryResult {
  // Guard: If innings or match is already completed, do not allow further deliveries
  if (isInningsOver(ctx)) {
    const inningsCompleted = true;
    const matchCompleted = decidesMatch(ctx);
    let resultDescription = null;
    if (matchCompleted && ctx.targetRuns !== null) {
      if (ctx.totalRuns >= ctx.targetRuns) {
        resultDescription = `Batting team won by ${ctx.wicketsPerInnings - ctx.totalWickets} wickets`;
      } else if (ctx.totalRuns === ctx.targetRuns - 1) {
        resultDescription = "Match tied";
      } else {
        resultDescription = `Bowling team won by ${ctx.targetRuns - 1 - ctx.totalRuns} runs`;
      }
    } else if (matchCompleted) {
      resultDescription = "Match completed";
    }

    return {
      ...ctx,
      overCompleted: false,
      needsBatsman: false,
      needsBowler: false,
      inningsCompleted,
      matchCompleted,
      resultDescription,
    };
  }

  let newCtx = { ...ctx };
  // Whoever bats on alone faces the next ball too.
  const alone = isAlone(ctx);
  
  let isLegal = true;
  let runsToTotal = 0;
  let runsToBatsman = 0;
  let runsToBowler = 0;
  let ballsToBatsman = 1;

  const runsScored = ball.runsScored || 0;
  const extras = ball.extras || 0;

  if (ball.extraType === 'wide') {
    isLegal = false;
    runsToTotal = extras;
    runsToBowler = extras;
    runsToBatsman = runsScored + (ctx.wideRunsToBatter ? extras : 0);
    ballsToBatsman = ctx.wideCountsAsFaced ? 1 : 0;
  } else if (ball.extraType === 'no_ball') {
    isLegal = false;
    // Byes off a no-ball: in `extras` after the penalty, not the bowler's.
    const byes =
      ball.noBallRuns === 'bye' || ball.noBallRuns === 'leg_bye'
        ? Math.max(0, extras - 1)
        : 0;
    runsToTotal = extras + runsScored;
    runsToBowler = extras - byes + runsScored;
    runsToBatsman =
      runsScored + (ctx.noBallExtrasToBatter ? extras - byes : 0);
    // The striker received it (unless the match leaves no-balls out).
    ballsToBatsman = ctx.noBallCountsAsFaced === false ? 0 : 1;
  } else if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    isLegal = true;
    runsToTotal = extras;
    runsToBowler = 0; // Byes and leg byes don't count against bowler
    runsToBatsman = 0;
  } else if (ball.extraType === 'penalty' || ball.extraType === 'bonus') {
    isLegal = false;
    runsToTotal = extras;
    runsToBowler = 0;
    runsToBatsman = 0;
    ballsToBatsman = 0;
  } else {
    // Normal legal delivery
    isLegal = true;
    runsToTotal = runsScored;
    runsToBowler = runsScored;
    runsToBatsman = runsScored;
  }

  // Update total scores
  newCtx.totalRuns += runsToTotal;
  
  // Update striker stats
  newCtx.strikerRuns += runsToBatsman;
  newCtx.strikerBalls += ballsToBatsman;
  
  // Update bowler stats
  newCtx.bowlerRunsConceded += runsToBowler;

  if (isLegal) {
    newCtx.totalBalls += 1;
    newCtx.currentBall += 1;
    newCtx.bowlerBallsBowled += 1;
  }
  endAtCap(newCtx, ball);

  const dismissedId = ball.isWicket ? (ball.dismissedPlayerId ?? ctx.strikerId) : null;
  if (ball.isWicket) {
    const isRetiredHurt = ball.dismissalType === "retired_hurt";
    if (!isRetiredHurt) {
      newCtx.totalWickets += 1;
      if (dismissedId) newCtx.out = { ...ctx.out, [dismissedId]: ball.dismissalType ?? null };
    }

    if (!NON_BOWLER_DISMISSALS.has(ball.dismissalType ?? "")) {
      newCtx.bowlerWickets += 1;
    }
  }

  // Who is where after it, by the server engine's own rule
  const ends = endsAfterBall(
    {
      batsman_id: ctx.strikerId,
      non_striker_id: ctx.nonStrikerId,
      alone,
      runs_scored: ball.runsScored,
      extras: ball.extras,
      extra_type: ball.extraType,
      no_ball_runs: ball.noBallRuns,
      is_wicket: ball.isWicket ?? false,
      dismissal_type: ball.dismissalType ?? null,
    },
    dismissedId,
  );
  newCtx = withPlayersIn(newCtx, { strikerId: ends.striker, nonStrikerId: ends.nonStriker });

  let overCompleted = false;
  let needsBowler = false;

  // Over completion logic (only for legal deliveries)
  if (newCtx.currentBall >= newCtx.ballsPerOver) {
    overCompleted = true;
    newCtx.currentOver += 1;
    newCtx.currentBall = 0;
    newCtx.deliveriesInOver = 0;
    needsBowler = true;
    
    // End of over strike rotation
    newCtx = withPlayersIn(newCtx, {
      strikerId: newCtx.nonStrikerId,
      nonStrikerId: newCtx.strikerId,
    });
  }
  // (Whoever bats on alone faces on, whatever was turned.)
  newCtx = withLoneBatter(newCtx);

  // Innings completion conditions
  let inningsCompleted = false;
  
  if (isAllOut(newCtx)) {
    inningsCompleted = true; // All out
  } else if (
    newCtx.oversPerInnings > 0 &&
    (newCtx.totalBalls >= newCtx.oversPerInnings * newCtx.ballsPerOver ||
      (overCompleted && newCtx.currentOver >= newCtx.oversPerInnings))
  ) {
    inningsCompleted = true; // Overs exhausted
  } else if (newCtx.targetRuns !== null && newCtx.totalRuns >= newCtx.targetRuns) {
    inningsCompleted = true; // Target chased
  }

  let needsBatsman = false;
  if (
    !inningsCompleted &&
    !isAlone(newCtx) &&
    (ball.isWicket || newCtx.strikerId === null || newCtx.nonStrikerId === null)
  ) {
    needsBatsman = true;
  }

  // Match completion logic
  let matchCompleted = false;
  let resultDescription = null;

  if (inningsCompleted && decidesMatch(newCtx)) {
    matchCompleted = true;
    if (newCtx.targetRuns !== null) {
      if (newCtx.totalRuns >= newCtx.targetRuns) {
        resultDescription = `Batting team won by ${newCtx.wicketsPerInnings - newCtx.totalWickets} wickets`;
      } else if (newCtx.totalRuns === newCtx.targetRuns - 1) {
        resultDescription = 'Match tied';
      } else {
        resultDescription = `Bowling team won by ${newCtx.targetRuns - 1 - newCtx.totalRuns} runs`;
      }
    } else {
      resultDescription = 'Match completed';
    }
  }

  return {
    ...newCtx,
    overCompleted,
    needsBatsman,
    needsBowler,
    inningsCompleted,
    matchCompleted,
    resultDescription
  };
}

/**
 * Helper to construct a local scoring context from existing match data.
 * 
 * @param match The base match state
 * @param strikerId The active striker's ID
 * @param nonStrikerId The active non-striker's ID
 * @param bowlerId The active bowler's ID
 * @param deliveriesInOver Deliveries of the current over so far (for the cap)
 * @returns An initialized LocalScoringContext ready for processDeliveryLocally
 */
export function buildContextFromMatch(
  match: MatchLike,
  strikerId: string | null,
  nonStrikerId: string | null,
  bowlerId: string | null,
  deliveriesInOver = 0,
): LocalScoringContext {
  const innings = match.innings?.find((i) => i.innings_number === match.current_innings);
  const rules = {
    balls_per_over: match.balls_per_over ?? null,
    overs_per_innings: match.overs_per_innings,
    wickets_per_innings: match.wickets_per_innings ?? null,
    dls_revision: match.dls_revision ?? null,
    innings_per_side: match.innings_per_side ?? null,
    match_format: match.match_format ?? null,
    last_man_stands: match.last_man_stands ?? null,
  };
  const limits = inningsLimits(rules, match.current_innings ?? 1);

  let strikerRuns = 0;
  let strikerBalls = 0;
  let nonStrikerRuns = 0;
  let nonStrikerBalls = 0;

  if (innings?.batting_performances) {
    const strikerPerf = innings.batting_performances.find(p => p.user_id === strikerId);
    if (strikerPerf) {
      strikerRuns = strikerPerf.runs_scored;
      strikerBalls = strikerPerf.balls_faced;
    }
    const nonStrikerPerf = innings.batting_performances.find(p => p.user_id === nonStrikerId);
    if (nonStrikerPerf) {
      nonStrikerRuns = nonStrikerPerf.runs_scored;
      nonStrikerBalls = nonStrikerPerf.balls_faced;
    }
  }

  let bowlerRuns = 0;
  let bowlerBalls = 0;
  let bowlerWickets = 0;

  if (innings?.bowling_performances) {
    const bowlerPerf = innings.bowling_performances.find(p => p.user_id === bowlerId);
    if (bowlerPerf) {
      bowlerRuns = bowlerPerf.runs_conceded;
      bowlerBalls = bowlerPerf.balls_bowled;
      bowlerWickets = bowlerPerf.wickets_taken;
    }
  }

  return withLoneBatter({
    currentInnings: match.current_innings ?? 1,
    currentOver: match.current_over ?? 0,
    currentBall: match.current_ball ?? 0,
    totalRuns: innings?.total_runs || 0,
    totalWickets: innings?.total_wickets || 0,
    totalBalls: innings?.total_balls || 0,
    strikerId,
    nonStrikerId,
    bowlerId,
    strikerRuns,
    strikerBalls,
    nonStrikerRuns,
    nonStrikerBalls,
    bowlerRunsConceded: bowlerRuns,
    bowlerBallsBowled: bowlerBalls,
    bowlerWickets,
    ballsPerOver: match.balls_per_over || 6,
    // The engine's limits (a super over: one over, two wickets); 0 overs
    // for an innings with no limit (a Test).
    oversPerInnings: Number.isFinite(limits.maxBalls)
      ? limits.maxBalls / limits.ballsPerOver
      : 0,
    wicketsPerInnings: limits.wicketsCap,
    inningsPerSide: inningsPerSideOf(match),
    noBallCountsAsFaced: match.noball_counts_as_ball_faced !== false,
    wideCountsAsFaced: Boolean(match.wide_counts_as_ball_faced),
    wideRunsToBatter: Boolean(match.wide_runs_to_batsman),
    noBallExtrasToBatter: Boolean(match.noball_extras_to_batsman),
    targetRuns: innings?.target_runs || null,
    lastBatsOn: lastBatsOn(rules, match.current_innings ?? 1),
    loneBatterId: innings?.lone_batter_id ?? null,
    out: Object.fromEntries(
      (innings?.batting_performances ?? [])
        .filter((b) => b.is_out)
        .map((b) => [b.user_id, b.dismissal_type ?? null]),
    ),
    maxBallsPerOver: match.max_balls_per_over ?? null,
    deliveriesInOver,
    figures: {
      batting: Object.fromEntries(
        (innings?.batting_performances ?? []).map((b) => [b.user_id, [b.runs_scored, b.balls_faced]]),
      ),
      bowling: Object.fromEntries(
        (innings?.bowling_performances ?? []).map((b) => [
          b.user_id,
          [b.runs_conceded, b.balls_bowled, b.wickets_taken],
        ]),
      ),
    },
  });
}

/**
 * The deliveries among an over's balls, as the cap counts them: wides and
 * no-balls do; retirements and penalty / bonus runs (logged between
 * deliveries) do not.
 */
export function deliveriesIn(
  balls: ReadonlyArray<{ bowler_id?: string | null; extra_type?: string | null }>,
): number {
  return balls.filter(
    (b) =>
      Boolean(b.bowler_id) &&
      b.extra_type !== "penalty" &&
      b.extra_type !== "bonus",
  ).length;
}

/**
 * Converts a DeliveryResult from the local scoring engine into a DB-shaped ScoringState
 * compatible with the UI optimistically updating state.
 */
export function deliveryResultToScoringState(
  res: LocalScoringContext & Partial<DeliveryResult>,
  prevBowlerId: string | null,
  battingPlayers: TeamPlayer[],
  bowlingPlayers: TeamPlayer[],
  ball?: BallInput,
): ScoringState {
  const striker = battingPlayers.find((p) => p.user_id === res.strikerId);
  const nonStriker = battingPlayers.find((p) => p.user_id === res.nonStrikerId);
  const bowler = bowlingPlayers.find(
    (p) => p.user_id === (res.bowlerId ?? prevBowlerId),
  );

  const bowlerOvers =
    Math.floor(res.bowlerBallsBowled / res.ballsPerOver) +
    (res.bowlerBallsBowled % res.ballsPerOver) / 10;

  const isCompleted = res.matchCompleted ?? false;
  const inningsCompleted = res.inningsCompleted ?? false;
  const needsBowler = !inningsCompleted && (res.needsBowler ?? false);
  const needsBatsman =
    !inningsCompleted &&
    !isAlone(res) &&
    ((res.needsBatsman ?? false) || res.strikerId === null || res.nonStrikerId === null);
  const overCompleted = res.overCompleted ?? false;

  return {
    ok: true,
    status: isCompleted ? "completed" : "live",
    current_innings: res.currentInnings,
    current_over: res.currentOver,
    current_ball: res.currentBall,
    total_runs: res.totalRuns,
    total_wickets: res.totalWickets,
    total_balls: res.totalBalls,
    target_runs: res.targetRuns,
    is_completed: isCompleted,
    striker_id: res.strikerId,
    non_striker_id: res.nonStrikerId,
    lone_batter_id: res.loneBatterId ?? null,
    out: Object.entries(res.out ?? {}).map(([id, how]) => {
      const [runs = 0, balls = 0] = res.figures?.batting[id] ?? [];
      return { user_id: id, dismissal_type: how, runs_scored: runs, balls_faced: balls };
    }),
    striker_name: striker?.user?.full_name ?? (res.strikerId ? "Striker" : null),
    non_striker_name: nonStriker?.user?.full_name ?? (res.nonStrikerId ? "Non-Striker" : null),
    striker_runs: res.strikerId ? res.strikerRuns : null,
    striker_balls: res.strikerId ? res.strikerBalls : null,
    non_striker_runs: res.nonStrikerId ? res.nonStrikerRuns : null,
    non_striker_balls: res.nonStrikerId ? res.nonStrikerBalls : null,
    needs_batsman: needsBatsman,
    needs_bowler: needsBowler,
    bowler_id: needsBowler ? null : res.bowlerId,
    bowler_name: bowler?.user?.full_name ?? "Bowler",
    bowler_overs: bowlerOvers,
    bowler_maidens: 0,
    bowler_runs: res.bowlerRunsConceded,
    bowler_wickets: res.bowlerWickets,
    last_bowler_id: needsBowler ? prevBowlerId : undefined,
    last_bowler_name: bowler?.user?.full_name ?? "Bowler",
    last_bowler_overs: bowlerOvers,
    last_bowler_maidens: 0,
    last_bowler_runs: res.bowlerRunsConceded,
    last_bowler_wickets: res.bowlerWickets,
    over_completed: overCompleted,
    last_over_bowler_id: overCompleted ? prevBowlerId : undefined,
    innings_completed: inningsCompleted,
    match_completed: isCompleted,
    result_description: res.resultDescription ?? null,
    innings_break: inningsCompleted && !isCompleted,
    runs_scored: ball ? (ball.runsScored ?? 0) : null,
    extras: ball ? (ball.extras ?? 0) : null,
    extra_type: ball?.extraType ?? null,
    is_wicket: ball?.isWicket ?? null,
    dismissal_type: ball?.dismissalType ?? null,
  };
}
