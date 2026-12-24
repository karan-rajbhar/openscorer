import { describe, expect, it } from "vitest";
import { initialAndSurname } from "~/lib/surname";
import { isWhole, pictureOf } from "../../../mobile/src/matches/picture-data";
import type { BattingPerformance, BowlingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const bat = (name: string, runs: number, balls: number, out = true): BattingPerformance => ({
  id: name, match_id: "m1", innings_id: "i", user_id: name, runs_scored: runs, balls_faced: balls, fours: 0, sixes: 0, is_out: out, user: { id: name, full_name: name },
});
const bowl = (name: string, balls: number, runs: number, wickets: number) =>
  ({ id: name, match_id: "m1", innings_id: "i", user_id: name, overs_bowled: 0, balls_bowled: balls, runs_conceded: runs, wickets_taken: wickets, user: { id: name, full_name: name } }) as unknown as BowlingPerformance;

const first = (over: Partial<Innings> = {}) => makeInnings({
  total_runs: 156, total_wickets: 7, total_balls: 120, is_completed: true,
  batting_performances: [bat("Arjun Mehta", 12, 10), bat("Sam Field", 64, 41, false), bat("Lee Brook", 30, 22), bat("Jo Hill", 5, 9), bat("Not Yet", 0, 0, false)],
  bowling_performances: [bowl("Max Stone", 24, 31, 3), bowl("Rob Wood", 24, 20, 1)],
  ...over,
});
const second = (over: Partial<Innings> = {}) => makeInnings({
  id: "inn-2", innings_number: 2, team_id: "t2", total_runs: 157, total_wickets: 4, total_balls: 112, is_completed: true, target_runs: 157,
  batting_performances: [bat("Max Stone", 71, 48, false)], bowling_performances: [bowl("Lee Brook", 22, 40, 2)],
  ...over,
});
const over = (more: Partial<Match> = {}) => makeMatch({
  status: "completed", innings: [first(), second()], winning_team_id: "t2", result_description: "Won by 6 wickets",
  scheduled_at: "2026-07-15T09:00:00.000Z", venue: "Mill Lane", ...more,
});

describe("the picture of a match", () => {
  it("says a finished match: both sides, the result, who made it", () => {
    const said = pictureOf(over({ tournament: { id: "c", name: "Valley Cup" } as Match["tournament"], player_of_the_match: { id: "Max Stone", full_name: "Max Stone" } }));
    expect(said).toMatchObject({ title: "Valley Cup", format: "T20 · 20 overs", line: "Coastal Kings won by 6 wickets", award: "Max Stone", foot: "15 Jul 2026 · Mill Lane" });
    expect(said.sides.map((s) => [s.name, s.score, s.under, s.quiet])).toEqual([
      ["Royal Tigers", "156/7", "20.0 ov", true],
      ["Coastal Kings", "157/4", "18.4 ov", false],
    ]);
    expect(said.innings[0]).toEqual({
      batting: "RTG",
      bowling: "CKS",
      batters: [{ name: "S Field", figure: "64*", small: "(41)" }, { name: "L Brook", figure: "30", small: "(22)" }, { name: "A Mehta", figure: "12", small: "(10)" }],
      bowlers: [{ name: "M Stone", figure: "3/31", small: "(4.0)" }, { name: "R Wood", figure: "1/20", small: "(4.0)" }],
    });
    expect(said.innings[1]).toMatchObject({ batting: "CKS", bowling: "RTG", bowlers: [{ figure: "2/40", small: "(3.4)" }] });
  });

  it("has nobody lose a tie", () => {
    const said = pictureOf(over({ winning_team_id: null, result_description: "Match tied" }));
    expect(said.line).toBe("Match tied");
    expect(said.sides.some((s) => s.quiet)).toBe(false);
  });

  it("has a line for who goes through: a long note before it would cut them", () => {
    const said = pictureOf(over({ status: "abandoned", winning_team_id: null, result_description: "Match abandoned: Rain", through: { team_ids: ["t2"], cup: false } }));
    expect(said).toMatchObject({ line: "Match abandoned: Rain", on: "Coastal Kings go through" });
    expect(pictureOf(over()).on).toBeNull();
  });

  it("leaves out what a match without a result has not", () => {
    const rained = pictureOf(over({ status: "abandoned", winning_team_id: null, result_description: null, innings: [first()] }));
    expect(rained.line).toBe("Match abandoned");
    expect(rained.award).toBeNull();
    expect(rained.sides[1]).toMatchObject({ score: null, under: "Did not bat" });
    expect(rained.innings).toHaveLength(1);
    // Never begun: nobody "did not bat", and there are no empty boxes.
    const never = pictureOf(over({ status: "abandoned", winning_team_id: null, result_description: null, innings: [] }));
    expect(never.sides.map((s) => [s.score, s.under])).toEqual([[null, null], [null, null]]);
    expect(never.innings).toEqual([]);
  });

  it("says who a match was awarded to when the others did not turn up", () => {
    const said = pictureOf(over({ status: "abandoned", result_type: "win", result_description: "Match awarded to Coastal Kings: A side did not turn up", innings: [] }));
    expect(said).toMatchObject({ line: "Match awarded to Coastal Kings: A side did not turn up", on: null, award: null, innings: [] });
    expect(said.sides.map((s) => [s.name, s.score, s.under, s.quiet])).toEqual([["Royal Tigers", null, null, true], ["Coastal Kings", null, null, false]]);
  });

  it("says when a match starts, once", () => {
    const said = pictureOf(makeMatch({ status: "scheduled", scheduled_at: "2099-07-15T09:00:00.000Z", venue: "Mill Lane" }));
    expect(said.line).toMatch(/15 Jul/);
    expect(said).toMatchObject({ title: "T20 · 20 overs", format: null, foot: "Mill Lane", innings: [] });
    expect(said.sides.map((s) => [s.score, s.under])).toEqual([[null, null], [null, null]]);
    expect(pictureOf(makeMatch({ status: "scheduled", scheduled_at: null })).line).toBe("Time not set");
  });

  it("says where a live match stands", () => {
    const now = pictureOf(makeMatch({ innings: [first({ is_completed: false, total_runs: 60, total_wickets: 1, total_balls: 48 })] }));
    expect(now.line).toBe("Royal Tigers batting · run rate 7.50");
    expect(now.sides.map((s) => [s.score, s.under, s.quiet])).toEqual([["60/1", "8.0 ov", false], [null, "Yet to bat", true]]);
    const chase = pictureOf(makeMatch({ current_innings: 2, innings: [first(), second({ is_completed: false, total_runs: 100, total_balls: 90 })] }));
    expect(chase.line).toMatch(/57 .*30/);
    // Only the toss so far: the mark says "Live" already.
    expect(pictureOf(makeMatch()).line).toBeNull();
  });

  it("counts overs of another length", () => {
    const said = pictureOf(over({ balls_per_over: 5, innings: [first({ total_balls: 98 }), second()] }));
    expect(said.sides[0]!.under).toBe("19.3 ov");
    expect(said.innings[0]!.bowlers[0]!.small).toBe("(4.4)");
  });

  it("has both innings of a side in a Test", () => {
    const said = pictureOf(over({
      match_format: "Test", innings_per_side: 2, overs_per_innings: null, result_description: "Match drawn", winning_team_id: null,
      innings: [first({ total_runs: 450, declared: true }), second({ target_runs: null }), first({ id: "inn-3", innings_number: 3, total_runs: 212, total_wickets: 3 })],
    } as Partial<Match>));
    expect(said.sides[0]!.score).toBe("450/7d & 212/3");
    expect(said.line).toBe("Match drawn");
  });

  it("shortens a name to what fits", () => {
    expect(["Arjun Mehta", "Ann Lee Brook", "Sam", " Jo  Hill "].map(initialAndSurname)).toEqual(["A Mehta", "A Brook", "Sam", "J Hill"]);
  });

  it("knows a list's match has not all of it", () => {
    expect(isWhole(over())).toBe(true);
    expect(isWhole(makeMatch({ status: "scheduled" }))).toBe(true);
    expect(isWhole(makeMatch({ innings: [makeInnings()] }))).toBe(false);
  });
});
