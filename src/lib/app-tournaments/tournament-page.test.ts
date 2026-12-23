import { describe, expect, it } from "vitest";
import type { CupMatch, Entry, Standing, TournamentPage } from "../../../mobile/src/data/tournament";
import { inParts } from "../../../mobile/src/tournaments/list";
import { factsOf, siteTab, statusOf, tabFrom, tabsOf, todosOf, winnerOf } from "../../../mobile/src/tournaments/page";
import { firstDay, fixturesToMake, lastDay } from "../../../mobile/src/tournaments/rounds";
import { makeMatch } from "~/test/factories";

const NOW = new Date(2026, 6, 20, 12, 0);

const entry = (team: string, status = "confirmed"): Entry => ({ id: `e-${team}`, team_id: team, status, registered_at: `2026-06-01T00:00:0${team.length}.000Z`, team: { id: team, name: `Team ${team}`, short_name: team, logo_url: null } });
const row = (team: string, points = 0, played = 0): Standing => ({ id: team, team_id: team, matches_played: played, wins: points / 2, losses: 0, ties: 0, no_results: 0, points, net_run_rate: 0, team: { id: team, name: `Team ${team}`, short_name: team, logo_url: null } });
const match = (home: string, away: string, more: Partial<CupMatch> = {}): CupMatch =>
  ({ ...makeMatch({ id: `${home}${away}`, team1_id: home, team2_id: away, status: "scheduled", scheduled_at: "2026-07-25T04:30:00.000Z" }), ...more });
const won = (home: string, away: string, more: Partial<CupMatch> = {}) => match(home, away, { status: "completed", result_type: "win", winning_team_id: home, ...more });

const cup = (more: Partial<Omit<TournamentPage, "tournament">> & { tournament?: Partial<TournamentPage["tournament"]> } = {}): TournamentPage => ({
  table: [], entries: [], matches: [],
  ...more,
  tournament: {
    id: "cup", name: "Valley Cup", status: "upcoming", start_date: "2026-07-15", end_date: "2026-08-30", venue: "Mill Lane", match_format: "Custom",
    tournament_format: "league", overs_per_innings: 8, description: null, club_id: null, club: null, ...more.tournament,
  },
});
const tabs = (d: TournamentPage, organiser = false) => tabsOf(d, organiser).map((t) => t.value);
const todos = (d: TournamentPage) => todosOf(d, NOW).map((t) => t.key);

describe("the tabs of a tournament", () => {
  it("shows a visitor only those with something in them, an organiser those they can fill", () => {
    expect(tabs(cup())).toEqual(["overview", "teams"]);
    expect(tabs(cup(), true)).toEqual(["overview", "matches", "teams", "auction"]);
    const played = cup({ table: [row("a", 2, 1), row("b", 0, 1)], entries: [entry("a"), entry("b")], matches: [won("a", "b")], tournament: { status: "completed", auction_status: "finished" } });
    expect(tabs(played)).toEqual(["overview", "matches", "table", "stats", "teams", "auction"]);
    expect(tabs(cup({ tournament: { status: "completed" } }), true)).toEqual(["overview"]);
    expect(tabs(cup({ tournament: { auction_status: "setup" } }))).not.toContain("auction");
  });

  it("keeps the points table of a knockout back until somebody has played", () => {
    const knockout = { tournament_format: "knockout" };
    expect(tabs(cup({ table: [row("a"), row("b")], tournament: knockout }))).not.toContain("table");
    expect(tabs(cup({ table: [row("a", 2, 1), row("b", 0, 1)], tournament: knockout }))).toContain("table");
  });

  it("opens the tab a link from the site asks for", () => {
    expect(["standings", "fixtures", "teams", "analysis", "auction"].map((t) => tabFrom(t))).toEqual(["table", "matches", "teams", "stats", "auction"]);
    expect([tabFrom(), tabFrom("toString"), tabFrom("nothing"), tabFrom(["teams"])]).toEqual(["overview", "overview", "overview", "overview"]);
    expect([siteTab("stats"), siteTab("overview")]).toEqual(["analysis", ""]);
  });
});

describe("the top of a tournament's page", () => {
  it("says when, where and how in one line", () => {
    expect(factsOf(cup().tournament)).toBe("15 Jul to 30 Aug 2026 · Mill Lane · League · 8 overs");
    expect(factsOf(cup({ tournament: { end_date: "2026-07-15", venue: null, tournament_format: "mixed" } }).tournament)).toBe("15 Jul 2026 · Groups · 8 overs");
    expect(factsOf(cup({ tournament: { start_date: null, end_date: null, venue: null, tournament_format: null } }).tournament)).toBe("League · 8 overs");
  });

  it("has a status only when it says more than the dates", () => {
    expect(statusOf(cup(), NOW)).toBeNull();
    expect(statusOf(cup({ tournament: { status: "ongoing" } }), NOW)).toBeNull();
    expect(statusOf(cup({ matches: [match("a", "b", { status: "live" })] }), NOW)?.label).toBe("Live");
    expect(statusOf(cup({ tournament: { end_date: "2026-07-19" } }), NOW)?.label).toBe("Ended 19 Jul 2026");
    expect(statusOf(cup({ tournament: { status: "completed", end_date: "2026-07-19" } }), NOW)?.label).toBe("Ended 19 Jul 2026");
    // Closed before its last day.
    expect(statusOf(cup({ tournament: { status: "completed" } }), NOW)?.label).toBe("Finished");
  });
});

describe("what waits for the organiser", () => {
  const four = ["a", "b", "c", "d"].map((t) => entry(t));

  it("leads from an empty league to its matches", () => {
    expect(todos(cup())).toEqual(["teams"]);
    expect(todosOf(cup({ entries: [entry("a"), entry("b", "pending")] }), NOW)).toEqual([
      { key: "requests", title: "A team wants to play", note: "Team b" },
      { key: "teams", title: "Add more teams", note: "Two are needed for a match" },
    ]);
    expect(todosOf(cup({ entries: four }), NOW)).toEqual([{ key: "fixtures", title: "Make the matches", note: "6 matches: everyone against everyone" }]);
    expect(todos(cup({ entries: four, matches: [match("a", "b")] }))).toEqual([]);
  });

  it("asks for a round of a knockout when the one before is played", () => {
    const knockout = (matches: CupMatch[]) => cup({ entries: four, matches, tournament: { tournament_format: "knockout" } });
    const semi = { stage: "knockout", round: 1 };
    expect(todosOf(knockout([]), NOW)[0]?.title).toBe("Make the first round");
    expect(todos(knockout([won("a", "d", semi), match("b", "c", semi)]))).toEqual([]);
    expect(todosOf(knockout([won("a", "d", semi), won("b", "c", semi)]), NOW)[0]).toMatchObject({ key: "round", title: "Make the next round", note: "Final: everything before it is played" });
    expect(todosOf(knockout([won("a", "d", semi), won("b", "c", { ...semi, winning_team_id: null, result_type: "tie" })]), NOW)[0]?.title).toBe("A match has no winner");
    const over = knockout([won("a", "d", semi), won("b", "c", semi), won("a", "b", { stage: "knockout", round: 2 })]);
    expect(todosOf(over, NOW)).toEqual([{ key: "close", title: "Close the tournament", note: "The final is played" }]);
    expect(winnerOf(over)).toEqual({ teamId: "a", words: "Winners" });
  });

  it("wants enough teams for two groups first", () => {
    const groups = (entries: Entry[]) => cup({ entries, tournament: { tournament_format: "mixed" } });
    expect(todosOf(groups(four.slice(0, 3)), NOW)[0]).toMatchObject({ key: "teams", title: "Add more teams", note: "2 groups need at least 4 confirmed teams" });
    expect(todosOf(groups(four), NOW)[0]).toMatchObject({ key: "round", title: "Make the groups" });
  });

  it("asks to close what is past its last day, and nothing of what is closed", () => {
    expect(todos(cup({ tournament: { end_date: "2026-07-19" } }))).toEqual(["close"]);
    expect(todos(cup({ entries: [entry("a", "pending")], tournament: { status: "completed" } }))).toEqual([]);
  });

  it("names the winner only when it is certain", () => {
    const played = { table: [row("a", 2, 1), row("b", 0, 1)], entries: [entry("a"), entry("b")], matches: [won("a", "b")] };
    expect(winnerOf(cup(played))).toBeNull();
    expect(winnerOf(cup({ ...played, tournament: { status: "completed" } }))).toEqual({ teamId: "a", words: "Finished first" });
    expect(winnerOf(cup({ ...played, tournament: { status: "completed", tournament_format: "knockout" } }))).toBeNull();
  });
});

describe("matches to be made", () => {
  it("counts the pairs without one, as the server makes them", () => {
    expect(fixturesToMake(["a", "b", "c", "d"], [])).toEqual({ matches: 6, rounds: 3 });
    expect(fixturesToMake(["a", "b", "c"], [match("b", "a")]).matches).toBe(2);
    expect(fixturesToMake(["a", "b"], [match("b", "a")])).toEqual({ matches: 0, rounds: 0 });
    expect([lastDay("2026-07-30", 3, "day"), lastDay("2026-12-27", 3, "week"), lastDay("2026-07-30", 0, "day")]).toEqual(["2026-08-01", "2027-01-10", "2026-07-30"]);
  });

  it("begins on the first day, or the day after the last match, never in the past", () => {
    expect(firstDay(cup({ tournament: { start_date: "2026-08-02" } }), NOW)).toEqual({ day: "2026-08-02", time: "10:00" });
    expect(firstDay(cup(), NOW)).toEqual({ day: "2026-07-21", time: "10:00" });
    const at = (day: number) => cup({ matches: [match("a", "b", { scheduled_at: new Date(2026, 6, day, 15, 30).toISOString() })] });
    expect(firstDay(at(25), NOW)).toEqual({ day: "2026-07-26", time: "15:30" });
    expect(firstDay(at(2), NOW)).toEqual({ day: "2026-07-20", time: "15:30" });
  });
});

describe("the list of tournaments", () => {
  const t = (id: string, start_date: string | null, end_date: string | null, status = "upcoming") => ({ ...cup().tournament, id, start_date, end_date, status });
  it("is in three parts, each with the nearest first", () => {
    const parts = inParts([
      t("far", "2026-09-01", null), t("near", "2026-07-21", null), t("someday", null, null), t("on", "2026-07-20", "2026-07-20"),
      t("early", "2026-07-25", null, "ongoing"), t("closed", "2026-07-01", "2026-08-01", "completed"), t("old", "2025-07-01", "2025-08-01", "ongoing"),
    ], NOW);
    expect(parts.map((p) => [p.title, p.data.map((x) => x.id)])).toEqual([
      ["Now", ["early", "on"]], ["Coming", ["near", "far", "someday"]], ["Past", ["closed", "old"]],
    ]);
    expect(inParts([], NOW)).toEqual([]);
  });
});

