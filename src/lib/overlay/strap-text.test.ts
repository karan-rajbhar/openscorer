import { describe, expect, it } from "vitest";
import { DEMO_FIRST_INNINGS_STATE, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState, LowerThirdStrapType } from "~/components/overlay/types";
import { strapText } from "./strap-text";

const says = (type: LowerThirdStrapType, over: Partial<LiveMatchState> = {}, state = DEMO_MATCH_STATE) =>
  strapText({ id: "s", type, title: "" }, { ...state, ...over });

describe("what a lower third says of the score", () => {
  it("is who, what they did and how fast", () => {
    expect(says("batsman")).toEqual({ badge: "Batting", title: "Ravi Iyer", subtitle: "34 off 28 balls", detail: "4s 5 · 6s 0 · SR 121.4" });
    expect(says("bowler")).toEqual({ badge: "Bowling", title: "Faisal Khan", subtitle: "2-26 off 3.4 overs", detail: "Maidens 0 · Econ 7.09" });
    expect(says("partnership")).toMatchObject({ title: "4 off 5 balls", subtitle: "Ravi Iyer and Ben Carter" });
    expect(says("last_wicket")).toMatchObject({ title: "Leo Fernandes", subtitle: "31 off 34 balls" });
  });

  it("has no rate before there is one", () => {
    expect(says("batsman", { striker_runs: 0, striker_balls: 0 })?.detail).not.toMatch(/SR/);
    expect(says("bowler", { bowler_runs: 0, bowler_balls: 0 })?.detail).not.toMatch(/Econ/);
  });

  it("is what the chase needs, as long as there are overs to count", () => {
    expect(says("target")).toMatchObject({ title: "Need 19 from 8 balls", subtitle: "Target 157", detail: "RRR 14.25 · CRR 7.39" });
    // The last innings of a Test.
    expect(says("target", { innings_per_side: 2, innings_number: 4, overs_per_innings: null, balls_remaining: null, required_run_rate: null })).toMatchObject({
      title: "Need 19 to win",
      detail: "CRR 7.39",
    });
  });

  it("is one ball, not one balls", () => {
    expect(says("target", { runs_needed: 1, balls_remaining: 1 })?.title).toBe("Need 1 from 1 ball");
    expect(says("batsman", { striker_runs: 4, striker_balls: 1 })?.subtitle).toBe("4 off 1 ball");
    expect(says("partnership", { partnership_runs: 0, partnership_balls: 1 })?.title).toBe("0 off 1 ball");
  });

  it("calls an estimate an estimate", () => {
    expect(says("win_predictor")).toMatchObject({ badge: "Win predictor", title: expect.stringMatching(/^RIV \d+% · HAW \d+%$/) as string, subtitle: "Need 19 from 8 balls", detail: "Estimate" });
    expect(says("win_predictor", {}, DEMO_FIRST_INNINGS_STATE)).toMatchObject({ badge: "Projected score", title: "163 to 195", detail: "Estimate" });
  });
});

describe("the producer's own words", () => {
  it("stand in for ours, part by part", () => {
    expect(strapText({ id: "s", type: "batsman", title: "", badge: "Captain" }, DEMO_MATCH_STATE)).toMatchObject({ badge: "Captain", title: "Ravi Iyer" });
    expect(strapText({ id: "s", type: "drinks", title: "Tea", subtitle: "Back at four" }, DEMO_MATCH_STATE)).toMatchObject({ badge: "Drinks", title: "Tea", subtitle: "Back at four" });
  });

  it("are all there is on a message", () => {
    expect(strapText({ id: "s", type: "message", title: "Lunch" }, DEMO_MATCH_STATE)).toEqual({ badge: "", title: "Lunch", subtitle: "", detail: "" });
    // What an older app sends.
    expect(strapText({ id: "s", type: "custom", title: "", customText: "Lunch" }, DEMO_MATCH_STATE)).toMatchObject({ title: "Lunch", subtitle: "" });
    expect(strapText({ id: "s", type: "custom", title: "Lunch", customText: "Back at two" }, DEMO_MATCH_STATE)).toMatchObject({ title: "Lunch", subtitle: "Back at two" });
  });
});
