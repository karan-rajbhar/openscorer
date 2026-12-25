import { describe, expect, it } from "vitest";
import type { CupMatch, Entry, Standing, TournamentPage } from "../../../mobile/src/data/tournament";
import { inParts, listOf } from "../../../mobile/src/tournaments/list";
import { inTurn } from "../../../mobile/src/tournaments/in-turn";
import { askedBy, factsOf, FORMATS, roundTitle, siteTab, squadOf, statusOf, tabFrom, tabsOf, teamsIn, todosOf, winnerOf, withEntry } from "../../../mobile/src/tournaments/page";
import { byStage, fixturesToMake, stageOf, stillToMeet } from "../../../mobile/src/tournaments/rounds";
import { generateRoundRobinFixtures } from "~/lib/tournament-scheduler";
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
    expect(tabs(cup(), true)).toEqual(["overview", "matches", "teams"]);
    const played = cup({ table: [row("a", 2, 1), row("b", 0, 1)], entries: [entry("a"), entry("b")], matches: [won("a", "b")], tournament: { status: "completed", auction_status: "finished" } });
    expect(tabs(played)).toEqual(["overview", "matches", "table", "stats", "teams"]);
    expect(tabs(cup({ tournament: { status: "completed" } }), true)).toEqual(["overview"]);
  });

  it("keeps the points table of a knockout back until somebody has played", () => {
    const knockout = { tournament_format: "knockout" };
    expect(tabs(cup({ table: [row("a"), row("b")], tournament: knockout }))).not.toContain("table");
    expect(tabs(cup({ table: [row("a", 2, 1), row("b", 0, 1)], tournament: knockout }))).toContain("table");
  });

  it("opens the tab a link from the site asks for", () => {
    expect(["standings", "fixtures", "teams", "analysis"].map((t) => tabFrom(t))).toEqual(["table", "matches", "teams", "stats"]);
    expect([tabFrom(), tabFrom("toString"), tabFrom("nothing"), tabFrom(["teams"])]).toEqual(["overview", "overview", "overview", "overview"]);
    expect([siteTab("stats"), siteTab("overview")]).toEqual(["analysis", ""]);
  });
});

describe("the top of a tournament's page", () => {
  it("says when, where and how in one line", () => {
    expect(factsOf(cup().tournament)).toBe("15 Jul to 30 Aug 2026 · Mill Lane · League · 8\u00a0overs");
    expect(factsOf(cup({ tournament: { end_date: "2026-07-15", venue: null, tournament_format: "mixed" } }).tournament)).toBe("15 Jul 2026 · Groups · 8\u00a0overs");
    expect(factsOf(cup({ tournament: { start_date: null, end_date: null, venue: null, tournament_format: null } }).tournament)).toBe("League · 8\u00a0overs");
  });

  it("has a status only when it says more than the dates", () => {
    expect(statusOf(cup(), NOW)).toBeNull();
    expect(statusOf(cup({ tournament: { status: "ongoing" } }), NOW)).toBeNull();
    expect(statusOf(cup({ matches: [match("a", "b", { status: "live" })] }), NOW)?.label).toBe("Live");
    expect(statusOf(cup({ tournament: { end_date: "2026-07-19" } }), NOW)?.label).toBe("Ended 19 Jul 2026");
    // As the list has it, and the site.
    expect(statusOf(cup({ tournament: { status: "ongoing", start_date: "2025-12-01", end_date: null } }), NOW)?.label).toBe("Ended");
    expect(statusOf(cup({ tournament: { status: "completed", end_date: "2026-07-19" } }), NOW)?.label).toBe("Ended 19 Jul 2026");
    // Closed before its last day.
    expect(statusOf(cup({ tournament: { status: "completed" } }), NOW)?.label).toBe("Finished");
  });
});

describe("the teams of a tournament", () => {
  it("have their players and captain beside the name", () => {
    const team = (count: number, captain?: string) => squadOf({ ...entry("a"), team: { ...entry("a").team!, team_players: [{ count }], captain: captain ? { full_name: captain } : null } });
    expect([team(11, "Asha Rao"), team(1), team(0), squadOf({ ...entry("a"), team: null })]).toEqual(["11 players · Asha Rao (c)", "1 player", "No players yet", "No players yet"]);
  });

  it("tell a captain what became of a place asked for, and nobody else", () => {
    const entries = [entry("a", "pending"), entry("b", "rejected"), entry("c"), entry("d", "pending")];
    const teams = ["a", "b", "c"].map((id) => ({ id, name: id, short_name: null, players: 0 }));
    expect(askedBy({ organiser: false, teams }, entries).map((e) => e.team_id)).toEqual(["a", "b"]);
    expect(askedBy({ organiser: false, teams: [] }, entries)).toEqual([]);
    expect(askedBy({ organiser: true, teams }, entries)).toEqual([]);
  });
});

describe("teams put in one after the other", () => {
  it("are shown at once, taken out again too, before the page is read again", () => {
    const team = { id: "b", name: "Team b", short_name: "b", players: 9 };
    const put = withEntry(cup({ entries: [entry("a")] }), team, { id: "new", status: "confirmed" });
    expect(teamsIn(put.entries).map((e) => [e.id, e.team_id, e.team?.name, squadOf(e)])).toEqual([["e-a", "a", "Team a", "No players yet"], ["new", "b", "Team b", "9 players"]]);
    const out = withEntry(put, team, { id: "new", status: "rejected" });
    expect(out.entries.map((e) => [e.id, e.status])).toEqual([["e-a", "confirmed"], ["new", "rejected"]]);
    // One that asked before keeps its captain and its crest.
    const asked = { ...entry("b", "pending"), team: { ...entry("b").team!, logo_url: "crest.png" } };
    expect(withEntry(cup({ entries: [asked] }), team, { id: asked.id, status: "confirmed" }).entries).toEqual([{ ...asked, status: "confirmed" }]);
  });

  it("are sent in turn, however fast they are tapped", async () => {
    const sent: string[] = [];
    const answers: (() => void)[] = [];
    const send = (team: string) => inTurn(() => new Promise<string>((done) => { sent.push(team); answers.push(() => done(team)); }));
    const all = ["a", "b"].map(send);
    await Promise.resolve();
    expect(sent).toEqual(["a"]);
    answers[0]!();
    expect(await all[0]).toBe("a");
    expect(sent).toEqual(["a", "b"]);
    answers[1]!();
    expect(await all[1]).toBe("b");
  });

  it("are not sent behind one that got no answer; the next tap is", async () => {
    const sent: string[] = [];
    const [lost, behind] = [inTurn(() => Promise.reject(new Error("no signal"))), inTurn(async () => sent.push("b"))];
    await expect(lost).rejects.toThrow("no signal");
    await expect(behind).rejects.toThrow("no signal");
    expect(sent).toEqual([]);
    expect(await inTurn(async () => "c")).toBe("c");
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
    expect(todosOf(cup({ entries: four, tournament: { tournament_format: "round_robin" } }), NOW)).toEqual([{ key: "fixtures", title: "Make the matches", note: "12 matches: everyone against everyone, twice" }]);
    expect(todos(cup({ entries: four, matches: [match("a", "b")] }))).toEqual([]);
  });

  it("asks what comes once the last match of a league is played", () => {
    const league = (matches: CupMatch[], tournament: Partial<TournamentPage["tournament"]> = {}, entries = four.slice(0, 3)) => cup({ entries, table: [row("a", 4, 2), row("b", 2, 2), row("c", 0, 2)], matches, tournament });
    const played = [won("a", "b"), won("a", "c"), won("b", "c")];
    expect(todosOf(league(played), NOW)).toEqual([{ key: "round", title: "The league is over", note: "Make a final, or let the table decide" }]);
    expect(roundTitle(league(played))).toBe("The league is over");
    // Two of them have met once more since: that may have been it.
    const since = { ...won("b", "a"), scheduled_at: "2026-07-20T10:00:00.000Z" };
    expect(todosOf(league([...played, since]), NOW)).toEqual([{ key: "round", title: "The league is over", note: `Was ${since.team1.name} v ${since.team2.name} the final?` }]);
    // One is still to be played, or nobody has made it yet: only who asks for it.
    for (const some of [[match("a", "b"), ...played.slice(1)], played.slice(1)]) {
      expect([todos(league(some)), roundTitle(league(some))]).toEqual([[], "Final or semi-finals"]);
    }
    expect(todos(league(played, { end_date: "2026-07-19" }))).toEqual(["round", "close"]);
    expect(todos(league(played, { status: "completed" }))).toEqual([]);
    // Two teams play as often as they like: nobody can tell which was the last.
    expect(todos(league([won("a", "b")], {}, four.slice(0, 2)))).toEqual([]);

    const begun = { knockout_seeds: ["a", "b"], knockout_made_at: "2026-07-18T10:00:00.000Z" };
    const final = (more: Partial<CupMatch> = {}) => league([...played, match("a", "b", { id: "final", stage: "knockout", round: 1, title: "Final: a vs b", ...more })], begun);
    expect([todos(final()), roundTitle(final())]).toEqual([[], "Next round"]);
    const wet = final({ status: "abandoned", result_type: "abandoned", winning_team_id: null });
    expect([todosOf(wet, NOW)[0]?.title, roundTitle(wet)]).toEqual(["Who gets the cup?", "The final"]);
    const over = final({ status: "completed", result_type: "win", winning_team_id: "b" });
    expect([todosOf(over, NOW), winnerOf(over)]).toEqual([[{ key: "close", title: "Close the tournament", note: "The final is over" }], { teamIds: ["b"], words: "Winners" }]);
    // Closed without anybody saying who has it: it is not whoever led the league.
    expect(winnerOf({ ...wet, tournament: { ...wet.tournament, status: "completed" } })).toBeNull();
  });

  it("asks for a round of a knockout when the one before is played", () => {
    const knockout = (matches: CupMatch[]) => cup({ entries: four, matches, tournament: { tournament_format: "knockout" } });
    const semi = { stage: "knockout", round: 1 };
    expect(todosOf(knockout([]), NOW)[0]?.title).toBe("Make the first round");
    expect(todos(knockout([won("a", "d", semi), match("b", "c", semi)]))).toEqual([]);
    expect(todosOf(knockout([won("a", "d", semi), won("b", "c", semi)]), NOW)[0]).toMatchObject({ key: "round", title: "Make the next round", note: "Final: everything before it is played" });
    expect(todosOf(knockout([won("a", "d", semi), won("b", "c", { ...semi, winning_team_id: null, result_type: "tie" })]), NOW)[0]).toEqual({ key: "round", title: "Who goes through?", note: "Royal Tigers or Coastal Kings" });
    const over = knockout([won("a", "d", semi), won("b", "c", semi), won("a", "b", { stage: "knockout", round: 2 })]);
    expect(todosOf(over, NOW)).toEqual([{ key: "close", title: "Close the tournament", note: "The final is over" }]);
    expect(winnerOf(over)).toEqual({ teamIds: ["a"], words: "Winners" });
    // One of the quarter-finals is there, the others were deleted.
    const eight = [..."abcdefgh"];
    const wet = cup({ entries: eight.map((t) => entry(t)), matches: [won("c", "f", semi)], tournament: { tournament_format: "knockout", knockout_seeds: eight } });
    expect(todosOf(wet, NOW)[0]).toEqual({ key: "round", title: "Make 3 matches again", note: "Quarter-final 1, 2 and 4 were deleted" });
    // The one match before the final was deleted, and played as one made by hand.
    const three = cup({ entries: four.slice(0, 3), matches: [won("b", "c", { created_at: "2026-07-18T10:00:00.000Z" })], tournament: { tournament_format: "knockout", knockout_seeds: ["a", "b", "c"], knockout_made_at: "2026-07-17T10:00:00.000Z" } });
    expect([todosOf(three, NOW)[0]?.title, roundTitle(three)]).toEqual(["Make the next round", "Next round"]);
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
    expect(winnerOf(cup({ ...played, tournament: { status: "completed" } }))).toEqual({ teamIds: ["a"], words: "Finished first" });
    expect(winnerOf(cup({ ...played, tournament: { status: "completed", tournament_format: "knockout" } }))).toBeNull();
  });

  it("knows the winner of a final whose first round was drawn by hand", () => {
    const round = (n: number, title: string) => ({ stage: "knockout", round: n, title });
    const drawn = [won("a", "b", round(1, "Semi-final 1: a vs b")), won("c", "d", round(1, "Semi-final 2: c vs d"))];
    const final = (more: Partial<CupMatch>) => cup({ entries: four, tournament: { tournament_format: "knockout" }, matches: [...drawn, match("c", "a", { ...round(2, "Final: c vs a"), ...more })] });
    expect(winnerOf(final({}))).toBeNull();
    const over = final({ status: "completed", result_type: "win", winning_team_id: "a" });
    expect([winnerOf(over)?.teamIds, todos(over)]).toEqual([["a"], ["close"]]);
    // Nobody won it, and the cup was given: that stands, whoever is taken out of the tournament since.
    const given = final({ status: "abandoned", result_type: "abandoned", through: { team_ids: ["a", "c"], cup: true } });
    expect([winnerOf(given), todos(given)]).toEqual([{ teamIds: ["a", "c"], words: "Joint winners" }, ["close"]]);
  });

  it("goes on in a cup with those who had a bye, and names no winner while a semi-final is gone", () => {
    // Group A: a1, a2, a3 in this order; group B the same.
    const groups = ["a", "b"].flatMap((g) => [[1, 2], [1, 3], [2, 3]].map(([x, y]) => won(`${g}${x}`, `${g}${y}`, { stage: "group", round: 1, group_name: g.toUpperCase() })));
    const teams = ["a1", "b1", "a2", "b2", "a3", "b3"];
    const knockout = (matches: CupMatch[], knockout_seeds?: string[]) => cup({ entries: teams.map((t) => entry(t)), table: teams.map((t) => row(t, 0, 2)), matches, tournament: { tournament_format: "mixed", knockout_seeds } });
    const first = (home: string, away: string, name: string) => won(home, away, { stage: "knockout", round: 1, title: `${name}: ${home} vs ${away}` });
    const six = [first("a2", "b3", "First round 1"), first("b2", "a3", "First round 2")];
    const semis = [{ key: "round", title: "Make the next round", note: "Semi-final: everything before it is played" }];
    expect(todosOf(knockout([...groups, ...six]), NOW)).toEqual(semis);
    // A result put right since changes who was first: the teams were kept with the round.
    const corrected = groups.map((m) => (m.id === "a1a2" ? { ...m, winning_team_id: "a2" } : m));
    expect([todos(knockout([...corrected, ...six])), todosOf(knockout([...corrected, ...six], teams), NOW)]).toEqual([[], semis]);
    // The other was washed out, and deleted to be played again.
    const half = [...groups, { ...first("a1", "b2", "Semi-final 1"), created_at: "2026-07-10T10:00:00.000Z" }];
    const gone = { key: "round", title: "Make a match again", note: "Semi-final 2 was deleted" };
    expect([winnerOf(knockout(half)), todosOf(knockout(half), NOW)]).toEqual([null, [gone]]);
    // Made with New match it is waited for, and it counts.
    const replay = won("a2", "b1", { created_at: "2026-07-11T10:00:00.000Z" });
    expect(todos(knockout([...half, { ...replay, status: "live", result_type: null, winning_team_id: null }]))).toEqual([]);
    expect(todosOf(knockout([...half, replay]), NOW)).toEqual([{ key: "round", title: "Make the next round", note: "Final: everything before it is played" }]);
    const final = won("a2", "a1", { created_at: "2026-07-12T10:00:00.000Z" });
    expect([winnerOf(knockout([...half, replay, final])), todos(knockout([...half, replay, final]))]).toEqual([{ teamIds: ["a2"], words: "Winners" }, ["close"]]);
  });
});

it("says of each way to play what decides it", () => {
  expect(FORMATS.map((f) => `${f.label}: ${f.note}`)).toEqual([
    "League: Everyone plays everyone once. The table decides, or a final after it.",
    "Knockout: The loser is out. You make each round from the winners.",
    "Groups: Small leagues first, then the best of each group play a knockout.",
    "Twice each: A league where everyone meets everyone twice.",
  ]);
});

describe("the rounds of a cup", () => {
  it("are named as the server named them in the title", () => {
    const knockout = (title: string, round = 1) => stageOf({ stage: "knockout", round, title });
    expect(["Semi-final 1: A vs B", "Final: A vs B", "Round of 16 3: A vs B", "First round 2: A: the best vs B"].map((t) => knockout(t))).toEqual(["Semi-final", "Final", "Round of 16", "First round"]);
    // Somebody gave it another title.
    expect(knockout("The big one", 3)).toBe("Round 3");
    expect(stageOf({ stage: "group", round: 1, title: "A vs B (Group A)" })).toBe("Group stage");
    expect(stageOf({ title: "Final: A vs B" })).toBeNull();
  });

  it("have their matches under them, in the order given", () => {
    const semi = (home: string, away: string, n: number) => won(home, away, { stage: "knockout", round: 1, title: `Semi-final ${n}: x vs y` });
    const played = [won("a", "b", { stage: "knockout", round: 2, title: "Final: x vs y" }), semi("b", "c", 2), semi("a", "d", 1)];
    expect(byStage(played).map((s) => [s.stage, s.matches.map((m) => m.id)])).toEqual([["Final", ["ab"]], ["Semi-final", ["bc", "ad"]]]);
    expect(byStage([match("a", "b"), match("c", "d")])).toMatchObject([{ stage: null, matches: [{}, {}] }]);
    expect(byStage([])).toEqual([]);
  });

  it("have a league's own matches beside them, under a name of their own", () => {
    const own = [match("a", "b"), won("a", "c")];
    const final = match("a", "b", { id: "final", stage: "knockout", round: 1, title: "Final: x vs y", created_at: "2099-07-18T10:00:00.000Z" });
    const parts = (listed: CupMatch[], matches: CupMatch[], tournament_format = "league") => byStage(listed, cup({ matches, tournament: { tournament_format } })).map((s) => [s.stage, s.matches.map((m) => m.id)]);
    expect(parts([final, ...own], [...own, final])).toEqual([["Final", ["final"]], ["League", ["ab", "ac"]]]);
    // Also in a list without the final; before that a league needs no name.
    expect(parts(own, [...own, final])).toEqual([["League", ["ab", "ac"]]]);
    expect(parts(own, own)).toEqual([[null, ["ab", "ac"]]]);
    expect(parts([final, ...own], [...own, final], "mixed")).toEqual([["Final", ["final"]], [null, ["ab", "ac"]]]);
  });
});

describe("matches to be made", () => {
  it("names the pairs that have none yet, once some are made", () => {
    const teams = ["a", "b", "c", "d"].map((id) => ({ team_id: id, team: { name: `Team ${id.toUpperCase()}` } }));
    expect(stillToMeet(teams, [])).toBeNull();
    expect(stillToMeet(teams.slice(0, 2), [match("b", "a")])).toBeNull();
    expect(stillToMeet(teams.slice(0, 3), [match("b", "a"), match("a", "c")])).toMatch(/^No match yet: Team (B v Team C|C v Team B)$/);
    expect(stillToMeet(teams, [match("b", "a")])).toBe("No match yet: 5 pairs of teams");
  });

  it("counts the pairs without one, as the server makes them", () => {
    expect(fixturesToMake(["a", "b", "c", "d"], [])).toMatchObject({ matches: 6, rounds: 3 });
    expect(fixturesToMake(["a", "b", "c"], [match("b", "a")]).matches).toBe(2);
    expect(fixturesToMake(["a", "b"], [match("b", "a")])).toMatchObject({ matches: 0, rounds: 0 });
    // One of the third round, made again: it is the only round there is.
    const league = generateRoundRobinFixtures(["a", "b", "c", "d"]);
    const last = league.at(-1)!;
    expect(fixturesToMake(["a", "b", "c", "d"], league.filter((f) => f !== last).map((f) => match(f.homeTeamId, f.awayTeamId)))).toEqual({ matches: 1, rounds: 1, toPlan: [{ teams: [last.homeTeamId, last.awayTeamId], round: 1 }] });
  });

  it("counts and names both meetings, where everyone meets everyone twice", () => {
    const twice = { tournament_format: "round_robin" };
    const ids = ["a", "b", "c"];
    const teams = ids.map((id) => ({ team_id: id, team: { name: `Team ${id.toUpperCase()}` } }));
    const some = [match("a", "b"), match("b", "a"), match("a", "c")];
    expect(fixturesToMake(ids, [], twice)).toMatchObject({ matches: 6, rounds: 6 });
    expect(fixturesToMake(ids, some, twice)).toMatchObject({ matches: 3, rounds: 3 });
    // These two have met, once: "No match yet" would not be true.
    expect(stillToMeet(teams, some, twice)).toBe("Still to make: Team B v Team C, Team C v Team B, Team C v Team A");
    expect(stillToMeet(teams, some.slice(0, 1), twice)).toBe("Still to make: 5 matches");
    expect(stillToMeet(teams, [...some, match("c", "a"), match("b", "c"), match("c", "b")], twice)).toBeNull();
  });

  it("does not take a final that was made early for the match its two still lack", () => {
    const teams = ["a", "b", "c"].map((id) => ({ team_id: id, team: { name: `Team ${id.toUpperCase()}` } }));
    const matches = [match("a", "c"), match("b", "c"), match("a", "b", { id: "final", stage: "knockout", round: 1 })];
    expect(fixturesToMake(["a", "b", "c"], matches)).toMatchObject({ matches: 1, rounds: 1 });
    expect(stillToMeet(teams, matches)).toMatch(/^No match yet: Team (A v Team B|B v Team A)$/);
    // Made once that final is played, the table leaves it out. It is there all the same.
    const late = matches.map((m) => (m.id === "final" ? { ...m, created_at: "2026-07-05T10:00:00.000Z", actual_end_time: "2026-07-05T14:00:00.000Z" } : { ...m, created_at: "2026-07-01T10:00:00.000Z" }));
    expect(fixturesToMake(["a", "b", "c"], [...late, match("b", "a", { created_at: "2026-07-09T10:00:00.000Z" })]).matches).toBe(0);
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

  it("does not take one for under way for ever that nobody gave a last day or closed", () => {
    const parts = inParts([t("season", "2026-02-10", null, "ongoing"), t("forgotten", "2026-01-10", null, "ongoing"), t("long", "2026-01-10", "2026-09-01", "ongoing")], NOW);
    expect(parts.map((p) => [p.title, p.data.map((x) => x.id)])).toEqual([["Now", ["season", "long"]], ["Past", ["forgotten"]]]);
  });

  const parts = (of: Partial<Parameters<typeof listOf>[0]>) => listOf({ all: [], mine: [], found: [], q: "", open: false, ...of }, NOW).map((p) => [p.title, p.data.map((x) => x.id), p.more]);

  it("has one's own on top, each only once", () => {
    const [on, near, old] = [t("on", "2026-07-20", null), t("near", "2026-07-21", null), t("old", "2025-07-01", "2025-08-01")];
    expect(parts({ all: [near, on, old], mine: [old, on] })).toEqual([["Mine", ["on", "old"], 0], ["Coming", ["near"], undefined]]);
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((id) => t(id, "2026-08-01", null));
    expect(parts({ all: many, mine: many })).toEqual([["Mine", ["a", "b", "c", "d", "e"], 2], ["Coming", ["f", "g"], undefined]]);
    expect(parts({ all: many, mine: many, open: true })).toEqual([["Mine", ["a", "b", "c", "d", "e", "f", "g"], 0]]);
  });

  it("looks for letters in name and ground, and adds what the server found", () => {
    const named = (id: string, name: string, venue: string | null = null) => ({ ...t(id, "2026-08-01", null), name, venue });
    const all = [named("valley", "Valley Cup"), named("hill", "Hill League", "Valley Road"), named("lake", "Lake Trophy")];
    expect(parts({ all, q: "VALL", found: [all[0]!, named("older", "Valley Shield")] })).toEqual([["Coming", ["valley", "hill", "older"], undefined]]);
    expect(parts({ all, q: "nobody" })).toEqual([]);
  });
});

