import { describe, expect, it } from "vitest";
import type { BattingPerformance } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { offersSuperOver, potmChoices, totalsLine } from "./after-match";

const bat = (id: string, runs: number): BattingPerformance => ({
  id, match_id: "m1", innings_id: "inn-1", user_id: id, runs_scored: runs, balls_faced: runs, fours: 0, sixes: 0, is_out: false, user: { id, full_name: id },
});

describe("after a tie", () => {
  it("offers a super over once the match is over, but not in a Test", () => {
    const tie = { status: "completed", result_type: "tie" } as const;
    expect(offersSuperOver(makeMatch(tie))).toBe(true);
    expect(offersSuperOver(makeMatch({ ...tie, status: "live" }))).toBe(false);
    expect(offersSuperOver(makeMatch({ ...tie, innings_per_side: 2 }))).toBe(false);
    expect(offersSuperOver(makeMatch({ status: "completed", result_type: "win", result_description: "Won by 3 runs" }))).toBe(false);
  });

  it("goes by what the result is, as the server does, not by a name in its words", () => {
    expect(offersSuperOver(makeMatch({ status: "completed", result_type: "win", result_description: "Smart Cities won by 6 runs" }))).toBe(false);
    expect(offersSuperOver(makeMatch({ status: "completed", result_type: "win", result_description: "Forties won by 2 wickets (super over)" }))).toBe(false);
    // Without a type the server starts none.
    expect(offersSuperOver(makeMatch({ status: "completed", result_description: "Match tied" }))).toBe(false);
  });
});

describe("the totals of a finished match", () => {
  it("gives every innings in order, a declaration marked", () => {
    const match = makeMatch({
      innings: [
        makeInnings({ id: "b", innings_number: 2, team_id: "t2", total_runs: 84, total_wickets: 9, total_balls: 71 }),
        makeInnings({ id: "a", innings_number: 1, team_id: "t1", total_runs: 87, total_wickets: 5, total_balls: 72, declared: true }),
      ],
    });
    expect(totalsLine(match)).toBe("RTG 87/5d (12.0) · CKS 84/9 (11.5)");
    expect(totalsLine(makeMatch({ innings: [] }))).toBe("");
  });
});

describe("who may be player of the match", () => {
  const match = makeMatch({
    status: "completed",
    innings: [makeInnings({ team_id: "t1", batting_performances: [bat("low", 5), bat("top", 60), bat("gone", 90)] })],
  });
  const person = (id: string) => ({ id, name: id, teamName: "Tigers" });

  it("puts the suggestion first, then by what they did, each person once", () => {
    const list = potmChoices(match, [person("none"), person("low"), person("top"), person("low")]);
    expect(list.map((c) => [c.id, c.suggested])).toEqual([["top", true], ["low", false], ["none", false]]);
    expect(list[0]!.stats).toContain("60");
    expect(list[2]).toMatchObject({ impactPoints: 0, stats: undefined });
  });

  it("offers whom the match names, though the squads here do not have their new id yet", () => {
    const list = potmChoices({ ...match, player_of_the_match_id: "gone" }, [person("low"), person("top")]);
    expect(list.map((c) => [c.id, c.suggested])).toEqual([["gone", true], ["top", false], ["low", false]]);
    expect(list[0]).toMatchObject({ name: "gone", teamName: "Royal Tigers" });
    // By figures only: whoever is in no squad and did nothing has no name here.
    expect(potmChoices({ ...match, player_of_the_match_id: "who" }, [person("low")]).map((c) => c.id)).toEqual(["low"]);
  });

  it("suggests nobody without figures", () => {
    expect(potmChoices(null, [person("a")]).map((c) => c.suggested)).toEqual([false]);
  });
});
