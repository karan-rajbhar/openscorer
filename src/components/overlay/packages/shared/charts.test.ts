import { describe, expect, it } from "vitest";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { BallEvent } from "~/lib/match-types";
import {
  axisMax,
  chartOvers,
  favouriteSector,
  overTable,
  phaseRates,
  runsPerOver,
  SECTORS,
  sectorTotals,
  stageOf,
  wagonWheelShots,
  wormSeries,
  wormWickets,
} from "./charts";

const first = DEMO_MATCH_DETAILS.innings![0]!;
const second = DEMO_MATCH_DETAILS.innings![1]!;

const ball = (over: number, runs: number, extra: Partial<BallEvent> = {}): BallEvent => ({
  id: `b-${over}-${Math.random()}`,
  match_id: "m",
  innings_id: "i",
  over_number: over,
  ball_number: 1,
  batsman_id: "bat",
  runs_scored: runs,
  extras: 0,
  is_wicket: false,
  ...extra,
});

describe("over series", () => {
  // The ball log's over_number is 0-based; the series are 1-based.
  const table = overTable([ball(0, 4), ball(0, 1), ball(1, 6), ball(1, 0, { is_wicket: true }), ball(2, 2)]);

  it("adds up each over", () => {
    expect(runsPerOver(table)).toEqual([
      { over: 1, runs: 5, wickets: 0 },
      { over: 2, runs: 6, wickets: 1 },
      { over: 3, runs: 2, wickets: 0 },
    ]);
  });

  it("draws the worm from 0 with a marker where wickets fell", () => {
    const worm = wormSeries(table);
    expect(worm.map((p) => [p.over, p.runs])).toEqual([
      [0, 0],
      [1, 5],
      [2, 11],
      [3, 13],
    ]);
    expect(wormWickets(worm)).toEqual([{ over: 2, runs: 11, wickets: 1, wicketsSoFar: 1 }]);
  });

  it("says what a side had after so many legal balls", () => {
    const wide = { bowler_id: "b", runs_scored: 0, extras: 1, extra_type: "wide" };
    const log = [ball(0, 4, { bowler_id: "b" }), ball(0, 0, wide), ball(0, 6, { bowler_id: "b" }), ball(0, 0, { bowler_id: "b", is_wicket: true, dismissal_type: "bowled" }), ball(0, 2, { bowler_id: "b" })];
    expect(stageOf(log, { team_id: "t" }, 2)).toEqual({ runs: 11, wickets: 0, balls: 2, fours: 1, sixes: 1, extras: 1 });
    expect(stageOf(log, { team_id: "t" }, 3)).toMatchObject({ runs: 11, wickets: 1 });
    // It was all out before: what it made in the end.
    expect(stageOf(log, { team_id: "t" }, 90)).toMatchObject({ runs: 13, balls: 4 });
  });

  it("matches the innings' totals on the demo match", () => {
    const t = overTable(first.ball_by_ball ?? []);
    expect(t.at(-1)!.cumulativeRuns).toBe(first.total_runs);
    expect(t.at(-1)!.cumulativeWickets).toBe(first.total_wickets);
  });

  it("splits a T20 into powerplay, middle and death overs", () => {
    const t = overTable(first.ball_by_ball ?? []);
    const phases = phaseRates(t, 20);
    expect(phases.map((p) => [p.label, p.from, p.to])).toEqual([
      ["Powerplay", 1, 6],
      ["Middle overs", 7, 15],
      ["Death overs", 16, 20],
    ]);
    expect(phases.reduce((n, p) => n + p.runs, 0)).toBe(
      t.reduce((n, o) => n + o.runs, 0),
    );
    expect(phases[0]!.runRate).toBeCloseTo(phases[0]!.runs / phases[0]!.overs);
    // A short game is one phase; a phase not reached has no rate.
    expect(phaseRates(table, 3).map((p) => p.label)).toEqual(["Innings"]);
    expect(phaseRates(table, 20)[2]!.runRate).toBeNull();
  });

  it("counts a part-bowled over by its balls", () => {
    const legal = (over: number, runs: number) =>
      ball(over, runs, { bowler_id: "bowl" });
    // 1.1 overs: 12 off the first over, then a four; a wide is no ball.
    const t = overTable([
      ...[2, 2, 2, 2, 2, 2].map((r) => legal(0, r)),
      ball(1, 0, { bowler_id: "bowl", extra_type: "wide", extras: 1 }),
      legal(1, 3),
    ]);
    expect(t.map((o) => o.balls)).toEqual([6, 1]);
    expect(phaseRates(t, 20)[0]!.runRate).toBeCloseTo((16 * 6) / 7);
    // Five-ball overs: 6 + 1 balls are 1.4 overs.
    expect(phaseRates(t, 20, 5)[0]!.runRate).toBeCloseTo((16 * 5) / 7);
    // An innings ending mid-over: 45 in the death overs, 15.0 to 19.1.
    const death = [16, 17, 18, 19].map((n) => ({
      overNumber: n,
      runs: 10,
      wickets: 0,
      cumulativeRuns: 0,
      cumulativeWickets: 0,
      balls: 6,
    }));
    death.push({ ...death[0]!, overNumber: 20, runs: 5, balls: 1 });
    expect(phaseRates(death, 20)[2]!.runRate).toBeCloseTo(10.8);
  });

  it("sizes the axes", () => {
    expect(chartOvers(20, [table])).toBe(20);
    expect(chartOvers(null, [table])).toBe(20);
    expect(chartOvers(2, [table])).toBe(3);
    expect(axisMax(23, 5)).toBe(25);
    expect(axisMax(0, 5)).toBe(5);
  });
});

describe("wagon wheel", () => {
  it("places a batter's scoring shots by zone", () => {
    const id = DEMO_MATCH_STATE.striker_id!;
    const shots = wagonWheelShots(second.ball_by_ball ?? [], id);
    expect(shots.length).toBeGreaterThan(0);
    for (const s of shots) {
      expect(s.runs).toBeGreaterThan(0);
      expect(SECTORS.some((x) => x.id === s.sectorId)).toBe(true);
      expect(s.reach).toBeGreaterThan(0);
      expect(s.reach).toBeLessThanOrEqual(1);
    }
    const totals = sectorTotals(shots);
    expect(totals).toHaveLength(SECTORS.length);
    expect(totals.reduce((n, t) => n + t.runs, 0)).toBe(shots.reduce((n, s) => n + s.runs, 0));
    expect(favouriteSector(totals)!.runs).toBe(Math.max(...totals.map((t) => t.runs)));
  });

  it("leaves out dots, shots without a zone and other batters", () => {
    const balls = [
      ball(1, 0, { shot_zone: SECTORS[0]!.id }),
      ball(1, 4, { shot_zone: null }),
      ball(1, 6, { shot_zone: SECTORS[1]!.id, batsman_id: "other" }),
      ball(1, 6, { shot_zone: SECTORS[1]!.id }),
    ];
    const shots = wagonWheelShots(balls, "bat");
    expect(shots).toHaveLength(1);
    expect(shots[0]).toMatchObject({ runs: 6, reach: 1, sectorId: SECTORS[1]!.id });
    expect(wagonWheelShots(balls, null)).toEqual([]);
    expect(favouriteSector(sectorTotals([]))).toBeNull();
  });
});
