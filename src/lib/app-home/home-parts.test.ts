import { describe, expect, it } from "vitest";
import { actOf, actWords, homeParts, stepsOver } from "../../../mobile/src/home/home-parts";
import type { FollowingFeed } from "~/lib/follows/following-feed";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";

const NOW = new Date(2026, 11, 23, 14, 0);
const at = (days: number, hour = 10) => new Date(2026, 11, 23 + days, hour).toISOString();
const team = (id: string) => ({ id, name: `Team ${id}`, short_name: id.toUpperCase() });
/** A match of teams `a` and `b`. */
const match = (id: string, status: string, scheduled_at: string, [a, b] = ["x", "y"], more: Partial<Match> = {}) =>
  makeMatch({ id, status, scheduled_at, team1_id: a, team2_id: b, team1: team(a!), team2: team(b!), ...more });
const mineOf = (id: string, status: string, scheduled_at: string, more: Partial<Match> = {}) => match(id, status, scheduled_at, ["me", "x"], more);

const feed = (targets: string[], teamIds: string[], upcoming: Match[] = []): FollowingFeed => ({ targets, teamIds, matchIds: [], tournamentIds: [], upcoming: upcoming as never });
const who = { id: "u", teamIds: ["me"] };
const NONE = { live: [], mine: [], soon: [], latest: [], ofTeams: [], who: null, feed: null };
const ids = (matches: readonly Match[]) => matches.map((m) => m.id);
const told = (lists: Partial<Parameters<typeof homeParts>[0]>) => {
  const p = homeParts({ ...NONE, ...lists }, NOW);
  return { ...p, live: ids(p.live), today: p.today?.id ?? null, next: ids(p.next), late: ids(p.late), following: ids(p.following), others: ids(p.others), results: ids(p.results) };
};

describe("what stands where on Home", () => {
  it("puts my live match first, then those I follow", () => {
    const live = [match("other", "live", at(0)), match("followed", "live", at(0), ["f", "x"]), mineOf("mine", "live", at(0))];
    expect(told({ live, who, feed: feed(["team:f"], ["f"]) }).live).toEqual(["mine", "followed", "other"]);
    expect(told({ live }).live).toEqual(["other", "followed", "mine"]);
  });

  it("sets my match of today apart, the one nearest to now, and what never started", () => {
    const mine = [
      ...[-9, -5, -3, -1].map((d) => mineOf(`late${-d}`, "scheduled", at(d))),
      mineOf("morning", "scheduled", at(0, 8)), mineOf("soon", "scheduled", at(0, 15)), mineOf("evening", "scheduled", at(0, 20)),
      mineOf("sat", "scheduled", at(3)), mineOf("sun", "scheduled", at(4)),
    ];
    expect(told({ mine, who })).toMatchObject({ today: "soon", next: ["morning", "evening", "sat"], late: ["late1", "late3", "late5"], moreLate: true });
    expect(told({ mine: mine.slice(3), who })).toMatchObject({ late: ["late1"], moreLate: false });
  });

  it("has no match of today when mine is tomorrow", () => {
    expect(told({ mine: [mineOf("a", "scheduled", at(1))], who })).toMatchObject({ today: null, next: ["a"] });
  });

  it("tells each match once, where it says most", () => {
    const begun = mineOf("begun", "live", at(0, 13));
    const mine = [mineOf("begun", "scheduled", at(0, 13)), mineOf("a", "scheduled", at(1))];
    const followed = match("f", "scheduled", at(2), ["f", "x"]);
    const parts = told({ live: [begun], mine, who, feed: feed(["team:f"], ["f"], [mine[1]!, followed]), soon: [...mine, followed, match("o", "scheduled", at(5))] });
    expect(parts).toMatchObject({ live: ["begun"], today: null, next: ["a"], following: ["f"], others: ["o"] });
  });

  it("leaves out everybody's fixtures that never started", () => {
    expect(told({ soon: [match("old", "scheduled", at(-1)), match("late", "scheduled", at(0, 9)), match("next", "scheduled", at(1))] }).others).toEqual(["late", "next"]);
  });

  it("says that nothing is planned only when no part shows what I follow", () => {
    expect(told({ feed: feed(["team:f"], ["f"]) }).quiet).toBe(true);
    expect(told({ feed: feed(["team:f"], ["f"]), live: [match("l", "live", at(0), ["f", "x"])] }).quiet).toBe(false);
    // It stands under my matches already.
    const both = mineOf("a", "scheduled", at(1));
    expect(told({ who, mine: [both], feed: feed(["team:me"], ["me"], [both]) })).toMatchObject({ quiet: false, following: [] });
    expect(told({}).quiet).toBe(false);
  });

  it("keeps room among the results for my teams, if they played in the last week", () => {
    const latest = Array.from({ length: 8 }, (_, i) => match(`r${i}`, "completed", at(-1, 20 - i)));
    const ofTeams = [mineOf("m1", "completed", at(-3)), mineOf("m2", "completed", at(-4)), mineOf("m3", "completed", at(-5))];
    expect(told({ latest, ofTeams }).results).toEqual(["r0", "r1", "r2", "r3", "m1", "m2"]);
    expect(told({ latest, ofTeams: [mineOf("old", "completed", at(-9))] }).results).toEqual(["r0", "r1", "r2", "r3", "r4", "r5"]);
    // Read twice, told once, in its place.
    expect(told({ latest: latest.slice(0, 3), ofTeams: [latest[1]!] }).results).toEqual(["r0", "r1", "r2"]);
  });

  it("goes by the day a result was given, when that was before the match's own", () => {
    const awarded = (id: string, given: number, more: Partial<Match> = {}) => match(id, "abandoned", at(5), ["x", "y"], { winning_team_id: "x", actual_end_time: at(given), ...more });
    const latest = [awarded("old", -9), awarded("new", -2), match("r1", "completed", at(-1)), match("r3", "completed", at(-3))];
    expect(told({ latest }).results).toEqual(["r1", "new", "r3", "old"]);
    // Older than a week, it takes no place kept for my teams.
    const many = Array.from({ length: 6 }, (_, i) => match(`m${i}`, "completed", at(-1, 20 - i)));
    expect(told({ latest: [latest[0]!, ...many], ofTeams: [latest[0]!] }).results).toEqual(["m0", "m1", "m2", "m3", "m4", "m5"]);
  });
});

describe("the first steps", () => {
  it("are over once they are done or put away", () => {
    expect(stepsOver(null, "")).toBe(false);
    expect(stepsOver("done", "t1")).toBe(true);
    expect(stepsOver("dismissed", "")).toBe(true);
  });

  it("are asked about again when who plays for others is in one more team", () => {
    expect(stepsOver("t1 t2", "t1 t2")).toBe(true);
    expect(stepsOver("t1 t2", "own t1 t2")).toBe(false);
  });
});

describe("the main button on Home", () => {
  const mine = { match_admins: ["u"] };
  const act = (live: Match[], fixtures: Match[], scoring: Parameters<typeof actOf>[1] = null, userId: string | undefined = "u") => actOf(userId, scoring, live, fixtures, NOW);

  it("goes on with what is scored on this phone, before anything is read", () => {
    const scoring = { matchId: "m9", userId: "u", name: "RIV v HIL" };
    expect(act([], [], scoring)).toEqual({ label: "Score RIV v HIL", path: "/matches/m9/score" });
    // Somebody else's, from before they signed out.
    expect(act([], [], { ...scoring, userId: "v" })).toBeNull();
  });

  it("offers the live match I score, or mine that is due", () => {
    expect(act([match("l", "live", at(0), ["a", "b"], mine), match("not mine", "live", at(0))], [])).toEqual({ label: "Score A v B", path: "/matches/l/score" });
    expect(act([], [match("d", "scheduled", at(0, 16), ["a", "b"], mine)])).toEqual({ label: "Start A v B", path: "/matches/d/score" });
    expect(act([], [match("d", "scheduled", at(0, 9), ["a", "b"], mine)])?.label).toBe("Start A v B");
  });

  it("offers none long before the match, for one that is over with, or that I only play in", () => {
    expect(act([], [match("d", "scheduled", at(0, 20), ["a", "b"], mine)])).toBeNull();
    expect(act([], [match("d", "scheduled", at(-1), ["a", "b"], mine)])).toBeNull();
    expect(act([], [mineOf("d", "scheduled", at(0, 15))])).toBeNull();
  });

  it("does not guess between two", () => {
    expect(act([match("l", "live", at(0), ["a", "b"], mine), match("k", "live", at(0), ["c", "d"], mine)], [])).toBeNull();
    // Begun a moment ago, and still among the fixtures: one match.
    expect(act([match("l", "live", at(0, 13), ["a", "b"], mine)], [match("l", "scheduled", at(0, 13), ["a", "b"], mine)])?.label).toBe("Score A v B");
  });

  it("names the two only where they are whole on its two lines", () => {
    const long = "Score Riverside Titans v Hilltop Wanderers";
    expect(actWords(long, 250)).toBe(long);
    // 320 wide: as it is, and in the largest text.
    expect(actWords(long, 162)).toBe("Score the match");
    expect(actWords("Score RIV v HIL", 116)).toBe("Score RIV v HIL");
    expect(actWords("Start Riverside v Hilltop", 116)).toBe("Start the match");
  });

  it("offers nothing to who is signed out", () => {
    expect(actOf(undefined, null, [match("l", "live", at(0), ["a", "b"], mine)], [], NOW)).toBeNull();
  });
});
