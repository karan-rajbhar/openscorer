import { describe, expect, it } from "vitest";
import type { BattingPerformance } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { againWords, mayPlayAgain, offersSuperOver, potmChoices, totalsLine, whenNext } from "./after-match";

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

describe("what comes after a match", () => {
  it("is the same two teams again, by the rules they played", () => {
    expect(againWords(makeMatch({ overs_per_innings: 8 }))).toBe("The same two teams, 8 overs");
    expect(againWords(makeMatch({ overs_per_innings: 1 }))).toBe("The same two teams, 1 over");
    expect(againWords(makeMatch({ match_format: "Test", overs_per_innings: null, innings_per_side: 2 }))).toBe("The same two teams, two innings each");
    expect(againWords(makeMatch({ match_format: "Custom", overs_per_innings: null }))).toBe("The same two teams, the same rules");
  });

  it("is offered to who scored it, or leads or plays in one of the teams", () => {
    const over = makeMatch({ status: "completed" });
    const with1 = (more: object) => ({ ...over, team1: { ...over.team1, ...more } });
    expect(mayPlayAgain(over, "me", true)).toBe(true);
    expect(mayPlayAgain(with1({ captain_id: "me" }), "me", false)).toBe(true);
    expect(mayPlayAgain(with1({ team_players: [{ user_id: "me" }] }), "me", false)).toBe(true);
    // For anybody else both teams would be left out.
    expect(mayPlayAgain(over, "me", false)).toBe(false);
    expect(mayPlayAgain(over, undefined, false)).toBe(false);
  });

  it("is not that while a match goes on, nor in a tournament, whose matches are made there", () => {
    expect(mayPlayAgain(makeMatch({ status: "abandoned" }), "me", true)).toBe(true);
    for (const status of ["scheduled", "live", "cancelled"] as const) expect(mayPlayAgain(makeMatch({ status }), "me", true)).toBe(false);
    expect(mayPlayAgain(makeMatch({ status: "completed", tournament_id: "cup" }), "me", true)).toBe(false);
  });

  it("says when the next one is, and where only if that is not here", () => {
    const now = new Date(2026, 11, 25, 9, 40);
    const next = { scheduled_at: new Date(2026, 11, 25, 9, 50).toISOString(), venue: "Green Park, pitch 1" };
    expect(whenNext(next, "Green Park, pitch 1", now)).toBe("Today, 09:50");
    expect(whenNext(next, "Green Park, pitch 2", now)).toBe("Today, 09:50 · Green Park, pitch 1");
    expect(whenNext({ scheduled_at: new Date(2026, 11, 27, 8, 0).toISOString(), venue: null }, "Green Park", now)).toBe("Sun 27 Dec, 08:00");
    expect(whenNext({ scheduled_at: null, venue: null }, null, now)).toBe("No time yet");
  });
});
