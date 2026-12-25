import { describe, expect, it } from "vitest";
import { DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState } from "../types";
import { showPhaseOf } from "./phase";

const row = (over: Partial<LiveMatchState>): LiveMatchState => ({ ...DEMO_MATCH_STATE, events: [], ...over });
const nobody = {
  striker_id: null,
  striker_name: null,
  non_striker_id: null,
  non_striker_name: null,
  bowler_id: null,
  current_bowler_name: null,
};
const notBegun = { total_balls: 0, total_runs: 0, total_wickets: 0, this_over_balls: "", innings_completed: false };

describe("where a match is, for a stream that runs by itself", () => {
  it.each<[string, Partial<LiveMatchState>, string]>([
    ["not begun", { status: "scheduled", innings_number: null }, "pre"],
    ["the toss is made, nobody is named", { ...notBegun, ...nobody, innings_number: 1 }, "pre"],
    ["the pair is named, the bowler is not", { ...notBegun, innings_number: 1, bowler_id: null }, "pre"],
    ["everybody is named", { ...notBegun, innings_number: 1 }, "play"],
    ["a last batter alone is a pair", { ...notBegun, non_striker_id: null, bats_alone: true, innings_number: 2 }, "play"],
    ["the first ball is a wide", { ...notBegun, total_runs: 1, this_over_balls: "wd", innings_number: 1, bowler_id: null }, "play"],
    ["between two overs", { bowler_id: null, current_bowler_name: null, this_over_balls: "" }, "play"],
    ["a wicket fell", { striker_id: null, striker_name: null }, "play"],
    ["the innings is over, the next exists", { ...notBegun, ...nobody, innings_number: 2 }, "break"],
    ["the openers are named, the bowler is not", { ...notBegun, innings_number: 2, bowler_id: null }, "break"],
    ["tied, before a super over", { innings_completed: true }, "break"],
    ["tea in a Test", { innings_per_side: 2, play_break: "tea" }, "pause"],
    ["won", { status: "completed" }, "done"],
    ["called off", { status: "abandoned" }, "done"],
  ])("%s", (_name, over, phase) => {
    expect(showPhaseOf(row(over))).toBe(phase);
  });

  it("pauses while the producer says so, but only in play", () => {
    expect(showPhaseOf(row({}), true)).toBe("pause");
    expect(showPhaseOf(row({ ...notBegun, ...nobody, innings_number: 2 }), true)).toBe("break");
    expect(showPhaseOf(row({ status: "completed" }), true)).toBe("done");
  });
});
