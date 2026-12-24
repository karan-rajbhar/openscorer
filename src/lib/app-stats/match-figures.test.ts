import { describe, expect, it } from "vitest";
import type { BallEvent, Match } from "~/lib/match-types";
import { sidesOf } from "../../../mobile/src/matches/match-figures";

let n = 0;
const ball = (over: number, runs: number, more: Partial<BallEvent> = {}): BallEvent =>
  ({ id: `b${++n}`, innings_id: "i1", over_number: over, ball_number: 1, bowler_id: "w", runs_scored: runs, extras: 0, is_wicket: false, ...more }) as BallEvent;

const LOG = [
  ball(0, 0), ball(0, 1), ball(0, 4), ball(0, 0, { extras: 1, extra_type: "wide" }), ball(0, 6), ball(0, 0, { is_wicket: true, dismissal_type: "bowled" }), ball(0, 2),
  ball(1, 3), ball(1, 0, { is_wicket: true, dismissal_type: "retired_hurt", bowler_id: null }), ball(1, 1, { is_wicket: true, dismissal_type: "run_out" }),
  ball(0, 4, { innings_id: "i2" }),
];
const team = (id: string, name: string) => ({ id, name, short_name: null });
const innings = (id: string, number: number, team_id: string, total_runs: number, total_wickets: number) =>
  ({ id, innings_number: number, team_id, total_runs, total_wickets, total_balls: 9, extras_total: 1 });
const MATCH = {
  id: "m", team1_id: "t1", team2_id: "t2", team1: team("t1", "Reds"), team2: team("t2", "Blues"), overs_per_innings: 5, balls_per_over: 6,
  innings: [innings("i2", 2, "t2", 4, 0), innings("i1", 1, "t1", 18, 2), innings("i3", 3, "t1", 0, 0)],
} as unknown as Match;

describe("what the app's charts draw", () => {
  const [reds, blues, again] = sidesOf(MATCH, LOG);

  it("goes innings by innings, whatever order they came in", () => {
    expect([reds!.name, blues!.name, again!.name]).toEqual(["Reds", "Blues", "Reds, 2nd"]);
    expect([reds!.score, blues!.score]).toEqual(["18/2", "4/0"]);
  });

  it("ends the race at the real score", () => {
    expect(reds!.overs.at(-1)).toMatchObject({ overNumber: 2, cumulativeRuns: 18, cumulativeWickets: 2 });
  });

  it("has what happened in each over, for the card at a touch", () => {
    expect(reds!.overs.map((o) => o.overNumber)).toEqual([1, 2]);
    expect(reds!.stories.get(1)).toMatchObject({ sum: "14 runs, 1 wicket", score: "14/1", events: [{ mark: "W" }] });
    expect(reds!.stories.get(2)).toMatchObject({ sum: "4 runs, 1 wicket", score: "18/2", events: [{ mark: "W" }, { mark: "rh" }] });
    expect(again!.stories.size).toBe(0);
  });

  it("counts every ball once, and nobody hurt as a ball or a wicket", () => {
    const count = Object.fromEntries(reds!.kinds.map((k) => [k.key, k.count]));
    expect(count).toEqual({ dot: 1, one: 1, two: 1, more: 1, four: 1, six: 1, extra: 1, wicket: 2 });
    expect(blues!.kinds).toEqual([{ key: "four", label: "Fours", count: 1 }]);
  });

  it("says nothing it cannot know before a ball is bowled", () => {
    expect(again!.overs).toEqual([]);
    expect(again!.kinds).toEqual([]);
    expect(Object.fromEntries(again!.figures)).toMatchObject({ "Best over": "–", "Dot balls": "–", "From 4s and 6s": "0%" });
  });
});
