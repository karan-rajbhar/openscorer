import { describe, expect, it } from "vitest";
import type { MatchesRow } from "~/lib/firebase/types";
import { dlsChange, type SettingsInnings } from "~/lib/match-changes";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { afterRain, rainOf, stopWords } from "../../../mobile/src/scoring/rain";

const first = makeInnings({ id: "i1", innings_number: 1, total_balls: 120, total_runs: 160, total_wickets: 7, is_completed: true });
const second = makeInnings({ id: "i2", innings_number: 2, team_id: "t2", total_balls: 30, total_runs: 30, total_wickets: 1, target_runs: 161 });
const chasing = makeMatch({ current_innings: 2, innings: [first, second] });

/** What the server says to this target. */
const server = (match: Match, overs: number, targetRuns = 100) => {
  const change = dlsChange(match as unknown as MatchesRow, (match.innings ?? []) as SettingsInnings[], { inningsId: "i2", targetRuns, overs });
  return "error" in change ? change.error : null;
};

describe("what the target after rain is worked out from", () => {
  it("is filled in from the score", () => {
    expect(rainOf(chasing, "20")).toEqual({ runs: "160", overs: "20", bowled: "5.0", down: "1", chase: 15 });
    expect(stopWords(rainOf(chasing, "20"))).toBe("After 5.0 overs, 1 down");
    // The keys of a phone may have a comma.
    expect(stopWords({ ...rainOf(chasing, "20"), bowled: "7,3", down: "" })).toBe("After 7,3 overs, 0 down");
  });

  it("says when the chase had not begun", () => {
    const wide = { ...second, total_balls: 0, total_runs: 1, total_wickets: 0 };
    expect(stopWords(rainOf(makeMatch({ current_innings: 2, innings: [first, wide] }), "20"))).toBe("Before the chase began");
  });

  it("takes the overs typed for the chase before", () => {
    expect(rainOf(chasing, "12").chase).toBe(12);
    // More than there were, or nothing: a guess to go on from.
    expect(rainOf(chasing, "25").chase).toBe(15);
    expect(rainOf(chasing, "").chase).toBe(15);
  });

  it("knows the overs of the first innings also when the match was cut since", () => {
    expect(rainOf({ ...chasing, overs_per_innings: 12 }, "12")).toMatchObject({ overs: "20", chase: 12 });
  });
});

describe("the target after rain", () => {
  const rain = rainOf(chasing, "12");

  it("is the site's, and says who would win without another ball", () => {
    expect(afterRain(chasing, rain)).toEqual({ min: 6, max: 20, overs: 12, target: 101, par: 35, reached: false });
    expect(afterRain(chasing, { ...rain, bowled: "0" })).toMatchObject({ target: 107, par: null });
  });

  it("goes no further than the server does", () => {
    const { min, max } = afterRain(chasing, rain)!;
    expect(server(chasing, min)).toBeNull();
    expect(server(chasing, max)).toBeNull();
    expect(server(chasing, min - 1)).toContain("already bowled");
    expect(server(chasing, max + 1)).toContain("from 1 to 20");
    // Play went on after the stop that is told of here.
    expect(afterRain(chasing, { ...rain, bowled: "2.0" })!.min).toBe(6);
    // Cut in the settings before: no more than the match has now.
    const cut = { ...chasing, overs_per_innings: 12 };
    expect(afterRain(cut, { ...rainOf(cut, "12"), chase: 19 })).toMatchObject({ max: 12, overs: 12, target: 101 });
  });

  it("waits for the runs and overs of the first innings", () => {
    expect(afterRain(chasing, { ...rain, runs: "" })).toBeNull();
    expect(afterRain(chasing, { ...rain, overs: "" })).toBeNull();
    expect(afterRain(chasing, { ...rain, overs: "0" })).toBeNull();
    // Out for none: one run wins.
    expect(afterRain(chasing, { ...rain, runs: "0" })!.target).toBe(1);
  });

  // An iPhone's number keys keep nothing out that is pasted.
  it("makes no target of what is not a number", () => {
    expect(afterRain(chasing, { ...rain, runs: "abc" })).toBeNull();
    expect(afterRain(chasing, { ...rain, overs: "x" })).toBeNull();
    expect(afterRain(chasing, { ...rain, bowled: "a.b", down: "x" })).toEqual(afterRain(chasing, { ...rain, bowled: "0", down: "0" }));
    expect(afterRain(chasing, { ...rain, down: "x" })).toEqual(afterRain(chasing, { ...rain, down: "0" }));
  });

  it("says when they have the runs already", () => {
    const far = makeMatch({ current_innings: 2, innings: [first, { ...second, total_runs: 101 }] });
    expect(afterRain(far, rain)!.reached).toBe(true);
  });
});
