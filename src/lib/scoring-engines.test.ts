/**
 * The phone's scoring engine (`offline-scoring-engine`) against the
 * server's: the same balls under every combination of the match's rules
 * must leave the same score, the same batters' and bowler's figures and the
 * same two at the crease, or the screen shows figures the save then changes.
 * Then random matches where the last batter bats on alone, through the steps
 * the phone replays without a signal.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { replayOnDevice, type ReplayedContext } from "~/app/matches/[id]/score/saving/on-device";
import {
  buildContextFromMatch,
  deliveriesIn,
  isInningsOver,
  processDeliveryLocally,
  type BallInput,
  type MatchLike,
} from "./offline-scoring-engine";
import type { QueuedAction } from "./offline-queue";
import { recordBallArgsOf } from "./scoring-prediction";
import {
  awardPenaltyRuns,
  recordBall,
  replaceBatter,
  retireBatter,
  setCurrentBatsmen,
  setCurrentBowler,
} from "./firebase/rpc/scoring";
import { DbQueryError } from "./firebase/query-builder";
import { A, B, syntheticTables } from "./firebase/scoring/__fixtures__/golden";
import { stage2Driver } from "./firebase/scoring/__fixtures__/stage2";
import type { InningsRow, MatchesRow } from "./firebase/types";

const RULES = [
  "wide_runs_to_batsman",
  "noball_extras_to_batsman",
  "wide_counts_as_ball_faced",
  "noball_counts_as_ball_faced",
] as const;

/** Each delivery a keypad can send that is not a wicket. */
const BALLS: BallInput[] = [
  { runsScored: 0 },
  { runsScored: 1 },
  { runsScored: 4 },
  { extras: 1, extraType: "wide" },
  { extras: 2, extraType: "wide" },
  { extras: 5, extraType: "wide" },
  { extras: 1, extraType: "no_ball" },
  { runsScored: 1, extras: 1, extraType: "no_ball" },
  { runsScored: 6, extras: 1, extraType: "no_ball" },
  { extras: 2, extraType: "no_ball", noBallRuns: "bye" },
  { extras: 3, extraType: "no_ball", noBallRuns: "leg_bye" },
  { extras: 1, extraType: "bye" },
  { extras: 3, extraType: "leg_bye" },
];

interface Perf {
  user_id: string;
  runs_scored: number;
  balls_faced: number;
}

interface Bowling {
  user_id: string;
  runs_conceded: number;
  balls_bowled: number;
  wickets_taken: number;
}

/** What both engines say after every ball of an innings' first overs. */
async function compare(rules: Partial<MatchesRow>, balls: BallInput[]) {
  const side = stage2Driver(
    syntheticTables({ overs_per_innings: 20, ...rules }),
  );
  const match = () =>
    side.ds.all("matches").find((m) => m.id === "M") as unknown as MatchesRow;
  const innings = () =>
    side.ds.all("innings")[0] as unknown as {
      total_runs: number;
      total_wickets: number;
      total_balls: number;
      batting: Perf[];
      bowling: Bowling[];
    };
  let crease = { striker: "a1", nonStriker: "a2", over: 0, ball: 0 };
  let bowler = "b1";
  await setCurrentBatsmen(side.ctx, "M", crease.striker, crease.nonStriker);
  await setCurrentBowler(side.ctx, "M", bowler);
  let inOver: { bowler_id: string; extra_type: string | null }[] = [];
  for (const [n, ball] of balls.entries()) {
    const before = innings();
    const context = buildContextFromMatch(
      {
        ...match(),
        current_innings: 1,
        current_over: crease.over,
        current_ball: crease.ball,
        innings: [
          {
            innings_number: 1,
            total_runs: before.total_runs,
            total_wickets: before.total_wickets,
            total_balls: before.total_balls,
            batting_performances: before.batting,
            bowling_performances: before.bowling,
          },
        ],
      } as unknown as MatchLike,
      crease.striker,
      crease.nonStriker,
      bowler,
      deliveriesIn(inOver),
    );
    const phone = processDeliveryLocally(context, ball);
    const server = await recordBall(side.ctx, {
      p_match_id: "M",
      p_batsman_id: crease.striker,
      p_non_striker_id: crease.nonStriker,
      p_bowler_id: bowler,
      p_runs_scored: ball.runsScored ?? 0,
      p_extras: ball.extras ?? 0,
      p_extra_type: ball.extraType ?? null,
      p_no_ball_runs: ball.noBallRuns ?? null,
    } as never);
    const after = innings();
    const of = (id: string | null) => {
      const p = after.batting.find((b) => b.user_id === id);
      return { runs: p?.runs_scored ?? 0, balls: p?.balls_faced ?? 0 };
    };
    const figures = after.bowling.find((b) => b.user_id === bowler)!;
    expect(
      {
        runs: phone.totalRuns,
        balls: phone.totalBalls,
        over: phone.currentOver,
        ball: phone.currentBall,
        striker: phone.strikerId,
        nonStriker: phone.nonStrikerId,
        strikerFigures: { runs: phone.strikerRuns, balls: phone.strikerBalls },
        nonStrikerFigures: {
          runs: phone.nonStrikerRuns,
          balls: phone.nonStrikerBalls,
        },
        bowler: { runs: phone.bowlerRunsConceded, balls: phone.bowlerBallsBowled },
      },
      `ball ${n + 1}: ${JSON.stringify(ball)} under ${JSON.stringify(rules)}`,
    ).toEqual({
      runs: after.total_runs,
      balls: after.total_balls,
      over: server.current_over,
      ball: server.current_ball,
      striker: server.striker_id,
      nonStriker: server.non_striker_id,
      strikerFigures: of(server.striker_id ?? null),
      nonStrikerFigures: of(server.non_striker_id ?? null),
      bowler: { runs: figures.runs_conceded, balls: figures.balls_bowled },
    });
    inOver = phone.overCompleted
      ? []
      : [...inOver, { bowler_id: bowler, extra_type: ball.extraType ?? null }];
    crease = {
      striker: server.striker_id!,
      nonStriker: server.non_striker_id!,
      over: server.current_over!,
      ball: server.current_ball!,
    };
    if (phone.overCompleted) {
      bowler = bowler === "b1" ? "b2" : "b1";
      await setCurrentBowler(side.ctx, "M", bowler);
    }
  }
}

/** Random numbers that repeat (a fixed seed), so a failure can be run again. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** A repeatable shuffle. */
function shuffled(seed: number, length: number): BallInput[] {
  const next = random(seed);
  return Array.from(
    { length },
    () => BALLS[Math.floor(next() * BALLS.length)]!,
  );
}

type Action<T extends QueuedAction["type"]> = Extract<QueuedAction, { type: T }>["payload"];

/**
 * A match of two innings where the last batter bats on alone, by the rule or
 * on the scorer's word: each step by the engine, and on the phone, which goes
 * on from its own score. Both must say the same after it, and so must the
 * score read from the documents. How often a ball was bowled to somebody alone.
 */
async function playAlone(seed: number): Promise<number> {
  const next = random(seed);
  const chance = (p: number) => next() < p;
  const any = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const { ds, ctx } = stage2Driver(
    syntheticTables({
      overs_per_innings: any([2, 4]),
      wickets_per_innings: any([1, 2, 3, 10]),
      last_man_stands: chance(0.6),
      max_balls_per_over: any([null, null, 7]),
    }),
  );
  const now = () => {
    const match = ds.all("matches").find((m) => m.id === "M") as unknown as MatchesRow;
    const all = (ds.all("innings") as unknown as InningsRow[]).sort((a, b) => a.innings_number! - b.innings_number!);
    const innings = all.find((i) => i.innings_number === match.current_innings)!;
    const overs = ds.all("overs") as unknown as { innings_id: string; over_number: number; balls: [] }[];
    const crease = innings.batting!.filter((b) => b.is_current_batsman);
    const striker = crease.find((b) => b.is_striker)?.user_id ?? null;
    const nonStriker = crease.find((b) => !b.is_striker)?.user_id ?? null;
    const bpo = match.balls_per_over ?? 6;
    const over = Math.floor(innings.total_balls! / bpo);
    const screen = {
      ...match,
      current_over: over,
      current_ball: innings.total_balls! % bpo,
      innings: all.map((i) => ({ ...i, batting_performances: i.batting, bowling_performances: i.bowling })),
    };
    const bowler = innings.bowling!.find((b) => b.is_current_bowler)?.user_id ?? null;
    const inOver = overs.find((o) => o.innings_id === innings.id && o.over_number === over)?.balls ?? [];
    return { match, screen, innings, striker, nonStriker, bowler, inOver };
  };
  const read = () => {
    const { screen, striker, nonStriker, bowler, inOver } = now();
    return buildContextFromMatch(screen as unknown as MatchLike, striker, nonStriker, bowler, deliveriesIn(inOver));
  };
  const said = (at: ReplayedContext) => ({
    innings: at.currentInnings,
    runs: at.totalRuns,
    wickets: at.totalWickets,
    balls: at.totalBalls,
    over: [at.currentOver, at.currentBall],
    target: at.targetRuns,
    crease: [at.strikerId, at.nonStrikerId],
    alone: at.loneBatterId ?? null,
    striker: [at.strikerRuns, at.strikerBalls],
    nonStriker: [at.nonStrikerRuns, at.nonStrikerBalls],
    over_: isInningsOver(at),
  });

  let phone: ReplayedContext = read();
  let lone = 0;
  const step = async <T extends QueuedAction["type"]>(type: T, payload: Action<T>, byTheEngine: () => Promise<unknown>) => {
    const before = now();
    try {
      await byTheEngine();
    } catch (err) {
      // Refused (somebody who has not batted yet cannot be replaced).
      if (!(err instanceof DbQueryError)) throw err;
      return true;
    }
    const act = (action: object) => {
      phone = replayOnDevice(phone, [{ queueId: "q", matchId: "M", enqueuedAt: 0, ...action } as QueuedAction], before.screen as never);
    };
    act({ type, payload });
    const at = `match ${seed}, ${before.innings.innings_number}: ${type} ${JSON.stringify(payload)}`;
    const after = now();
    const ended = after.match.status !== "live" || after.match.current_innings !== before.match.current_innings;
    expect(isInningsOver(phone), `${at}: over`).toBe(ended);
    if (after.match.status !== "live") return false;
    if (ended) act({ type: "endInnings", payload: {} });
    expect(said(phone), at).toEqual(said(read()));
    return true;
  };

  for (let n = 0; n < 200; n += 1) {
    const { innings, striker, nonStriker, bowler } = now();
    const [bats, bowls] = innings.team_id === "TA" ? [A, B] : [B, A];
    const free = bats.filter((id) => !innings.batting!.some((b) => b.user_id === id && (b.is_out || b.is_current_batsman)));
    const alone = Boolean(striker && !nonStriker && innings.lone_batter_id === striker);
    const one = striker ?? nonStriker;
    const pick = (strikerId: string, nonStrikerId: string | null) =>
      step("setBatsmen", { strikerId, nonStrikerId }, () => setCurrentBatsmen(ctx, "M", strikerId, nonStrikerId));
    let goesOn: boolean;
    if (!one || (!alone && !(striker && nonStriker)) || (alone && free.length && chance(0.04))) {
      const both = [striker ?? any(free), nonStriker ?? free.at(-1)!] as const;
      const goesAlone = !alone && one && (!free.length || chance(0.5));
      goesOn = await (goesAlone ? pick(one, null) : chance(0.5) ? pick(...both) : pick(both[1], both[0]));
    } else if (!bowler) {
      const last = innings.last_over_bowler_id;
      const bowlerId = any(bowls.filter((id) => id !== last));
      goesOn = await step("setBowler", { bowlerId }, () => setCurrentBowler(ctx, "M", bowlerId));
    } else if (chance(0.04)) {
      const type = any(["retired_hurt", "retired_out"] as const);
      const playerId = nonStriker && chance(0.5) ? nonStriker : striker!;
      goesOn = await step("retireBatter", { playerId, type }, () =>
        retireBatter(ctx, { p_match_id: "M", p_player_id: playerId, p_type: type }));
    } else if (chance(0.03)) {
      goesOn = await step("awardPenalty", { teamId: innings.team_id!, runs: 5, type: "penalty", reason: "" }, () =>
        awardPenaltyRuns(ctx, { p_match_id: "M", p_runs: 5, p_type: "penalty" }));
    } else if (chance(0.03) && !innings.batting!.some((b) => b.is_current_batsman && b.dismissal_type)) {
      // (Somebody back in who has not faced a ball since they retired: the engine asks for them again.)
      const [fromId, toId] = [striker!, any(free)];
      goesOn = await step("replaceBatter", { fromId, toId }, () =>
        replaceBatter(ctx, { p_match_id: "M", p_from_id: fromId, p_to_id: toId }));
    } else {
      const out = chance(alone ? 0.06 : 0.2) ? any(["bowled", "run_out", "retired_hurt"]) : null;
      const event = {
        ...(out === "bowled" ? { runsScored: 0 } : any(BALLS)),
        ...(out && {
          isWicket: true,
          dismissalType: out,
          dismissedPlayerId: nonStriker && out !== "bowled" && chance(0.5) ? nonStriker : striker,
        }),
      };
      const payload = { matchId: "M", bowlerId: bowler, batsmanId: striker!, nonStrikerId: nonStriker, event } as Action<"recordBall">;
      if (alone) lone += 1;
      goesOn = await step("recordBall", payload, () => recordBall(ctx, recordBallArgsOf("M", payload)));
    }
    if (!goesOn) break;
  }
  return lone;
}

const combinations = Array.from({ length: 2 ** RULES.length }, (_, bits) =>
  Object.fromEntries(RULES.map((r, i) => [r, Boolean(bits & (1 << i))])),
) as Partial<MatchesRow>[];

describe("the phone's engine and the server's", () => {
  it.each(combinations)("agree on every delivery under %o", async (rules) => {
    await compare(rules, BALLS);
    await compare(rules, shuffled(7, 40));
  });

  it("agree when the over is capped", async () => {
    await compare(
      { max_balls_per_over: 7, wide_runs_to_batsman: true },
      shuffled(11, 40),
    );
  });

  it("agree in random matches where the last batter bats on alone", async () => {
    let lone = 0;
    for (let seed = 1; seed <= 40; seed += 1) lone += await playAlone(seed);
    expect(lone).toBeGreaterThan(300);
  });

  it("agree when the rules were never set", async () => {
    await compare(
      Object.fromEntries(RULES.map((r) => [r, null])) as Partial<MatchesRow>,
      shuffled(13, 40),
    );
  });
});
