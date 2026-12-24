import { describe, expect, it } from "vitest";
import { batterSaid, bowlerSaid, fallenOf, inningsSaid, paceOf, restOf, standsOf } from "../../../mobile/src/matches/innings-card";
import { allInnings, openInnings } from "~/lib/match-report";
import type { BattingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

type Partnership = NonNullable<Innings["partnerships"]>[number];

const person = (name: string) => ({ id: name, full_name: name });
const bat = (name: string, runs: number, more: Partial<BattingPerformance> = {}): BattingPerformance => ({
  id: name, match_id: "m1", innings_id: "i", user_id: name, runs_scored: runs, balls_faced: runs + 2, fours: 1, sixes: 0, is_out: false, user: person(name), ...more,
});
const stand = (a: string, b: string, runs: number, more: Partial<Partnership> = {}): Partnership =>
  ({ id: `${a}${b}`, match_id: "m1", innings_id: "i", batsman1_id: a, batsman2_id: b, runs, balls: runs + 1, wicket_number: null, is_current: false, ...more }) as Partnership;

const first = makeInnings({ total_runs: 155, total_wickets: 7, total_balls: 120, is_completed: true, batting_performances: [bat("Arjun Mehta", 60)] });
const second = (more: Partial<Innings> = {}) => makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", target_runs: 156, ...more });

describe("the innings to open first", () => {
  const opened = (match: Match) => openInnings(match)?.id;

  it("is the one in play, and at a break the one that has something in it", () => {
    expect(opened(makeMatch({ innings: [first, second({ total_runs: 12, total_balls: 9, batting_performances: [bat("Lee Brook", 12)] })] }))).toBe("inn-2");
    expect(opened(makeMatch({ innings: [first, second()] }))).toBe("inn-1");
    expect(opened(makeMatch({ innings: [makeInnings()] }))).toBe("inn-1");
    expect(opened(makeMatch())).toBeUndefined();
  });

  it("is the first of a match that is over", () => {
    expect(opened(makeMatch({ status: "completed", innings: [second({ total_runs: 90, is_completed: true }), first] }))).toBe("inn-1");
  });

  it("stays the last one for somebody who watched it to its end", () => {
    const over = makeMatch({ status: "completed", innings: [first, second({ total_runs: 156, is_completed: true })] });
    expect(openInnings(over, true)?.id).toBe("inn-2");
  });
});

describe("an innings' lines", () => {
  it("has its overs and its rate, and says itself in one sentence", () => {
    const [one, two, extra] = allInnings(makeMatch({ innings: [first, second({ total_runs: 122, total_balls: 99, total_wickets: 1 }), makeInnings({ id: "x", innings_number: 3, total_runs: 9, total_balls: 6 })] }));
    expect(paceOf(one!)).toBe("20 ov · RR 7.75");
    expect(paceOf(two!)).toBe("16.3 ov · RR 7.39");
    // Nobody counts the rate of one over, or of none.
    expect(paceOf(extra!, true)).toBe("1 ov");
    expect(paceOf(allInnings(makeMatch({ innings: [makeInnings()] }))[0]!)).toBe("0 ov");
    expect(inningsSaid(one!, null, true)).toBe("Royal Tigers, 155 for 7 in 20 overs, won");
    expect(inningsSaid(two!, "2nd innings")).toBe("Coastal Kings, 122 for 1 in 16.3 overs, 2nd innings");
  });

  it("has nothing to count when it was forfeited", () => {
    const [inn] = allInnings(makeMatch({ innings_per_side: 2, innings: [makeInnings({ declared: true, is_completed: true })] }));
    expect(paceOf(inn!)).toBeNull();
    expect(inningsSaid(inn!, "1st innings")).toBe("Royal Tigers, forfeited, 1st innings");
  });

  it("tells the best stand below it, unless that is a key moment", () => {
    const of = (runs: number) => restOf(makeMatch(), makeInnings({ total_runs: 155, is_completed: true, partnerships: [stand("Arjun Mehta", "Lee Brook", runs, { wicket_number: 1 })] }), 12);
    expect(of(22)).toBe("Extras 12 · Best stand 22 (23)");
    expect(of(38)).toBe("Extras 12 · Best stand 38 (39)");
    expect(of(39)).toBe("Extras 12");
    expect(restOf(makeMatch(), makeInnings(), 0)).toBe("Extras 0");
  });

  it("says a batter in one sentence, with whole names", () => {
    const [inn] = allInnings(makeMatch({
      innings: [makeInnings({
        batting_performances: [bat("Arjun Mehta", 37, { is_out: true, dismissal_type: "caught" }), bat("Lee Brook", 1, { fours: 0, sixes: 1 })],
        fall_of_wickets: [{ id: "f", match_id: "m1", innings_id: "i", wicket_number: 1, runs_at_fall: 40, overs_at_fall: 5.2, batsman_out_id: "Arjun Mehta", dismissal_type: "caught", bowler: person("Max Stone"), fielder: person("Jo Hill"), bowler_id: "a", fielder_id: "b" }],
      })],
    }));
    expect(inn!.batters.map(batterSaid)).toEqual(["Arjun Mehta, 37 off 39, 1 four, 0 sixes, strike rate 94.9, Out, caught by Jo Hill", "Lee Brook, 1 off 3, 0 fours, 1 six, strike rate 33.3, not out"]);
  });

  it("says a bowler the same way", () => {
    const row = { userId: "x", name: "Max Stone", overs: "4.0", maidens: 1, runs: 18, wickets: 3, economy: "4.50" };
    expect(bowlerSaid(row)).toBe("Max Stone, 3 for 18 in 4 overs, 1 maiden, economy 4.50");
    expect(bowlerSaid({ ...row, bowling: true, overs: "0.0", maidens: 0, runs: 0, wickets: 0, economy: "—" })).toBe("Max Stone, bowling, 0 for 0 in 0 overs");
    expect(bowlerSaid({ ...row, bowling: false, overs: "1.0", maidens: 0 })).toBe("Max Stone, from the other end, 3 for 18 in 1 over, economy 4.50");
  });

  it("lists the wickets in order, each with who to go to", () => {
    const fell = (n: number, runs: number, over: number, id: string) => ({ id: `${n}`, match_id: "m1", innings_id: "i", wicket_number: n, runs_at_fall: runs, overs_at_fall: over, batsman_out_id: id });
    const match = makeMatch({ team1: { id: "t1", name: "Royal Tigers", team_players: [{ id: "p", team_id: "t1", user_id: "x", user: { id: "x", full_name: "Sam Field" } }] } });
    expect(fallenOf(match, makeInnings({ fall_of_wickets: [fell(2, 88, 12.4, "x"), { ...fell(1, 40, 5.2, "y"), batsman: person("Arjun Mehta") }] }))).toEqual([
      { id: "y", name: "Arjun Mehta", score: "40/1", over: "5.2", spoken: "Wicket 1, Arjun Mehta, at 40, over 5.2" },
      { id: "x", name: "Sam Field", score: "88/2", over: "12.4", spoken: "Wicket 2, Sam Field, at 88, over 12.4" },
    ]);
  });
});

describe("who batted together", () => {
  const inn = (...partnerships: Partnership[]) => makeInnings({ batting_performances: ["Arjun Mehta", "Lee Brook", "Sam Field"].map((n) => bat(n, 9)), partnerships });

  it("has each one's share, and a bar as long as the stand was good", () => {
    const rows = standsOf(makeMatch(), inn(
      stand("Arjun Mehta", "Lee Brook", 40, { wicket_number: 1, batsman1_runs: 25, batsman1_balls: 20, batsman2_runs: 12, batsman2_balls: 21 }),
      stand("Lee Brook", "Sam Field", 10, { is_current: true }),
    ));
    expect(rows).toMatchObject([
      { wicket: "1st", names: "A Mehta 25 · L Brook 12", runs: "40", balls: 41, parts: [25, 12, 3], length: 1, spoken: "1st wicket, 40 off 41, Arjun Mehta 25, Lee Brook 12" },
      // Before shares were kept: the runs of both.
      { wicket: "2nd", names: "L Brook · S Field", runs: "10*", parts: [10], length: 0.25, spoken: "2nd wicket, 10 off 11, Lee Brook, Sam Field, still in" },
    ]);
  });

  it("says a stand nobody ended, and one a retirement did", () => {
    const rows = standsOf(makeMatch({ status: "completed" }), inn(stand("Arjun Mehta", "Lee Brook", 20, { wicket_number: 0 }), stand("Lee Brook", "Sam Field", 9, { is_current: true })));
    expect(rows.map((r) => [r.wicket, r.runs, r.spoken.split(", ").at(-1)])).toEqual([["1st", "20", "Retired hurt"], ["1st", "9*", "unbroken"]]);
    expect(standsOf(makeMatch(), inn())).toEqual([]);
  });
});
