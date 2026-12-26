import { describe, expect, it } from "vitest";
import { claimText, colourChoices, countedFrom, formOf, inRoleOrder, mergeWords, openTab, recordsOf, squadText, squadWords, teamTabs, wonOf } from "../../../mobile/src/teams/team";
import type { Match } from "~/lib/match-types";
import { teamStatsOf } from "~/lib/team-stats";
import { makeInnings, makeMatch } from "~/test/factories";

const SITE = "https://openscorer.in";
const TEAM = { id: "t1", name: "Riverside" };
const at = (day: number) => new Date(2026, 11, day, 10).toISOString();
const match = (day: number, more: Partial<Match>) => makeMatch({ id: `m${day}`, status: "completed", scheduled_at: at(day), team1_id: "t1", team2_id: "t2", ...more });

describe("a team's tabs", () => {
  it("have figures once a match is over", () => {
    expect(teamTabs(false).map((t) => t.value)).toEqual(["matches", "squad"]);
    expect(teamTabs(true).map((t) => t.value)).toEqual(["matches", "squad", "stats"]);
  });

  it("open where the link says, and a new team with its people", () => {
    expect(openTab("stats", teamTabs(true), true)).toBe("stats");
    expect(openTab("stats", teamTabs(false), false)).toBe("matches");
    expect(openTab(undefined, teamTabs(false), true)).toBe("squad");
    expect(openTab("matches", teamTabs(false), true)).toBe("matches");
  });
});

describe("how the last five went", () => {
  it("has the latest at the end, told from this team's side", () => {
    const newest = [
      match(9, { status: "scheduled" }),
      match(8, { winning_team_id: "t1" }),
      match(7, { winning_team_id: "t2" }),
      match(6, { result_type: "tie", winning_team_id: null }),
      match(5, { status: "abandoned", result_type: "abandoned", winning_team_id: null }),
      match(4, { team1_id: "t3", team2_id: "t1", winning_team_id: "t1" }),
      match(3, { winning_team_id: "t1" }),
    ];
    const form = formOf(newest, "t1");
    expect(form.map((f) => [f.id, f.mark])).toEqual([["m4", "W"], ["m5", "NR"], ["m6", "T"], ["m7", "L"], ["m8", "W"]]);
    expect(form.at(-1)!.against).toBe(newest[1]!.team2);
    expect(form[0]!.against).toBe(newest[5]!.team1);
    expect(form.at(-1)!.said).toMatch(new RegExp(`^Won against ${newest[1]!.team2!.name}, Tue 8 Dec`));
    expect(formOf([], "t1")).toEqual([]);
    // Played before its day.
    expect(formOf([match(30, { actual_end_time: at(9) })], "t1")[0]!.said).toMatch(/Wed 9 Dec/);
  });
});

describe("a team's records", () => {
  const innings = (team_id: string, innings_number: number, total_runs: number, more = {}) => makeInnings({ id: `${team_id}${innings_number}`, team_id, innings_number, total_runs, total_wickets: 5, total_overs: 20, is_completed: true, ...more });
  const teams = { team1: { id: "t1", name: "Riverside" }, team2: { id: "t2", name: "Hilltop" } } as Partial<Match>;

  it("name the match each was in", () => {
    const stats = teamStatsOf([
      match(8, { ...teams, winning_team_id: "t1", win_margin: 24, win_margin_type: "runs", innings: [innings("t1", 1, 164), innings("t2", 2, 140)] }),
      match(7, { ...teams, winning_team_id: "t2", innings: [innings("t1", 1, 98), innings("t2", 2, 99)] }),
    ], "t1");
    expect(recordsOf(stats)).toEqual([
      { title: "Highest total", figure: "164/5", note: "v Hilltop, 20 overs", matchId: "m8" },
      { title: "Lowest total", figure: "98/5", note: "v Hilltop, 20 overs", matchId: "m7" },
      { title: "Biggest win by runs", figure: "24", note: "v Hilltop", matchId: "m8" },
    ]);
    expect([wonOf(stats.battingFirst), wonOf(stats.chasing)]).toEqual(["1 of 2", "–"]);
  });

  it("do not call the only total the lowest too", () => {
    expect(recordsOf(teamStatsOf([match(7, { ...teams, winning_team_id: "t2", innings: [innings("t1", 1, 98)] })], "t1")).map((r) => r.title)).toEqual(["Highest total"]);
    expect(recordsOf(teamStatsOf([], "t1"))).toEqual([]);
  });

  it("say how far back they go", () => {
    expect(countedFrom(1, true)).toBe("From 1 completed match.");
    expect(countedFrom(18, false)).toBe("From the last 18 completed matches.");
  });
});

describe("a squad", () => {
  const player = (user_id: string, full_name: string, role_in_team: string | null = null) => ({ user_id, role_in_team, user: { full_name } });
  const squad = [player("1", "Zoya", "player"), player("2", "Asha"), player("3", "Mira", "wicket_keeper"), player("4", "Bela", "captain"), player("5", "Chitra", "all_rounder")];

  it("has the captain and the keeper first, then goes by name", () => {
    expect(inRoleOrder(squad).map((p) => p.user.full_name)).toEqual(["Bela", "Mira", "Asha", "Chitra", "Zoya"]);
    expect(squad[0]!.user.full_name).toBe("Zoya");
  });

  it("says each role, and nothing of accounts to who does not run the team", () => {
    const { summary, noteOf } = squadWords(squad, {});
    expect(summary).toBeNull();
    expect(squad.map(noteOf)).toEqual([null, null, "Wicket-keeper", "Captain", "All-rounder"]);
  });

  it("marks the fewer: those without an account, or those with one", () => {
    const some = squadWords(squad, { 2: { state: "placeholder" }, 3: { state: "invited", maskedEmail: "m…@example.com" } });
    expect(some.summary).toBe("2 of 5 are not on OpenScorer yet");
    expect(squad.map(some.noteOf)).toEqual([null, "Not on OpenScorer", "Wicket-keeper · Invited as m…@example.com, not signed in yet", "Captain", "All-rounder"]);
    const most = squadWords(squad, { 1: { state: "placeholder" }, 2: { state: "placeholder" }, 5: { state: "placeholder" } });
    expect(most.summary).toBe("3 of 5 are not on OpenScorer yet");
    expect(squad.map(most.noteOf)).toEqual([null, null, "Wicket-keeper · On OpenScorer", "Captain · On OpenScorer", "All-rounder"]);
    expect(squadWords(squad, { 2: { state: "placeholder" } }).summary).toBe("1 of 5 is not on OpenScorer yet");
  });

  it("says of another team's player whose they are, however many have no account", () => {
    const guests = { 3: { id: "t2", name: "Sunday Eleven" } };
    const some = squadWords(squad, { 3: { state: "placeholder" } }, guests);
    expect(squad.map(some.noteOf)).toEqual([null, null, "Wicket-keeper · From Sunday Eleven", "Captain", "All-rounder"]);
    const most = squadWords(squad, { 1: { state: "placeholder" }, 2: { state: "placeholder" }, 3: { state: "placeholder" } }, guests);
    expect(most.summary).toBe("3 of 5 are not on OpenScorer yet");
    expect(squad.map(most.noteOf)).toEqual([null, null, "Wicket-keeper · From Sunday Eleven", "Captain · On OpenScorer", "All-rounder · On OpenScorer"]);
  });

  it("goes out as a message", () => {
    expect(squadText(TEAM, squad.slice(2, 4), SITE)).toBe("Riverside: squad\n1. Bela (c)\n2. Mira (wk)\nhttps://openscorer.in/teams/t1?tab=squad");
  });

  it("asks a player to take over the profile made for them", () => {
    const text = claimText("Asha Rao", TEAM, "new@example.com", SITE);
    expect(text).toMatch(/^Asha Rao added you to Riverside on OpenScorer\n/);
    expect(text).toContain("https://openscorer.in/teams/t1?tab=squad&invite=new@example.com and");
  });
});

describe("a team's colours to choose from", () => {
  it("are none and the site's twelve", () => {
    expect(colourChoices(null)).toHaveLength(13);
    expect(colourChoices("#1E3A8A").slice(0, 2)).toEqual([{ name: "None", hex: null }, { name: "Navy", hex: "#1e3a8a" }]);
  });

  it("have a place for one that was typed on the site", () => {
    expect(colourChoices("#ABC123").slice(0, 3).map((c) => c.hex)).toEqual([null, "#abc123", "#1e3a8a"]);
  });
});

describe("two profiles of one person", () => {
  it("are not put together when they met in a match", () => {
    expect(mergeWords("Amit", "Amit Rao", { matches: 4, together: 1 })).toEqual({ can: false, words: "Amit and Amit Rao played in the same match, so they are two people." });
  });

  it("are not put together when the server will not have it, and it says why", () => {
    expect(mergeWords("Amit", "Amit Rao", { refused: "Only an admin of every team this player is in can merge them" })).toEqual({ can: false, words: "Only an admin of every team this player is in can merge them" });
  });

  it("say what moves and what goes", () => {
    expect(mergeWords("Amit", "Amit Rao", { matches: 1, together: 0 })).toEqual({ can: true, words: "1 match of Amit and their places in squads go to Amit Rao, and the figures add up. The profile of Amit is removed. This cannot be undone." });
    expect(mergeWords("Amit", "Amit Rao", { matches: 0, together: 0 }).words).toMatch(/^Amit has played no matches/);
    // Who stays is another team's player, and so are the two of them then.
    expect(mergeWords("Amit", "Amit Rao", { matches: 1, together: 0, from: { id: "t9", name: "Sunday Eleven" } }).words).toMatch(/^1 match of Amit [^\n]*\n\nAmit Rao is from Sunday Eleven\. Only that team can correct the name/);
  });
});
