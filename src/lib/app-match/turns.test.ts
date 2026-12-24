import { describe, expect, it } from "vitest";
import { competitionOf, detailsOf } from "../../../mobile/src/matches/details";
import { recordOf } from "../../../mobile/src/matches/record";
import { chiefTurns, collapseOf, turnsOf } from "../../../mobile/src/matches/turns";
import type { HistoricalMatchSummary } from "~/lib/hooks/useMatchQueries";
import type { BattingPerformance, BowlingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const person = (name: string) => ({ id: name, full_name: name });
const bat = (name: string, runs: number, more: Partial<BattingPerformance> = {}): BattingPerformance => ({
  id: name, match_id: "m1", innings_id: "i", user_id: name, runs_scored: runs, balls_faced: 40, fours: 1, sixes: 0, is_out: true, user: person(name), ...more,
});
const bowl = (name: string, wickets: number) =>
  ({ id: name, match_id: "m1", innings_id: "i", user_id: name, overs_bowled: 0, balls_bowled: 24, runs_conceded: 18, wickets_taken: wickets, maidens: 0, user: person(name) }) as unknown as BowlingPerformance;
/** The wickets of an innings by the score each fell at. */
const falling = (...runs: number[]) => runs.map((r, i) => ({ id: `${i}`, match_id: "m1", innings_id: "i", wicket_number: i + 1, runs_at_fall: r, overs_at_fall: i + 1.2, batsman_out_id: `b${i}` }));
const stand = (wicket: number, runs: number) => ({ batsman1_id: "Arjun Mehta", batsman2_id: "Lee Brook", runs, balls: 48, wicket_number: wicket, is_current: false }) as NonNullable<Innings["partnerships"]>[number];

describe("a side that fell apart", () => {
  const worst = (...runs: number[]) => {
    const fall = collapseOf(makeInnings({ fall_of_wickets: falling(...runs) }));
    return fall && [fall.wickets, fall.runs, fall.first.wicket_number, fall.last.wicket_number];
  };

  it("lost three or more for few runs, the most wickets first", () => {
    expect(worst(40, 88, 90, 95, 101, 106)).toEqual([5, 18, 2, 6]);
    expect(worst(10, 12, 15, 90, 91, 92)).toEqual([3, 2, 4, 6]);
  });

  it("did not when the wickets were spread", () => {
    expect(worst(10, 40, 70, 100)).toBeNull();
    expect(worst(10, 11)).toBeNull();
    expect(worst()).toBeNull();
  });
});

describe("what a match turned on", () => {
  const first = makeInnings({
    total_runs: 155, is_completed: true, partnerships: [stand(1, 20), stand(2, 72)],
    batting_performances: [bat("Arjun Mehta", 64), bat("Lee Brook", 52, { is_out: false })], bowling_performances: [bowl("Max Stone", 3)],
  });
  const second = makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", total_runs: 106, is_completed: true, fall_of_wickets: falling(40, 88, 90, 95, 101, 106), bowling_performances: [bowl("Sam Field", 4)] });
  const match = makeMatch({ status: "completed", innings: [second, first] });

  it("goes in the order it was played", () => {
    expect(turnsOf(match)).toEqual([
      { id: "standinn-1", kind: "stand", weight: 72, title: "A Mehta and L Brook put on 72", note: "2nd wicket, off 48 balls, for Royal Tigers" },
      { id: "fallinn-2", kind: "collapse", weight: 100, title: "Coastal Kings lost 5 for 18", note: "From 88/1 to 106/6, overs 2.2 to 6.2" },
    ]);
  });

  it("has a fifty or a haul only of somebody who is not among the innings' best", () => {
    const others = { batting_performances: ["A", "B", "C"].map((n) => bat(n, 80)), bowling_performances: ["D", "E", "F"].map((n) => bowl(n, 5)) };
    const many = { ...first, partnerships: [], batting_performances: [bat("Lee Brook", 52, { is_out: false }), bat("Jo Hill", 49), ...others.batting_performances], bowling_performances: [bowl("Max Stone", 3), bowl("Sam Field", 2), ...others.bowling_performances] };
    expect(turnsOf(makeMatch({ status: "completed", innings: [many] }))).toEqual([
      { id: "batinn-1Lee Brook", kind: "bat", weight: 52, playerId: "Lee Brook", title: "Lee Brook 52* off 40", note: "For Royal Tigers" },
      { id: "ballinn-1Max Stone", kind: "ball", weight: 60, playerId: "Max Stone", title: "Max Stone 3/18 in 4 overs", note: "Against Royal Tigers" },
    ]);
    // Still in the middle: the live figures have them.
    const live = { ...many, is_completed: false, batting_performances: many.batting_performances.map((b) => ({ ...b, is_current_batsman: true })), bowling_performances: many.bowling_performances.map((b) => ({ ...b, is_current_bowler: true })) };
    expect(turnsOf(makeMatch({ innings: [live] }))).toEqual([]);
  });

  it("does not count a stand that still goes on", () => {
    const now = { ...first, is_completed: false, partnerships: [stand(1, 20), { ...stand(2, 72), wicket_number: null, is_current: true }] };
    expect(turnsOf(makeMatch({ innings: [now] }))).toEqual([]);
  });

  it("shows the five that decided most, in their order", () => {
    const turns = [40, 90, 30, 60, 100, 35, 80].map((weight) => ({ id: `${weight}`, kind: "stand" as const, title: "", note: "", weight }));
    expect(chiefTurns(turns).map((t) => t.weight)).toEqual([40, 90, 60, 100, 80]);
    expect(chiefTurns(turns.slice(0, 3))).toHaveLength(3);
  });

  it("leaves out a small stand, and a super over", () => {
    const small = { ...first, batting_performances: [], bowling_performances: [], partnerships: [stand(1, 29)] };
    expect(turnsOf(makeMatch({ innings: [{ ...small, total_runs: 60 }] }))).toEqual([]);
    expect(turnsOf(makeMatch({ innings: [{ ...first, innings_number: 3 }] }))).toEqual([]);
  });

  it("says which innings of a Test", () => {
    const third = { ...first, innings_number: 3, partnerships: [stand(1, 10), stand(2, 12), stand(3, 72)], fall_of_wickets: falling(10, 94, 96, 98), batting_performances: [], bowling_performances: [] };
    expect(turnsOf(makeMatch({ innings_per_side: 2, innings: [third] })).map((t) => t.note)).toEqual(["From 94/1 to 98/4, overs 2.2 to 4.2, 2nd innings", "3rd wicket, off 48 balls, for Royal Tigers, 2nd innings"]);
  });
});

describe("the details of a match", () => {
  it("says what is known, and nothing else", () => {
    const { facts, links } = detailsOf(makeMatch({
      venue: " Mill Lane ", toss_winner_team_id: "t2", toss_decision: "bowl", umpire1_name: "Jo Hill", ball_type: "tennis",
      dls_revision: { innings_number: 2, overs: 12, target_runs: 98 } as unknown as Match["dls_revision"],
      tournament: { id: "c1", name: "Harbour League" }, club: { id: "k1", name: "Harbour Club" }, club_side: "team1",
    }), { id: "u1", full_name: "Lee Brook" });
    expect(facts).toEqual([
      ["Ground", "Mill Lane"], ["Format", "T20 · 20 overs"], ["Target", "98 in 12 overs, by DLS"], ["Toss", "Coastal Kings won the toss and chose to bowl"], ["Umpires", "Jo Hill"], ["Ball", "Tennis"],
      ["Club stats", "Only Royal Tigers; Coastal Kings is from outside"],
    ]);
    expect(links).toEqual([
      { label: "Tournament", name: "Harbour League", path: "/tournaments/c1" },
      { label: "Club", name: "Harbour Club", path: "/clubs/k1" },
      { label: "Created by", name: "Lee Brook", path: "/players/u1" },
    ]);
    expect(detailsOf(makeMatch()).links).toEqual([]);
  });

  it("has the par score of a match that rain ended, not a target nobody chased", () => {
    const { facts } = detailsOf(makeMatch({
      dls_revision: { innings_number: 2, overs: 10, target_runs: 66, by_hand: false, no_more_play: true },
      innings: [makeInnings({ innings_number: 2, total_balls: 56 })],
    }));
    expect(facts).toEqual([["Format", "T20 · 20 overs"], ["Par score", "65 after 9.2 overs, by DLS"]]);
  });

  it("leads to the tournament, else to the club", () => {
    expect(competitionOf(makeMatch({ tournament_id: "c1", club_id: "k1", tournament_snapshot: { name: "Harbour League" } }))).toEqual({ name: "Harbour League", path: "/tournaments/c1" });
    expect(competitionOf(makeMatch({ club: { id: "k1", name: "Harbour Club" } }))).toEqual({ name: "Harbour Club", path: "/clubs/k1" });
    expect(competitionOf(makeMatch())).toBeNull();
  });
});

describe("two sides against each other", () => {
  const met = (id: string, winner: string | null, more: Partial<HistoricalMatchSummary> = {}): HistoricalMatchSummary => ({
    id, title: id, status: "completed", scheduled_at: `2026-0${id}-01T10:00:00.000Z`, venue: null, winning_team_id: winner, result_type: null, result_description: null, team1_id: "t2", team2_id: "t1", ...more,
  });

  it("has the balance, the latest in a row, and the matches with their sides", () => {
    const record = recordOf(makeMatch({ id: "9", status: "completed" }), [met("9", "t1"), met("8", "t1"), met("7", null), met("6", "t2"), met("5", null, { status: "scheduled" })])!;
    expect(record).toMatchObject({ wins: [2, 1], others: 1, line: "4 matches, 1 without a winner", streak: "Royal Tigers won the last 2.", spoken: "Royal Tigers 2 wins, Coastal Kings 1 win, in 4 matches, 1 without a winner" });
    expect(record.past.map((m) => m.id)).toEqual(["8", "7", "6"]);
    expect(record.next.map((m) => m.id)).toEqual(["5"]);
    expect(record.past[0]!.team1.name).toBe("Coastal Kings");
  });

  it("is nothing when they only have this match", () => {
    expect(recordOf(makeMatch({ id: "9" }), [met("9", "t1")])).toBeNull();
    expect(recordOf(makeMatch(), [])).toBeNull();
  });
});
