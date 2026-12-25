import { describe, expect, it } from "vitest";
import type { BattingPerformance, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { endTitle, toolGroups } from "../../../mobile/src/scoring/tools";

const first = makeInnings({ id: "i1", innings_number: 1, total_balls: 120, total_runs: 87, is_completed: true });
const chase = makeInnings({ id: "i2", innings_number: 2, team_id: "t2", total_balls: 12, target_runs: 88 });
const chasing = makeMatch({ current_innings: 2, innings: [first, chase] });
const tools = (match: Match, { isScorer = true, inningsOver = false } = {}) => Object.fromEntries(toolGroups({ match, isScorer, inningsOver }).map((g) => [g.title, g.tools]));

describe("what Match tools offers", () => {
  it("groups what a scorer may need while a side bats, the likely ones first", () => {
    expect(tools(makeMatch({ innings: [{ ...first, is_completed: false }] }))).toEqual({
      "This ball": ["fix", "penalty"],
      "This innings": ["retire", "end"],
      "The match": ["scorecard", "share", "stream", "squads", "settings", "scorers", "abandon"],
      "This phone": ["sunlight", "voice", "askWhere", "lockScreen"],
    });
  });

  it("has rain and the target in a chase alone, and no innings to end twice", () => {
    expect(tools(chasing)["This innings"]).toEqual(["retire", "end", "rain", "target"]);
    expect(tools(chasing, { inningsOver: true })["This innings"]).toEqual(["rain", "target"]);
    // More overs than the table of DLS has: by hand alone.
    expect(tools({ ...chasing, overs_per_innings: 60 })["This innings"]).toEqual(["retire", "end", "target"]);
  });

  it("has nothing to correct before the first ball", () => {
    expect(tools(makeMatch({ status: "scheduled" }))).toEqual({
      "The match": ["share", "stream", "squads", "settings", "scorers", "abandon"],
      "This phone": ["sunlight", "voice", "askWhere", "lockScreen"],
    });
  });

  it("puts another player in the place of a wrong one, during the match and after it", () => {
    const played = makeMatch({ innings: [{ ...first, batting_performances: [{ user_id: "a", runs_scored: 0 } as BattingPerformance] }] });
    expect(tools(played)["The match"]).toEqual(["scorecard", "share", "stream", "squads", "replace", "settings", "scorers", "abandon"]);
    expect(tools({ ...played, status: "completed" })["The match"]).toEqual(["replace", "settings", "scorers"]);
    expect(tools(played, { isScorer: false })["The match"]).toEqual(["scorecard", "share"]);
  });

  it("offers nothing that is over with the match, and keeps a super over in reach after a tie", () => {
    const done = { ...chasing, status: "completed", innings: [first, { ...chase, is_completed: true }] };
    const after = { "This ball": ["fix"], "The match": ["settings", "scorers"], "This phone": ["sunlight"] };
    expect(tools({ ...done, result_type: "win" })).toEqual(after);
    expect(tools({ ...done, status: "abandoned" })).toEqual(after);
    expect(tools({ ...done, result_type: "tie" })["The match"]).toEqual(["superOver", "settings", "scorers"]);
  });

  it("has breaks and a draw where a side bats twice", () => {
    const test = makeMatch({ innings_per_side: 2, innings: [{ ...first, is_completed: false }] });
    expect(tools(test)["This innings"]).toEqual(["retire", "end", "break"]);
    expect(tools(test)["The match"]).toContain("draw");
    // Going on again is on the page itself.
    expect(tools({ ...test, play_break: "lunch" })["This innings"]).toEqual(["retire", "end"]);
    expect(tools(test, { isScorer: false })["The match"]).toEqual(["scorecard", "share"]);
  });

  it("leaves who may not score with looking and sharing", () => {
    expect(tools(chasing, { isScorer: false })).toEqual({ "The match": ["scorecard", "share"], "This phone": ["sunlight", "voice", "lockScreen"] });
  });

  it("speaks of declaring where a captain may", () => {
    expect(endTitle(chasing)).toBe("End this innings");
    expect(endTitle(makeMatch({ innings_per_side: 2 }))).toBe("Declare or end the innings");
  });
});
