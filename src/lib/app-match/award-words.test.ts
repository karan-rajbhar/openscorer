import { describe, expect, it } from "vitest";
import { awardMatch, awardMessage, awardOf } from "../../../mobile/src/matches/award-words";
import type { BattingPerformance, BowlingPerformance, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const bat = (name: string, runs: number, balls: number, more: Partial<BattingPerformance> = {}): BattingPerformance => ({
  id: name, match_id: "m1", innings_id: "i", user_id: name, runs_scored: runs, balls_faced: balls, fours: 5, sixes: 3, is_out: true, user: { id: name, full_name: name }, ...more,
});
const bowl = (name: string, balls: number, runs: number, wickets: number, maidens = 0) =>
  ({ id: name, match_id: "m1", innings_id: "i", user_id: name, overs_bowled: 0, balls_bowled: balls, runs_conceded: runs, wickets_taken: wickets, maidens, user: { id: name, full_name: name } }) as unknown as BowlingPerformance;

const match = (more: Partial<Match> = {}) => makeMatch({
  status: "completed", winning_team_id: "t1", result_description: "Won by 12 runs", scheduled_at: "2026-07-15T09:00:00.000Z", venue: "Mill Lane",
  player_of_the_match: { id: "Sam Field", full_name: "Sam Field" },
  innings: [
    makeInnings({ total_runs: 156, total_wickets: 7, total_balls: 120, is_completed: true, batting_performances: [bat("Arjun Mehta", 30, 22), bat("Sam Field", 64, 38, { is_out: false })], bowling_performances: [bowl("Max Stone", 24, 31, 3)] }),
    makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", total_runs: 144, total_wickets: 9, total_balls: 120, is_completed: true, batting_performances: [bat("Max Stone", 0, 2)], bowling_performances: [bowl("Sam Field", 24, 18, 3, 1), bowl("Lee Brook", 6, 4, 3)] }),
  ],
  ...more,
});

describe("the player of the match", () => {
  it("has what they did with the bat and with the ball", () => {
    const award = awardOf(match())!;
    expect(award).toMatchObject({ name: "Sam Field", team: "Royal Tigers", side: { short_name: "RTG" }, line: "64* off 38 and 3/18 in 4 overs", spoken: "64 not out off 38 and 3 for 18 in 4 overs" });
    expect(award.figures.map((f) => f.rest)).toEqual([[["Fours", "5"], ["Sixes", "3"], ["Strike rate", "168.4"]], [["Economy", "4.50"], ["Maiden", "1"]]]);
    expect(awardMessage(award)).toBe("Player of the match: Sam Field, 64* off 38 and 3/18 in 4 overs");
  });

  it("fits each figure in one line on the page, without what was not done", () => {
    const rows = (m: Match) => awardOf(m)!.figures.map((f) => `${f.big} ${f.row.replace(/\u00a0/g, " ")}`);
    // Where it needs a second line, no figure is torn from its name.
    expect(awardOf(match())!.figures.flatMap((f) => f.row.split(" · ")).filter((part) => part.includes(" "))).toEqual([]);
    expect(rows(match())).toEqual(["64* off 38 · 5 fours · 3 sixes · SR 168.4", "3/18 in 4 overs · 1 maiden · Econ 4.50"]);
    const small = (fours: number, balls: number) => match({
      innings: [makeInnings({ total_runs: 4, total_wickets: 1, total_balls: 6, is_completed: true, batting_performances: [bat("Sam Field", fours * 4, balls, { fours, sixes: 0 })], bowling_performances: [] })],
    });
    expect(rows(small(1, 3))).toEqual(["4 off 3 · 1 four · SR 133.3"]);
    expect(rows(small(0, 2))).toEqual(["0 off 2 · SR 0.0"]);
  });

  it("has one block for who only bowled, and none for who did neither", () => {
    expect(awardOf(match({ player_of_the_match: { id: "Lee Brook", full_name: "Lee Brook" } }))).toMatchObject({ team: "Royal Tigers", figures: [{ big: "3/4", under: "in 1 over", rest: [["Economy", "4.00"]] }] });
    const field = awardOf(match({ player_of_the_match: { id: "x", full_name: "Jo Hill" } }))!;
    expect(field).toMatchObject({ team: null, side: null, figures: [], line: "" });
    expect(awardMessage(field)).toBe("Player of the match: Jo Hill");
  });

  it("counts overs of another length", () => {
    expect(awardOf(match({ balls_per_over: 5 }))!.figures[1]).toMatchObject({ under: "in 4.4 overs", rest: [["Economy", "3.75"], ["Maiden", "1"]] });
  });

  it("is there once the match is over", () => {
    expect(awardOf(match({ status: "live" }))).toBeNull();
    expect(awardOf(match({ player_of_the_match: null }))).toBeNull();
  });

  it("says which match, on their picture", () => {
    expect(awardMatch(match())).toEqual({ teams: "Royal Tigers v Coastal Kings", result: "Royal Tigers won by 12 runs", foot: "15 Jul 2026 · Mill Lane" });
  });
});
