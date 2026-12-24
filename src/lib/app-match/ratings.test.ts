import { describe, expect, it } from "vitest";
import { HOW_RATED, ratingsOf } from "../../../mobile/src/matches/ratings";
import type { BattingPerformance, BowlingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const person = (name: string) => ({ id: name, full_name: name });
const bat = (name: string, runs: number, balls: number, more: Partial<BattingPerformance> = {}) =>
  ({ id: name, user_id: name, user: person(name), runs_scored: runs, balls_faced: balls, fours: 0, sixes: 0, is_out: true, ...more }) as BattingPerformance;
const bowl = (name: string, wickets: number, runs: number, balls = 12) =>
  ({ id: name, user_id: name, user: person(name), wickets_taken: wickets, runs_conceded: runs, balls_bowled: balls, overs_bowled: Math.floor(balls / 6) + (balls % 6) / 10, maidens: 0 }) as BowlingPerformance;
const fell = (how: string, fielder: string) =>
  ({ id: fielder, wicket_number: 1, runs_at_fall: 0, overs_at_fall: 1, dismissal_type: how, fielder_id: fielder, fielder: person(fielder) }) as unknown as NonNullable<Innings["fall_of_wickets"]>[number];
const crest = "https://site.test/tigers.png";
const team1 = { id: "t1", name: "Royal Tigers", short_name: "RTG", logo_url: crest };

describe("player ratings", () => {
  const match = makeMatch({
    status: "completed",
    team1,
    innings: [
      makeInnings({ batting_performances: [bat("Arjun Mehta", 64, 38, { is_out: false }), bat("Lee Brook", 0, 3)], bowling_performances: [bowl("Max Stone", 1, 30, 24)] }),
      makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", batting_performances: [bat("Max Stone", 12, 9)], bowling_performances: [bowl("Arjun Mehta", 2, 18, 24)], fall_of_wickets: [fell("caught", "Sam Field"), fell("caught", "Sam Field")] }),
    ],
  });

  it("puts who did most first, and says what they did", () => {
    expect(ratingsOf(match).map((r) => [r.name, r.note, r.figure])).toEqual([
      ["Arjun Mehta", "64* off 38, 2/18", "15.5"],
      ["Max Stone", "12 off 9, 1/30 · CKS", "3.7"],
      ["Sam Field", "2 catches", "2.0"],
    ]);
  });

  it("leaves out who did less than nothing", () => {
    expect(ratingsOf(match).map((r) => r.name)).not.toContain("Lee Brook");
  });

  it("reads a row in one sentence", () => {
    expect(ratingsOf(match)[0]!.spoken).toBe("Arjun Mehta, Royal Tigers, rating 15.5: 64 not out off 38, 2 for 18");
  });

  it("tells the side by its crest, else by its name", () => {
    const [arjun, max] = ratingsOf(match);
    expect(arjun!.team).toEqual({ name: "Royal Tigers", logo_url: crest });
    expect(max!.team).toEqual({ name: "Coastal Kings", logo_url: null });
  });

  it("finds a photo in the squads: a live scorecard has none", () => {
    const squad = { team_players: [{ id: "p", team_id: "t1", user_id: "Arjun Mehta", user: { ...person("Arjun Mehta"), avatar_url: "arjun.jpg" } }] } as unknown as Partial<Match["team1"]>;
    expect(ratingsOf({ ...match, team1: { ...team1, ...squad } })[0]!.url).toBe("arjun.jpg");
  });

  it("does not call a sum of two innings not out", () => {
    const test = makeMatch({ innings_per_side: 2, team1, innings: [
      makeInnings({ batting_performances: [bat("Arjun Mehta", 40, 60)] }),
      makeInnings({ id: "inn-3", innings_number: 3, batting_performances: [bat("Arjun Mehta", 25, 30, { is_out: false })] }),
    ] });
    expect(ratingsOf(test)[0]!.note).toBe("65 off 90");
  });

  it("is empty until somebody has done something", () => {
    expect(ratingsOf(makeMatch())).toEqual([]);
    expect(ratingsOf(makeMatch({ innings: [makeInnings({ batting_performances: [bat("Lee Brook", 0, 0, { is_out: false })] })] }))).toEqual([]);
  });

  it("says itself how it is worked out", () => {
    const only = (inn: Partial<Innings>) => Number(ratingsOf(makeMatch({ innings: [makeInnings(inn)] }))[0]!.figure);
    const run = only({ batting_performances: [bat("Lee Brook", 1, 1)] });
    const wicket = only({ bowling_performances: [bowl("Max Stone", 1, 6, 6)] });
    const caught = only({ fall_of_wickets: [fell("caught", "Sam Field")] });
    expect(HOW_RATED).toContain(`A run counts ${run}, a wicket ${wicket}, a catch ${caught}.`);
  });
});
