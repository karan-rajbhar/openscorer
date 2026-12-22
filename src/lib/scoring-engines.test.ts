/**
 * The phone's scoring engine (`offline-scoring-engine`) against the
 * server's: the same balls under every combination of the match's rules
 * must leave the same score, the same batters' and bowler's figures and the
 * same two at the crease, or the screen shows figures the save then changes.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildContextFromMatch,
  deliveriesIn,
  processDeliveryLocally,
  type BallInput,
  type MatchLike,
} from "./offline-scoring-engine";
import {
  recordBall,
  setCurrentBatsmen,
  setCurrentBowler,
} from "./firebase/rpc/scoring";
import { syntheticTables } from "./firebase/scoring/__fixtures__/golden";
import { stage2Driver } from "./firebase/scoring/__fixtures__/stage2";
import type { MatchesRow } from "./firebase/types";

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

/** A repeatable shuffle (a fixed seed), so a failure can be run again. */
function shuffled(seed: number, length: number): BallInput[] {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  return Array.from(
    { length },
    () => BALLS[Math.floor(next() * BALLS.length)]!,
  );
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

  it("agree when the rules were never set", async () => {
    await compare(
      Object.fromEntries(RULES.map((r) => [r, null])) as Partial<MatchesRow>,
      shuffled(13, 40),
    );
  });
});
