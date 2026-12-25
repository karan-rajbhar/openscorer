import { describe, expect, it } from "vitest";
import { earlierOf, liveFiguresOf, waitingFor } from "../../../mobile/src/matches/live-figures";
import { isPlaying, linkLine, matchNote, onTwoLines, quietSince } from "../../../mobile/src/matches/match-words";
import { sidesInBattingOrder } from "~/lib/cricket";
import { inningsBestOf } from "~/lib/innings-best";
import type { MatchSide } from "~/lib/match-lines";
import type { BallEvent, BattingPerformance, BowlingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const person = (name: string) => ({ id: name, full_name: name });
const bat = (name: string, runs: number, balls: number, more: Partial<BattingPerformance> = {}): BattingPerformance => ({
  id: name, match_id: "m1", innings_id: "inn-2", user_id: name, runs_scored: runs, balls_faced: balls, fours: 4, sixes: 1, is_out: false, user: person(name), ...more,
});
const bowl = (name: string, balls: number, runs: number, wickets: number, more: Partial<BowlingPerformance> = {}) =>
  ({ id: name, match_id: "m1", innings_id: "inn-2", user_id: name, balls_bowled: balls, overs_bowled: 0, runs_conceded: runs, wickets_taken: wickets, maidens: 0, user: person(name), ...more }) as unknown as BowlingPerformance;
const ball = (over: number, n: number, runs: number, more: Partial<BallEvent> = {}): BallEvent => ({
  id: `${over}.${n}`, match_id: "m1", innings_id: "inn-2", over_number: over, ball_number: n, batsman_id: "Arjun Mehta", bowler_id: "Max Stone", runs_scored: runs, extras: 0, is_wicket: false, seq: over * 10 + n, ...more,
});

const first = makeInnings({ total_runs: 155, total_wickets: 7, total_balls: 120, is_completed: true });
/** Coastal Kings 122/3 after 16.3 overs, chasing 156. */
const chase = (more: Partial<Innings> = {}): Innings => makeInnings({
  id: "inn-2", innings_number: 2, team_id: "t2", total_runs: 122, total_wickets: 3, total_balls: 99, target_runs: 156,
  batting_performances: [
    bat("Arjun Mehta", 37, 29, { batting_position: 1, is_current_batsman: true }),
    bat("Lee Brook", 12, 9, { batting_position: 5, is_current_batsman: true, is_striker: true, fours: 1, sixes: 0 }),
    bat("Sam Field", 20, 14, { batting_position: 2, is_out: true }),
  ],
  bowling_performances: [bowl("Max Stone", 21, 18, 2, { is_current_bowler: true, maidens: 1 }), bowl("Jo Hill", 24, 30, 1)],
  partnerships: [{ id: "p", match_id: "m1", innings_id: "inn-2", runs: 34, balls: 21, is_current: true } as unknown as NonNullable<Innings["partnerships"]>[number]],
  fall_of_wickets: [{ id: "f", match_id: "m1", innings_id: "inn-2", wicket_number: 3, runs_at_fall: 88, overs_at_fall: 12.6, batsman_out_id: "Sam Field", dismissal_type: "caught", bowler_id: "Max Stone", fielder_id: "Jo Hill", bowler: person("Max Stone"), fielder: person("Jo Hill") }],
  ...more,
});
const live = (inn: Innings, more: Partial<Match> = {}) => makeMatch({ innings: [first, inn], current_innings: 2, ...more });
const noteOf = (m: Match) => matchNote(m, sidesInBattingOrder(m) as MatchSide[]);

describe("an innings in play", () => {
  it("has both batters with their figures, whoever faces marked, each in their own row", () => {
    expect(liveFiguresOf(live(chase()))!.batters).toEqual([
      { userId: "Arjun Mehta", name: "Arjun Mehta", facing: false, runs: 37, balls: 29, fours: 4, sixes: 1, strikeRate: "127.6" },
      { userId: "Lee Brook", name: "Lee Brook", facing: true, runs: 12, balls: 9, fours: 1, sixes: 0, strikeRate: "133.3" },
    ]);
    // Not a ball faced: no strike rate yet.
    expect(liveFiguresOf(live(chase({ batting_performances: [bat("Jo Hill", 0, 0, { is_current_batsman: true, fours: 0, sixes: 0 })] })))!.batters).toMatchObject([{ strikeRate: "—" }]);
  });

  it("has who bowls, also between two overs, and who does from the other end", () => {
    const names = (inn: Innings, log: BallEvent[] = []) => liveFiguresOf(live(inn), log)!.bowlers.map((b) => [b.name, b.bowling]);
    expect(liveFiguresOf(live(chase()))!.bowlers).toEqual([{ userId: "Max Stone", name: "Max Stone", bowling: true, overs: "3.3", maidens: 1, runs: 18, wickets: 2, economy: "5.14" }]);
    const log = [ball(14, 6, 0, { bowler_id: "Sam Field" }), ball(15, 6, 1, { bowler_id: "Jo Hill" }), ball(16, 6, 1)];
    expect(names(chase(), log)).toEqual([["Max Stone", true], ["Jo Hill", false]]);
    const between = chase({ total_balls: 102, bowling_performances: [bowl("Max Stone", 24, 18, 2), bowl("Jo Hill", 24, 30, 1)] });
    expect(names(between, log)).toEqual([["Max Stone", true], ["Jo Hill", false]]);
    expect(names(between)).toEqual([]);
    // The bowlers of the innings before are not this one's.
    expect(names(chase(), [ball(19, 6, 1, { bowler_id: "Jo Hill", innings_id: "inn-1" }), ball(0, 1, 1)])).toEqual([["Max Stone", true]]);
  });

  it("says what a chase takes, and how likely it is", () => {
    const now = liveFiguresOf(live(chase()))!;
    expect(now.rates).toEqual([["Required", "9.71"], ["Run rate", "7.39"], ["Target", "156"]]);
    expect(now.chance!.sides.map((s) => s.name)).toEqual(["CKS", "RTG"]);
    expect(now.chance!.sides[0]!.percent + now.chance!.sides[1]!.percent).toBe(100);
    expect(now.chance!.spoken).toMatch(/^Estimate: Coastal Kings \d+ percent to win$/);
  });

  it("goes on with whoever bats on alone, who has one wicket left", () => {
    const lee = bat("Lee Brook", 12, 9, { batting_position: 5, is_current_batsman: true, is_striker: true });
    const now = (more: Partial<Innings>, rule: Partial<Match> = { last_man_stands: true }) =>
      liveFiguresOf(live(chase({ total_wickets: 5, batting_performances: [lee], partnerships: [], ...more }), { wickets_per_innings: 5, ...rule }))!;
    const alone = now({ lone_batter_id: "Lee Brook" });
    expect(alone.batters.map((b) => [b.name, b.facing])).toEqual([["Lee Brook", true]]);
    expect(alone.chance!.sides[0]!.percent).toBeGreaterThan(0);
    expect(alone.facts.map((f) => f.label)).toEqual(["Last wicket"]);
    expect(now({}, {}).chance!.sides[0]!.percent).toBe(0);
  });

  it("follows a revised target's overs", () => {
    const now = liveFiguresOf(live(chase({ target_runs: 130 }), { dls_revision: { innings_number: 2, overs: 18, target_runs: 130 } as unknown as Match["dls_revision"] }))!;
    expect(now.rates.slice(0, 3)).toEqual([["Required", "5.33"], ["Run rate", "7.39"], ["Target", "130"]]);
  });

  it("has a likely total for the side batting first, once there is something to go by", () => {
    const now = (balls: number, runs: number) => liveFiguresOf(makeMatch({ innings: [makeInnings({ total_runs: runs, total_wickets: 1, total_balls: balls })] }))!;
    expect(now(60, 80).rates).toEqual([["Run rate", "8.00"], ["Estimated total", expect.stringMatching(/^\d+ to \d+$/)]]);
    expect(now(60, 80).chance).toBeNull();
    expect(now(6, 9).rates).toEqual([["Run rate", "9.00"]]);
    expect(now(0, 0).rates).toEqual([]);
  });

  it("has a Test's lead or deficit, and no estimate", () => {
    const test = (n: number, runs: number, more: Partial<Innings> = {}) => liveFiguresOf(makeMatch({ innings_per_side: 2, overs_per_innings: null as unknown as number, innings: [first, makeInnings({ id: "inn-2", innings_number: n, team_id: "t2", total_runs: runs, total_wickets: 2, total_balls: 120, ...more })] }))!;
    expect(test(2, 100).rates).toEqual([["Trail", "55"], ["Run rate", "5.00"]]);
    expect(test(2, 175).rates[0]).toEqual(["Lead", "20"]);
    expect(test(2, 155).rates[0]).toEqual(["Scores", "Level"]);
    // The last innings of all: runs, and no overs to count them by.
    expect(test(4, 100, { target_runs: 230 })).toMatchObject({ rates: [["To win", "130"], ["Run rate", "5.00"], ["Target", "230"]], chance: null });
  });

  const factsOf = (inn: Innings, log: BallEvent[] = []) => liveFiguresOf(live(inn), log)!.facts;

  it("tells the two together, and the last wicket with how it fell", () => {
    expect(factsOf(chase())).toEqual([
      { label: "Partnership", value: "34 off 21, 9.71 an over", spoken: "Partnership, 34 off 21, 9.71 an over" },
      { label: "Last wicket", id: "Sam Field", value: "88/3", under: "Sam Field 20 (14), c J Hill b M Stone", spoken: "Last wicket, Sam Field, 20 off 14, c J Hill b M Stone, at 88 for 3" },
    ]);
    expect(factsOf(chase({ fall_of_wickets: [], partnerships: [] }))).toEqual([]);
  });

  it("tells the last five overs, once there were more and no ball is missing", () => {
    /** Seven overs of a run a ball, a wicket in the first and in the last. */
    const log = Array.from({ length: 42 }, (_, i) => ball(Math.floor(i / 6), (i % 6) + 1, 1, { is_wicket: i === 2 || i === 40, seq: i + 1 }));
    const five = (balls: BallEvent[], more: Partial<Innings> = {}) => factsOf(chase({ fall_of_wickets: [], partnerships: [], ...more }), balls).map((f) => f.value);
    expect(five(log)).toEqual(["30/1, 6.00 an over"]);
    // From ball to ball, not over to over; a wide belongs to the ball after it.
    const wide = ball(2, 1, 0, { id: "w", extras: 1, extra_type: "wide", seq: 12.5 });
    expect(five([...log.slice(0, 12), wide, ...log.slice(12)])).toEqual(["31/1, 6.20 an over"]);
    expect(five([...log.slice(0, 12), wide, ...log.slice(12, 41)])).toEqual(["31/1, 6.20 an over"]);
    expect(five(log.slice(0, 30))).toEqual([]);
    expect(five(log.slice(6))).toEqual([]);
    expect(five(log.filter((_, i) => i !== 20))).toEqual([]);
  });

  it("shows the over, and the one before until its first ball", () => {
    const log = [ball(15, 6, 2), ball(16, 1, 4), ball(16, 1, 0, { extras: 1, extra_type: "wide", id: "w", seq: 162 }), ball(16, 2, 0, { seq: 163 }), ball(16, 3, 1, { seq: 164 })];
    expect(liveFiguresOf(live(chase()), log)!.over).toEqual({ title: "This over", sum: "6 runs", labels: ["4", "wd", "0", "1"] });
    expect(liveFiguresOf(live(chase({ total_balls: 102 })), log)!.over).toMatchObject({ title: "Over 17" });
    expect(liveFiguresOf(live(chase()))!.over).toBeNull();
  });

  it("has the two overs before it in a line each", () => {
    const log = [ball(13, 1, 6), ball(14, 1, 4), ball(14, 2, 0, { is_wicket: true, dismissal_type: "bowled" }), ball(15, 1, 2), ball(16, 1, 1)];
    expect(liveFiguresOf(live(chase()), log)!.before).toEqual([
      { over: 16, runs: 2, labels: ["2"], spoken: "Over 16, 2 runs: 2" },
      { over: 15, runs: 4, labels: ["4", "W"], spoken: "Over 15, 4 runs, 1 wicket: 4, W" },
    ]);
    expect(liveFiguresOf(live(chase()))!.before).toEqual([]);
  });

  it("names who did well earlier, not those in the middle again", () => {
    const earlier = (inn: Innings, log: BallEvent[] = []) => {
      const match = live(inn);
      const rest = earlierOf(inningsBestOf(match).find((b) => b.inn.id === "inn-2"), liveFiguresOf(match, log)!);
      return rest && [rest.batters.map((b) => b.name), rest.bowlers.map((b) => b.name)];
    };
    expect(earlier(chase())).toEqual([["Sam Field"], ["Jo Hill"]]);
    expect(earlier(chase(), [ball(15, 6, 1, { bowler_id: "Jo Hill" })])).toEqual([["Sam Field"], []]);
    expect(earlier(chase({ batting_performances: chase().batting_performances!.slice(0, 2) }), [ball(15, 6, 1, { bowler_id: "Jo Hill" })])).toBeNull();
  });

  it("is over when every innings is", () => {
    expect(liveFiguresOf(live(chase({ is_completed: true })))).toBeNull();
    expect(waitingFor(live(chase({ is_completed: true })))).toBeNull();
  });
});

describe("before the first ball of an innings", () => {
  const next = (more: Partial<Innings> = {}) => makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", target_runs: 156, ...more });

  it("says what comes", () => {
    expect(waitingFor(makeMatch())).toEqual({ title: "About to start", line: "Waiting for the first ball", note: null });
    expect(waitingFor(makeMatch({ innings: [makeInnings()] }))).toEqual({ title: "About to start", line: "Royal Tigers bat first", note: null });
    expect(waitingFor(live(next()))).toEqual({ title: "Innings break", line: "Coastal Kings need 156 to win", note: "in 20 overs, 7.80 an over" });
    expect(waitingFor(live(next({ target_runs: 98 }), { dls_revision: { innings_number: 2, overs: 12, target_runs: 98 } as unknown as Match["dls_revision"] }))).toMatchObject({ note: "in 12 overs, 8.17 an over" });
  });

  it("says who bats next in a Test, and where they stand", () => {
    const test = (inn: Innings) => makeMatch({ innings_per_side: 2, innings: [first, makeInnings({ id: "b", innings_number: 2, team_id: "t2", total_runs: 90, is_completed: true }), inn] });
    expect(waitingFor(test(makeInnings({ id: "c", innings_number: 3, team_id: "t2", follow_on: true })))).toEqual({ title: "Innings break", line: "Coastal Kings bat next, following on", note: "65 runs behind" });
    expect(waitingFor(test(makeInnings({ id: "c", innings_number: 3 })))).toMatchObject({ line: "Royal Tigers bat next", note: "65 runs ahead" });
  });

  it("is over once somebody is in", () => {
    expect(waitingFor(live(chase()))).toBeNull();
    expect(waitingFor(live(next({ batting_performances: [bat("Arjun Mehta", 0, 0)] })))).toBeNull();
  });
});

describe("a super over", () => {
  const tied = makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", total_runs: 155, total_wickets: 9, total_balls: 120, target_runs: 156, is_completed: true });
  const extra = (n: number, team: string, more: Partial<Innings> = {}) => makeInnings({ id: `x${n}`, innings_number: n, team_id: team, ...more });
  const match = (...more: Innings[]) => makeMatch({ innings: [first, tied, ...more] });

  it("has one over, not the match's twenty", () => {
    const chasing = match(extra(3, "t2", { total_runs: 8, total_wickets: 1, total_balls: 6, is_completed: true }), extra(4, "t1", { target_runs: 9, total_runs: 5, total_balls: 3, total_wickets: 1 }));
    expect(liveFiguresOf(chasing)).toMatchObject({ rates: [["Required", "8.00"], ["Run rate", "10.00"], ["Target", "9"]], chance: null });
    expect(noteOf(chasing)).toBe("Super over: Royal Tigers need 4 runs from 3 balls");
  });

  it("is said by name, before it and while it runs", () => {
    expect(waitingFor(match(extra(3, "t2")))).toEqual({ title: "Super over", line: "Coastal Kings bat first", note: null });
    expect(waitingFor(match(extra(3, "t2", { total_runs: 8, total_balls: 6, is_completed: true }), extra(4, "t1", { target_runs: 9 })))).toEqual({ title: "Super over", line: "Royal Tigers need 9 to win", note: "in 1 over" });
    // The main match's chase is over, and its "need 1 run" with it.
    expect(noteOf(match(extra(3, "t2", { total_runs: 7, total_wickets: 1, total_balls: 4 })))).toBe("Super over: Coastal Kings 7/1");
  });
});

describe("a live score that stands still", () => {
  const now = Date.parse("2026-10-22T12:00:00.000Z");
  const ago = (minutes: number) => quietSince(new Date(now - minutes * 60_000).toISOString(), now);

  it("says since when, and not that no ball was bowled: the scorer's phone may have no signal", () => {
    expect(ago(1)).toBeNull();
    expect(ago(4.9)).toBeNull();
    expect(ago(12)).toBe("Updated 12 min ago");
    expect(ago(130)).toMatch(/^Updated at \d/);
    expect(ago(3 * 24 * 60)).toBe("Updated on Mon 19 Oct");
    expect(quietSince(null, now)).toBeNull();
  });

  it("is no wonder at a break", () => {
    expect(isPlaying(live(chase()))).toBe(true);
    expect(isPlaying(live(chase(), { play_break: "tea" } as Partial<Match>))).toBe(false);
    expect(isPlaying(live(makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", target_runs: 156 })))).toBe(false);
    expect(isPlaying(makeMatch({ status: "completed" }))).toBe(false);
  });
});

describe("the words with a match's link", () => {
  it("say how it ended, also when it was abandoned, and nothing of following it then", () => {
    const rained = makeMatch({ status: "abandoned", result_description: "Match abandoned: Rain", through: { team_ids: ["t2"], cup: false } });
    expect(linkLine(rained)).toBe("Match abandoned: Rain. Coastal Kings go through");
    expect(linkLine(makeMatch({ status: "completed", result_description: "Match tied" }))).toBe("Match tied");
    expect([linkLine(makeMatch()), linkLine(makeMatch({ status: "scheduled" }))]).toEqual(["Follow the score live", "Follow the score live"]);
  });
});

describe("a side's name beside its score", () => {
  it("asks for the room it needs on two lines", () => {
    expect(onTwoLines("Lions")).toBe(5);
    expect(onTwoLines("Riverside Lions")).toBe("Riverside".length);
    expect(onTwoLines("Riverside Lions Cricket Club")).toBe("Riverside Lions".length);
    expect(onTwoLines("Under-19 Development XI")).toBe("Development XI".length);
  });
});
