import { describe, expect, it } from "vitest";
import type { BattingPerformance, FallOfWicket, Match } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";
import { galleryMatch } from "../gallery-data";
import { battersOf, bestOf, bowlersOf, howOutForms, isOpen, superOverOf, wholeInnings, yetToBat } from "./innings";

const { state, match } = galleryMatch("live", "normal");
const [first, second] = match.innings! as [NonNullable<Match["innings"]>[number], NonNullable<Match["innings"]>[number]];

describe("how a batter was out", () => {
  const batter = { ...second.batting_performances![0]!, is_out: true, dismissal_type: "caught" };
  const fell = (more: Partial<FallOfWicket>): FallOfWicket => ({ id: "f", match_id: "test", innings_id: second.id, wicket_number: 1, runs_at_fall: 12, overs_at_fall: 1.3, batsman_out_id: batter.user_id, ...more });
  const forms = (more: Partial<FallOfWicket>, change: Partial<BattingPerformance> = {}, m: Match | null = match) =>
    howOutForms(m, { ...second, fall_of_wickets: [fell(more)] }, { ...batter, ...change });
  const by = { bowler_id: "demo-hawks-p10", fielder_id: "demo-hawks-p7" };

  it("names who took it, by id where the row has no names, then says it shorter", () => {
    expect(forms(by)).toEqual(["c Bennett b Khan", "caught b Khan", "caught"]);
    expect(forms({ ...by, bowler: { id: "x", full_name: "Ryan Moss" } })[0]).toBe("c Bennett b Moss");
    expect(forms({ ...by, fielder_id: by.bowler_id })).toEqual(["c & b Khan", "caught"]);
    expect(forms({ ...by, bowler_id: null }, { dismissal_type: "run_out" })).toEqual(["run out (Bennett)", "run out"]);
    expect(forms(by, { dismissal_type: "lbw" })).toEqual(["lbw b Khan", "lbw"]);
  });

  it("says no more than is known", () => {
    expect(forms({}, { dismissal_type: "bowled" }, null)).toEqual(["bowled"]);
    expect(forms({ bowler_id: "gone" }, {}, null)).toEqual(["caught"]);
    expect(forms({}, { is_out: false, dismissal_type: null })).toEqual(["not out"]);
    expect(forms({}, { is_out: false, dismissal_type: "retired_hurt" })).toEqual(["retired hurt"]);
  });
});

describe("who had a part in an innings", () => {
  it("those who batted, who came in and has not faced yet too; the rest of the side is yet to bat", () => {
    expect(battersOf(second).map((b) => b.user?.full_name).slice(-2)).toEqual(["Ravi Iyer", "Ben Carter"]);
    expect(yetToBat(match, second, 1)).toEqual(["Omar Siddiqui", "Jay Patel", "Max Holloway", "Dev Nair"]);
    const waiting = { ...second, batting_performances: [...second.batting_performances!, { ...second.batting_performances![0]!, user_id: "demo-rangers-p8", batting_position: 8, balls_faced: 0, runs_scored: 0, is_out: false, dismissal_type: null }] };
    // Named for the innings, not in yet.
    expect(yetToBat(match, waiting, 1)).toContain("Omar Siddiqui");
    expect(yetToBat(null, second, 1)).toEqual([]);
  });

  it("those who bowled, and who begins to", () => {
    const fresh = { ...second.bowling_performances![0]!, id: "new", balls_bowled: 0, overs_bowled: 0 };
    const rows = (current: boolean) => bowlersOf({ ...second, bowling_performances: [...second.bowling_performances!, { ...fresh, is_current_bowler: current }] });
    expect(rows(true)).toHaveLength(6);
    expect(rows(false)).toHaveLength(5);
  });

  it("who did most: a wicket counts as twenty runs, and nobody where nothing was done", () => {
    expect(bestOf(match, [first], 6)).toMatchObject({ person: { name: "Rohan Desai", side: 2 }, value: "52" });
    const five = { ...first, bowling_performances: first.bowling_performances!.map((b, i) => (i ? b : { ...b, wickets_taken: 5, runs_conceded: 19, balls_bowled: 22 })) };
    expect(bestOf(match, [first, five], 6)).toMatchObject({ person: { name: "Ben Carter", side: 1 }, value: "5-19", note: "3.4 overs" });
    const { match: bare } = galleryMatch("first", "bare");
    expect(bestOf(bare, [{ ...first, batting_performances: [], bowling_performances: [] }], 6)).toBeNull();
  });
});

it("is open while somebody bats in it, at lunch too, and no longer when it or the match is over", () => {
  const open = (change: Partial<LiveMatchState>, innings = second) => isOpen({ ...state, ...change }, innings);
  expect(open({})).toBe(true);
  expect(open({ innings_per_side: 2, status: "innings_break", play_break: "lunch" })).toBe(true);
  expect(open({}, first)).toBe(false);
  expect(open({ innings_completed: true })).toBe(false);
  expect(open({ status: "completed" })).toBe(false);
});

it("a whole innings by its own rows", () => {
  const sum = (key: "fours" | "sixes") => first.batting_performances!.reduce((n, b) => n + b[key], 0);
  expect(wholeInnings(first)).toEqual({ runs: 156, wickets: first.total_wickets, balls: 120, fours: sum("fours"), sixes: sum("sixes"), extras: first.extras_total });
});

it("a super over's score is the last one's", () => {
  const over = (n: number, team_id: string, total_runs: number) => ({ ...first, id: `so-${n}`, innings_number: n, team_id, total_runs, total_wickets: 1 });
  const innings = [first, second, over(3, match.team1_id, 9), over(4, match.team2_id, 9), over(5, match.team2_id, 14), over(6, match.team1_id, 7)];
  const done = { ...state, innings_number: 6, total_runs: 7, total_wickets: 2 };
  expect([1, 2].map((no) => superOverOf(done, { ...match, innings }, no as 1 | 2))).toEqual(["7-2", "14-1"]);
  expect(superOverOf(state, match, 1)).toBeNull();
  expect(superOverOf({ ...done, innings_per_side: 2 }, { ...match, innings }, 1)).toBeNull();
});
