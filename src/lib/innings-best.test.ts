import { describe, expect, it } from "vitest";
import { inningsBestOf } from "~/lib/innings-best";
import type { BattingPerformance, BowlingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const bat = (name: string, runs: number, balls: number, more: Partial<BattingPerformance> = {}): BattingPerformance => ({
  id: name, match_id: "m1", innings_id: "i", user_id: name, runs_scored: runs, balls_faced: balls, fours: 0, sixes: 0, is_out: true, user: { id: name, full_name: name }, ...more,
});
const bowl = (name: string, wickets: number, runs: number, balls = 24) =>
  ({ id: name, match_id: "m1", innings_id: "i", user_id: name, balls_bowled: balls, overs_bowled: 0, runs_conceded: runs, wickets_taken: wickets, maidens: 0, user: { id: name, full_name: name } }) as unknown as BowlingPerformance;

const names = (rows: { name: string }[]) => rows.map((r) => r.name);
const one = (innings: Partial<Innings>, match: Partial<Match> = {}) => inningsBestOf(makeMatch({ innings: [makeInnings({ total_runs: 100, total_balls: 90, ...innings })], ...match }))[0]!;

describe("the best of an innings", () => {
  it("are the three with most runs, the quicker first among equals", () => {
    const { batters } = one({ batting_performances: [bat("A", 12, 20), bat("B", 41, 30), bat("C", 41, 22), bat("D", 64, 38), bat("E", 3, 2)] });
    expect(names(batters)).toEqual(["D", "C", "B"]);
  });

  it("are the three with most wickets, the cheaper first among equals", () => {
    const { bowlers } = one({ bowling_performances: [bowl("A", 0, 9), bowl("B", 2, 31), bowl("C", 2, 18), bowl("D", 3, 40), bowl("E", 1, 5)] });
    expect(names(bowlers)).toEqual(["D", "C", "B"]);
  });

  it("have nobody without a wicket or a run once two have some", () => {
    expect(names(one({ bowling_performances: [bowl("A", 0, 9), bowl("B", 1, 31), bowl("C", 2, 18)] }).bowlers)).toEqual(["C", "B"]);
    expect(names(one({ batting_performances: [bat("A", 0, 1), bat("B", 30, 20), bat("C", 9, 9)] }).batters)).toEqual(["B", "C"]);
    // Else the next best, who is all there is to name.
    expect(names(one({ bowling_performances: [bowl("A", 0, 19), bowl("B", 1, 31), bowl("C", 0, 12)] }).bowlers)).toEqual(["B", "C", "A"]);
    expect(names(one({ bowling_performances: [bowl("A", 0, 19), bowl("C", 0, 12)] }).bowlers)).toEqual(["C", "A"]);
    expect(names(one({ batting_performances: [bat("A", 50, 20, { is_out: false }), bat("B", 0, 0, { is_out: false, is_current_batsman: true })] }).batters)).toEqual(["A"]);
  });

  it("have all their figures, and how they got out in little room", () => {
    const { batters, bowlers } = one({
      batting_performances: [bat("Arjun Mehta", 37, 29, { fours: 4, sixes: 1, dismissal_type: "caught" })], bowling_performances: [bowl("Max Stone", 2, 18, 21)],
      fall_of_wickets: [{ id: "f", match_id: "m1", innings_id: "i", wicket_number: 1, runs_at_fall: 40, overs_at_fall: 5.2, batsman_out_id: "Arjun Mehta", dismissal_type: "caught", bowler: { id: "x", full_name: "Max Stone" }, fielder: { id: "y", full_name: "Jo Hill" }, bowler_id: "x", fielder_id: "y" }],
    });
    expect(batters[0]).toMatchObject({ runs: 37, balls: 29, fours: 4, sixes: 1, strikeRate: "127.6", dismissal: "c Jo Hill b Max Stone", dismissalShort: "c J Hill b M Stone" });
    expect(bowlers[0]).toMatchObject({ overs: "3.3", maidens: 0, runs: 18, wickets: 2, economy: "5.14" });
  });
});

describe("the innings of a match", () => {
  const four = [bat("A", 40, 30), bat("B", 30, 30), bat("C", 20, 20), bat("D", 10, 10)];
  const inn = (n: number, team: string, more: Partial<Innings> = {}) => makeInnings({ id: `i${n}`, innings_number: n, team_id: team, total_runs: 100, total_balls: 90, is_completed: true, batting_performances: four, ...more });

  it("come in the order they were played, the winner's marked", () => {
    const all = inningsBestOf(makeMatch({ status: "completed", winning_team_id: "t2", innings: [inn(2, "t2"), inn(1, "t1")] }));
    expect(all.map((b) => [b.inn.id, b.team.name, b.won, b.which, b.batters.length])).toEqual([["i1", "Royal Tigers", false, null, 3], ["i2", "Coastal Kings", true, null, 3]]);
  });

  it("name two each where a side bats twice, and say which", () => {
    const all = inningsBestOf(makeMatch({ innings_per_side: 2, winning_team_id: "t1", innings: [inn(1, "t1"), inn(2, "t2"), inn(3, "t1")] }));
    expect(all.map((b) => [b.which, b.won, b.batters.length])).toEqual([["1st innings", false, 2], ["1st innings", false, 2], ["2nd innings", true, 2]]);
  });

  it("have a super over's score alone", () => {
    const all = inningsBestOf(makeMatch({ winning_team_id: "t1", innings: [inn(1, "t1"), inn(2, "t2"), inn(3, "t2"), inn(4, "t1")] }));
    expect(all.map((b) => [b.which, b.extra, b.won, b.batters.length])).toEqual([[null, false, false, 3], [null, false, false, 3], ["Super over", true, false, 0], ["Super over", true, true, 0]]);
  });

  it("are left out while nobody is known in them", () => {
    expect(inningsBestOf(makeMatch({ innings: [inn(1, "t1"), makeInnings({ id: "i2", innings_number: 2, team_id: "t2" })] })).map((b) => b.inn.id)).toEqual(["i1"]);
    expect(inningsBestOf(makeMatch())).toEqual([]);
  });
});
