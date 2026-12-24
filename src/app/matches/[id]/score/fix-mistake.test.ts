import { describe, expect, it } from "vitest";
import type { LoggedBall } from "./ball-correction";
import { ballBehind, inningsLog, oversToCorrect, planOverBowler, planSwap, swapUntils } from "./fix-mistake";

const ball = (over: number, n: number, extra: Partial<LoggedBall> = {}): LoggedBall => ({
  id: `b${over}.${n}`,
  innings_id: "i2",
  over_number: over,
  ball_number: n,
  seq: over * 10 + n,
  runs_scored: 1,
  extras: 0,
  is_wicket: false,
  bowler_id: "w1",
  batsman_id: "a",
  non_striker_id: "b",
  ...extra,
});

/** Third ball: caught, given to b, though a was the one on strike. */
const chase = () => [
  ball(0, 1),
  ball(0, 2, { batsman_id: "b", non_striker_id: "a", runs_scored: 4 }),
  ball(0, 3, { batsman_id: "b", non_striker_id: "a", runs_scored: 0, is_wicket: true, dismissal_type: "caught", dismissed_player_id: "b" }),
  ball(0, 4, { batsman_id: "c", non_striker_id: "a", runs_scored: 0 }),
  ball(1, 1, { non_striker_id: "c", runs_scored: 2, bowler_id: "w2" }),
];
const rules = { id: "m1", balls_per_over: 6 };

describe("the overs to correct", () => {
  it("lists an innings' balls by over, latest first, without events", () => {
    const overs = oversToCorrect(
      [ball(0, 2), ball(0, 1), ball(1, 1), ball(1, 2, { extra_type: "penalty", bowler_id: null }), { ...ball(2, 1), innings_id: "i0" }],
      "i2",
    );
    expect(overs.map((o) => [o.over, o.balls.map((b) => b.id)])).toEqual([
      [1, ["b1.1"]],
      [0, ["b0.1", "b0.2"]],
    ]);
  });

  it("keeps the events in an innings' whole log, in order", () => {
    const log = inningsLog([ball(1, 1), ball(0, 2, { bowler_id: null }), ball(0, 1), { ...ball(0, 3), innings_id: "i1" }], "i2");
    expect(log.map((b) => b.id)).toEqual(["b0.1", "b0.2", "b1.1"]);
  });
});

describe("the batters at the wrong ends", () => {
  it("offers only the ends there are", () => {
    const log = chase();
    expect(swapUntils(log, log[0]!).map((u) => [u.until, u.at])).toEqual([["over", "0.4"], ["wicket", "0.3"], ["innings", null]]);
    expect(swapUntils(log, log[4]!).map((u) => u.until)).toEqual(["innings"]);
  });

  it("refuses an end that leaves a batter in after they were out", () => {
    const log = chase();
    expect(planSwap(rules, "ta", log, log[0]!, "over")).toMatchObject({ toBallId: "b0.4", blocked: true });
    expect(planSwap(rules, "ta", log, log[0]!, "innings")).toMatchObject({ toBallId: null, blocked: false, nothing: false });
  });

  it("shows both batters' figures before and after", () => {
    const log = chase();
    expect(planSwap(rules, "ta", log, log[2]!, "innings").changes).toEqual([
      { playerId: "b", role: "batting", before: "4 (2), caught", after: "6* (2)" },
      { playerId: "a", role: "batting", before: "3* (2)", after: "1 (2), caught" },
    ]);
  });
});

describe("who bowled an over", () => {
  it("moves its balls and shows both bowlers", () => {
    const plan = planOverBowler(rules, "ta", chase(), 1, "w1");
    expect(plan.nothing).toBe(false);
    expect(plan.changes).toEqual([
      { playerId: "w2", role: "bowling", before: "0.1-0-2-0", after: null },
      { playerId: "w1", role: "bowling", before: "0.4-0-5-1", after: "0.5-0-7-1" },
    ]);
    expect(planOverBowler(rules, "ta", chase(), 1, "w2").nothing).toBe(true);
  });
});

describe("the ball behind a label of this over", () => {
  const all = ["1", "wd", "4", "0", "nb", "2", "1"];
  const balls = all.map((_, i) => ({ id: `b${i}` }));

  it("is the one that was tapped", () => {
    expect(ballBehind(all, balls, 2)?.id).toBe("b2");
    expect(ballBehind(all, balls, 9)).toBeNull();
  });

  it("is that one too when only the last six are on show", () => {
    expect(all.slice(-6).map((_, i) => ballBehind(all.slice(-6), balls, i)?.id)).toEqual(["b1", "b2", "b3", "b4", "b5", "b6"]);
  });

  it("is not another one where the first are known by their label only", () => {
    const known = balls.slice(5);
    expect(all.map((_, i) => ballBehind(all, known, i)?.id)).toEqual([undefined, undefined, undefined, undefined, undefined, "b5", "b6"]);
  });

  it("is nothing for a retirement or runs awarded: those are taken back, not corrected", () => {
    expect(ballBehind(["1", "rh", "p5"], balls.slice(0, 3), 1)).toBeNull();
    expect(ballBehind(["1", "rh", "p5"], balls.slice(0, 3), 2)).toBeNull();
  });
});
