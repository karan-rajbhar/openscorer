import { describe, expect, it } from "vitest";
import { byDay, endOf, scoreOf, whereOf } from "../../../mobile/src/matches/row-words";
import { sidesInBattingOrder } from "~/lib/cricket";
import type { MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const NOW = new Date(2026, 11, 23, 14, 0);
const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).toISOString();
const fixture = (id: string, scheduled_at: string | null, more: Partial<Match> = {}) => makeMatch({ id, status: "scheduled", scheduled_at, ...more });
const words = (match: Partial<Match>) => endOf(makeMatch(match)).map((l) => l.words);
const done = (result_description: string | null, result_type = "win") => words({ status: "completed", result_type, result_description });
const sides = (m: Match) => sidesInBattingOrder(m) as MatchSide[];

describe("matches under their days", () => {
  it("names the days as people do, with the year when it is another one", () => {
    const list = [
      fixture("live", at(2026, 12, 22, 22), { status: "live" }),
      fixture("late", at(2026, 12, 23, 23)),
      fixture("next", at(2026, 12, 24, 0)),
      fixture("sat", at(2026, 12, 26)),
      fixture("year", at(2027, 1, 2)),
      fixture("none", null),
      fixture("was", at(2026, 12, 22), { status: "completed" }),
    ];
    expect(byDay(list, NOW).map((d) => [d.day, d.matches.map((m) => m.id)])).toEqual([
      ["Live", ["live"]],
      ["Today", ["late"]],
      ["Tomorrow", ["next"]],
      ["Sat 26 Dec", ["sat"]],
      ["Sat 2 Jan 2027", ["year"]],
      ["No date yet", ["none"]],
      ["Yesterday", ["was"]],
    ]);
  });

  it("keeps the order given and says each day once", () => {
    const list = [fixture("b", at(2026, 12, 23, 18)), fixture("c", at(2026, 12, 20)), fixture("a", at(2026, 12, 23, 9))];
    expect(byDay(list, NOW).map((d) => [d.day, d.matches.map((m) => m.id)])).toEqual([["Today", ["b", "a"]], ["Sun 20 Dec", ["c"]]]);
    expect(byDay([], NOW)).toEqual([]);
  });

  it("has a result under the day it was given, when that was before the match's own day", () => {
    const awarded = fixture("awarded", at(2026, 12, 24), { status: "abandoned", winning_team_id: "t1", actual_end_time: at(2026, 12, 23, 9) });
    const off = fixture("off", at(2026, 12, 27), { status: "cancelled", actual_end_time: at(2026, 12, 22, 20) });
    expect(byDay([awarded, off], NOW).map((d) => d.day)).toEqual(["Today", "Yesterday"]);
    expect(whereOf(awarded)).toMatch(/^Wed 23 Dec/);
  });

  it("knows tomorrow on the last day of a year", () => {
    expect(byDay([fixture("a", at(2027, 1, 1))], new Date(2026, 11, 31, 23)).map((d) => d.day)).toEqual(["Tomorrow"]);
  });
});

describe("the end of a match's row", () => {
  it("is the time of one to come, and says when it is late", () => {
    expect(words({ status: "scheduled", scheduled_at: new Date(Date.now() + 3_600_000).toISOString() })).toEqual([expect.stringMatching(/^\d\d:\d\d$/)]);
    expect(words({ status: "scheduled", scheduled_at: at(2020, 1, 4, 9) })).toEqual(["09:00", "Not started"]);
    expect(words({ status: "scheduled", scheduled_at: null })).toEqual([]);
  });

  it("has the ground under the time, unless it is late or the row says it elsewhere", () => {
    const soon = makeMatch({ status: "scheduled", scheduled_at: new Date(Date.now() + 3_600_000).toISOString(), venue: " Oval " });
    expect(endOf(soon).map((l) => l.words)[1]).toBe("Oval");
    expect(endOf(soon, false)).toHaveLength(1);
    expect(words({ status: "scheduled", scheduled_at: at(2020, 1, 4, 9), venue: "Oval" })).toEqual(["09:00", "Not started"]);
    expect(words({ status: "scheduled", scheduled_at: null, venue: "Oval" })).toEqual(["Oval"]);
    expect(words({ status: "completed", result_type: "tie", venue: "Oval" })).toEqual(["Tied"]);
  });

  it("is how far a live one is", () => {
    const first = makeInnings({ total_runs: 120, total_wickets: 6, total_balls: 120, is_completed: true });
    expect(words({ innings: [makeInnings({ total_balls: 75 })] })).toEqual(["Live", "12.3 ov"]);
    expect(words({ innings: [first, makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2" })] })).toEqual(["Live", "Break"]);
    // The score is on its way.
    expect(words({ innings: [] })).toEqual(["Live"]);
  });

  it("does not call a live one live while its score may be old", () => {
    const live = makeMatch({ innings: [makeInnings({ total_balls: 75 })] });
    expect(endOf(live, true, true)).toEqual([{ words: "Reconnecting", strong: false }, { words: "12.3 ov", strong: false }]);
    expect(endOf(live)[0]).toEqual({ words: "Live", strong: true });
  });

  it("is the result without the winner, who stands in bold", () => {
    expect(done("Royal Tigers won by 24 runs")).toEqual(["Won by", "24 runs"]);
    expect(done("Coastal Kings won by 1 wicket (revised target)")).toEqual(["Won by", "1 wicket"]);
    expect(done("Royal Tigers won by an innings and 20 runs")).toEqual(["Innings and", "20 runs"]);
    expect(done("Royal Tigers won by 2 wickets (Super Over)")).toEqual(["Won in", "Super Over"]);
    expect(done("Match tied", "tie")).toEqual(["Tied"]);
    expect(done("Match drawn", "draw")).toEqual(["Drawn"]);
    expect(done("Rain", "no_result")).toEqual(["No result"]);
    expect(done("Coastal Kings won, the others did not come")).toEqual(["Won"]);
    expect(done(null)).toEqual(["Finished"]);
    expect(words({ status: "abandoned" })).toEqual(["Abandoned"]);
    expect(words({ status: "abandoned", result_type: "win", winning_team_id: "t2", result_description: "Match awarded to Coastal Kings: A side did not turn up" })).toEqual(["Awarded"]);
  });
});

describe("a match that stands alone", () => {
  it("says its day and its ground, a live one only the ground", () => {
    const old = { scheduled_at: at(2020, 1, 4), venue: "Oval" };
    expect(whereOf(makeMatch({ status: "completed", ...old }))).toBe("Sat 4 Jan 2020, Oval");
    expect(whereOf(makeMatch({ status: "live", ...old }))).toBe("Oval");
    expect(whereOf(makeMatch({ status: "completed", scheduled_at: old.scheduled_at, venue: null }))).toBe("Sat 4 Jan 2020");
  });
});

describe("a match's row", () => {
  const over = makeMatch({
    status: "completed",
    result_type: "win",
    result_description: "Coastal Kings won by 3 wickets",
    innings: [
      makeInnings({ total_runs: 120, total_wickets: 10, is_completed: true }),
      makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", total_runs: 124, total_wickets: 7, is_completed: true }),
    ],
  });

  it("has a score for a side that has batted", () => {
    expect(sides(over).map((s) => scoreOf(over, s))).toEqual(["120/10", "124/7"]);
    const next = fixture("m1", null);
    expect(sides(next).map((s) => scoreOf(next, s))).toEqual([null, null]);
  });

  it("shows both innings of a Test", () => {
    const test = makeMatch({
      innings_per_side: 2,
      innings: [
        makeInnings({ total_runs: 245, total_wickets: 10, is_completed: true }),
        makeInnings({ id: "i2", innings_number: 2, team_id: "t2", total_runs: 200, total_wickets: 10, is_completed: true }),
        makeInnings({ id: "i3", innings_number: 3, total_runs: 80, total_wickets: 4 }),
      ],
    });
    expect(scoreOf(test, sides(test)[0]!)).toBe("245 & 80/4");
  });
});
