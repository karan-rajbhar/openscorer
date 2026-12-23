import { describe, expect, it } from "vitest";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import {
  againstOf, battingFigures, bowlingFigures, byMonth, careerOf, dayOf, didAloud, didOf, fieldingFigures, formOf, inAll, inYear, nearMarks, outcomeOf, outOf, playerTabs, sidesOf, waysOut, yearsOf,
  type Played,
} from "../../../mobile/src/players/figures";

const bat = (runs: number, balls: number, more = {}) => ({ innings_id: "i1", innings_number: 1, user_id: "p", runs_scored: runs, balls_faced: balls, fours: 0, sixes: 0, is_out: true, dismissal_type: "caught", ...more });
const bowl = (wickets: number, runs: number, balls: number, more = {}) => ({ innings_id: "i2", innings_number: 2, user_id: "p", wickets_taken: wickets, runs_conceded: runs, balls_bowled: balls, overs_bowled: Math.floor(balls / 6), maidens: 0, ...more });
let n = 0;
const played = (more: Record<string, unknown> = {}): Played =>
  ({ id: `r${++n}`, user_id: "p", match_id: `m${n}`, match_date: "2026-07-12T09:00:00Z", batting: [], bowling: [], fielding: { catches: 0, stumpings: 0, run_outs: 0 }, ...more }) as unknown as Played;

const RECORDS = [
  played({ match_date: "2026-08-02T09:00:00Z", batting: [bat(52, 40, { fours: 5, sixes: 2 })], bowling: [bowl(3, 18, 24, { maidens: 1 })] }),
  played({ match_date: "2026-07-12T09:00:00Z", batting: [bat(0, 1, { dismissal_type: "bowled" })], fielding: { catches: 2, stumpings: 0, run_outs: 1 } }),
  played({ match_date: "2025-07-12T09:00:00Z", batting: [bat(20, 25, { is_out: false, dismissal_type: null })], bowling: [bowl(0, 9, 0)] }),
];

describe("a player's figures in the app", () => {
  it("add up, all time and by season", () => {
    expect(yearsOf(RECORDS)).toEqual([2026, 2025]);
    const all = careerOf(RECORDS);
    expect(all.figures).toMatchObject({ matches: 3, runs: 72, wickets: 3, catches: 2 });
    const parts = yearsOf(RECORDS).map((y) => careerOf(inYear(RECORDS, y)).figures.runs);
    expect(parts).toEqual([52, 20]);
    expect(Object.fromEntries(battingFigures(all))).toEqual({
      Innings: 3, "Not outs": 1, Runs: 72, Highest: "52", Average: 36, "Strike rate": 109.09, Fours: 5, Sixes: 2, "In boundaries": "44%", Ducks: 1, Fifties: 1,
    });
    expect(Object.fromEntries(bowlingFigures(all))).toEqual({ Overs: "4.0", Wickets: 3, Best: "3/18", Average: 9, Economy: 6.75, "Strike rate": 8, Maidens: 1, "3 or more": 1 });
    expect(fieldingFigures(all)).toEqual([["Catches", 2], ["Stumpings", 0], ["Run outs", 1]]);
  });

  it("say nothing that is not known", () => {
    const none = careerOf([played({ batting: [bat(4, 3, { is_out: false })] })]);
    expect(Object.fromEntries(battingFigures(none))).toMatchObject({ Average: "–", Ducks: 0 });
    expect(Object.fromEntries(bowlingFigures(none))).toMatchObject({ Best: "–", Economy: "–", "Strike rate": "–" });
    expect(fieldingFigures(none)).toBeNull();
    expect(waysOut(none.batting)).toEqual([]);
  });

  it("count how they got out, the rare ways together", () => {
    const out = (ways: string[]) => careerOf(ways.map((dismissal_type) => played({ batting: [bat(1, 1, { dismissal_type })] }))).batting;
    expect(waysOut(out(["caught", "bowled", "caught"]))).toEqual([{ way: "Caught", count: 2 }, { way: "Bowled", count: 1 }]);
    const many = waysOut(out(["caught", "caught", "bowled", "bowled", "lbw", "lbw", "run_out", "run_out", "stumped", "hit_wicket"]));
    expect(many).toHaveLength(5);
    expect(many.at(-1)).toEqual({ way: "Other", count: 2 });
  });

  it("show the latest at the end, a Test's second innings after its first", () => {
    const test = played({ match_date: "2026-08-09T09:00:00Z", batting: [bat(7, 12), bat(61, 90, { innings_id: "i3", innings_number: 3 })], bowling: [bowl(1, 30, 60), bowl(4, 22, 48)] });
    const { bat: innings, bowl: spells } = formOf(careerOf([test, ...RECORDS]));
    expect(innings.map((b) => b.figure)).toEqual(["20*", "0", "52", "7", "61"]);
    expect(spells.map((b) => b.figure)).toEqual(["3/18", "1/30", "4/22"]);
    expect(formOf(careerOf(Array.from({ length: 12 }, (_, d) => played({ match_date: `2026-07-${30 - d}`, batting: [bat(d, 9)] })))).bat.map((b) => b.figure)).toEqual(["9", "8", "7", "6", "5", "4", "3", "2", "1", "0"]);
  });

  it("name the round figure close by, and only then", () => {
    const f = careerOf([]).figures;
    expect(nearMarks({ ...f, runs: 488, wickets: 49, matches: 60 })).toEqual(["12 runs to 500", "1 wicket to 50"]);
    expect(nearMarks({ ...f, runs: 500, wickets: 0, matches: 0 })).toEqual([]);
    expect(nearMarks({ ...f, runs: 99_999, wickets: 900, matches: 999 })).toEqual([]);
    expect(inAll({ ...f, runs: 488, wickets: 1, matches: 60 })).toBe("488 runs and 1 wicket in 60 matches");
    expect(inAll(f)).toBeNull();
  });

  it("have a tab only for what there is, whatever the season", () => {
    const tabs = (records: Played[], has = { matches: records.length > 0, teams: true }) => playerTabs(careerOf(records), has).map((t) => t.value);
    expect(tabs(RECORDS)).toEqual(["overview", "matches", "batting", "bowling", "teams"]);
    // Down as a bowler, without a ball bowled.
    expect(tabs([RECORDS[2]!])).toEqual(["overview", "matches", "batting", "teams"]);
    expect(tabs([], { matches: false, teams: false })).toEqual(["overview"]);
  });
});

describe("one match of a player in the app", () => {
  it("says what they did, the bat first", () => {
    const all = played({ batting: [bat(34, 20, { is_out: false })], bowling: [bowl(2, 18, 24)], fielding: { catches: 2, stumpings: 1, run_outs: 0 } });
    const texts = (record: Played) => didOf(record).map((d) => d.text);
    expect(texts(all)).toEqual(["34* (20)", "2/18", "2 ct, 1 st"]);
    expect(didAloud(all)).toBe("34 not out off 20, 2 for 18, 2 catches, 1 stumping");
    expect(texts(played({ fielding: { catches: 0, stumpings: 0, run_outs: 1 } }))).toEqual(["1 ro"]);
    // A Test: both innings, and a spell never bowled is none.
    expect(texts(played({ batting: [bat(34, 60), bat(12, 9, { is_out: false })], bowling: [bowl(0, 0, 0)] }))).toEqual(["34 & 12*"]);
    expect(didOf(played())).toEqual([]);
    // A bowler's day is marked, whatever they made with the bat.
    expect(didOf(played({ batting: [bat(1, 3)], bowling: [bowl(5, 23, 24)] })).map((d) => d.good)).toEqual([false, true]);
    expect(didOf(played({ batting: [bat(12, 9), bat(50, 41)] }))).toEqual([{ text: "12 & 50", good: true }]);
  });

  it("says how they got out, and nothing for not out", () => {
    expect(outOf(played({ batting: [bat(1, 1, { dismissal_type: "run_out" })] }))).toBe("Run out");
    expect(outOf(played({ batting: [bat(1, 1, { is_out: false, dismissal_type: null })] }))).toBeNull();
    expect(outOf(played({ batting: [bat(1, 1, { is_out: false, dismissal_type: "retired_hurt" })] }))).toBe("Retired hurt");
  });

  const innings = [makeInnings({ id: "i1", team_id: "t1" }), makeInnings({ id: "i2", team_id: "t2", innings_number: 2 })];
  const match = (more: Partial<Match> = {}) => makeMatch({ status: "completed", innings, winning_team_id: "t1", result_type: "win", ...more });
  const none = new Set<string>();

  it("knows their side from the scorecard, whatever squad they are in now", () => {
    const elsewhere = new Set(["t2"]);
    expect(sidesOf(played({ batting: [bat(1, 1)] }), match(), elsewhere).other?.name).toBe("Coastal Kings");
    expect(sidesOf(played({ bowling: [bowl(1, 1, 6)] }), match(), elsewhere).own?.name).toBe("Royal Tigers");
    expect(sidesOf(played({ bowling: [bowl(1, 1, 6, { innings_id: "i1" })] }), match(), none).own?.name).toBe("Coastal Kings");
  });

  it("asks the squads when all they did was take a catch, and says both sides when those do not tell", () => {
    const caught = played({ fielding: { catches: 1, stumpings: 0, run_outs: 0 } });
    expect(sidesOf(caught, match(), new Set(["t2"])).other?.name).toBe("Royal Tigers");
    for (const ids of [none, new Set(["t1", "t2"])]) {
      const { own, other } = sidesOf(caught, match(), ids);
      expect(againstOf(match(), other)).toBe("Royal Tigers v Coastal Kings");
      expect(outcomeOf(match(), own)).toBeNull();
    }
  });

  it("says how it went for them", () => {
    const { own, other } = sidesOf(played({ batting: [bat(1, 1)] }), match(), none);
    expect(againstOf(match(), other)).toBe("v Coastal Kings");
    const word = (more: Partial<Match>) => outcomeOf(match(more), own)?.word ?? null;
    expect(word({})).toBe("Won");
    expect(word({ winning_team_id: "t2" })).toBe("Lost");
    expect(word({ winning_team_id: null, result_type: "tie" })).toBe("Tied");
    expect(word({ winning_team_id: null, result_type: "draw" })).toBe("Drawn");
    expect(word({ winning_team_id: null, result_type: null, status: "abandoned" })).toBe("No result");
    expect(word({ winning_team_id: null, result_type: null, status: "live" })).toBe("Live");
    expect(word({ winning_team_id: null, result_type: null })).toBeNull();
  });

  it("stands under its month, the year always said", () => {
    const months = byMonth([...RECORDS, played({ match_date: null })]);
    expect(months.map((m) => [m.month, m.records.length])).toEqual([["August 2026", 1], ["July 2026", 1], ["July 2025", 1], ["No date", 1]]);
    expect(dayOf("2026-07-12T09:00:00Z")).toBe("Sun 12");
    expect(dayOf(null)).toBe("");
  });
});
