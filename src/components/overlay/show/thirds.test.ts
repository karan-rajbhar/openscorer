import { describe, expect, it } from "vitest";
import { DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState } from "../types";
import { quietThirds, thirdBetweenOvers } from "./thirds";
import type { Put } from "./types";

/** A first innings after so many overs: a stand of 45, 61 and 22 not out. */
const first = (overs: number, over: Partial<LiveMatchState> = {}): LiveMatchState => ({
  ...DEMO_MATCH_STATE,
  events: [],
  innings_number: 1,
  target_runs: null,
  runs_needed: null,
  balls_remaining: null,
  total_balls: overs * 6,
  total_runs: 90,
  total_wickets: 2,
  partnership_runs: 45,
  partnership_balls: 30,
  striker_runs: 61,
  non_striker_runs: 22,
  bowler_id: null,
  current_bowler_name: null,
  bowler_balls: null,
  ...over,
});
const chase = (overs: number, over: Partial<LiveMatchState> = {}) =>
  first(overs, { innings_number: 2, target_runs: 160, runs_needed: 70, balls_remaining: 120 - overs * 6, ...over });
const nameOf = (put: Put | null) => put && (put.kind === "strap" ? put.strap.type : put.kind === "view" ? put.view : put.card);

describe("the lower third between two overs", () => {
  it("says in a chase what is needed, then the chances", () => {
    expect([7, 8, 9].map((n) => nameOf(thirdBetweenOvers(chase(n), 6)))).toEqual(["target", "win_predictor", "target"]);
  });

  it("says in the first innings the stand, then the batter with the most", () => {
    expect([7, 8, 9].map((n) => nameOf(thirdBetweenOvers(first(n), 6)))).toEqual(["partnership", "16", "partnership"]);
    expect(nameOf(thirdBetweenOvers(first(8, { striker_runs: 3 }), 6))).toBe("17");
  });

  it("says the projected score while a stand is young, and nothing for a pair that has just come in", () => {
    const young = { partnership_runs: 19, striker_runs: 14, non_striker_runs: 14 };
    expect(nameOf(thirdBetweenOvers(first(7, young), 6))).toBe("win_predictor");
    expect(thirdBetweenOvers(first(8, young), 6)).toBeNull();
    expect(thirdBetweenOvers(first(1, young), 6)).toBeNull();
  });

  it("never says the same kind two overs running", () => {
    for (const make of [first, chase]) {
      for (const over of [{}, { partnership_runs: 3 }, { striker_runs: 2, non_striker_runs: 1 }, { innings_per_side: 2 }]) {
        for (let n = 1; n < 19; n += 1) {
          const [a, b] = [n, n + 1].map((o) => nameOf(thirdBetweenOvers(make(o, over), 6)));
          if (a) expect(a, `${make.name} ${n}`).not.toBe(b);
        }
      }
    }
  });
});

describe("the lower thirds of a quiet spell", () => {
  it("are three at most, each another", () => {
    const said = quietThirds(chase(8, { total_balls: 50, this_over_balls: "0 1", bowler_id: "b", current_bowler_name: "A Bowler", bowler_balls: 14 }), 6).map(nameOf);
    expect(said).toHaveLength(3);
    expect(new Set(said).size).toBe(3);
  });

  it("begin with another than the one between the overs", () => {
    for (let n = 2; n < 19; n += 1) {
      for (const state of [first(n), chase(n)]) {
        const between = nameOf(thirdBetweenOvers(state, 6));
        const quiet = quietThirds(state, 6).map(nameOf);
        if (between && quiet.length > 1) expect(quiet[0]).not.toBe(between);
      }
    }
  });

  it("are not the same after every ball", () => {
    const at = (balls: number) => nameOf(quietThirds(first(8, { total_balls: balls, this_over_balls: "0" }), 6)[0]!);
    expect(new Set([49, 50, 51, 52].map(at)).size).toBeGreaterThan(1);
  });

  it("are none before anything has happened", () => {
    expect(quietThirds(first(0, { total_runs: 0, partnership_runs: 0, striker_runs: 0, non_striker_runs: 0 }), 6)).toEqual([]);
  });
});
