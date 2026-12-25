import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));

import { createMatch } from "~/app/matches/mutations";
import { rescheduleMatch } from "~/app/matches/reschedule";
import { generateTournamentFixtures, overridePointsTableEntry } from "~/app/tournaments/actions";
import { createNextRound, markFinal, previewNextRound, putThrough } from "~/app/tournaments/bracket-actions";
import { formatMatchResult } from "~/lib/cricket";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { inningsSummaryOf } from "~/lib/firebase/derive.mjs";
import { ACCOUNT_USAGE } from "~/lib/firebase/rpc/allowance";
import { recalculateTournamentStandings } from "~/lib/firebase/rpc/standings";
import { serverClientFor } from "~/lib/firebase/server-client";
import { finalByHand, roundAt } from "~/lib/tournament-scheduler";
import { serializableFirestore } from "~/test/serializable-firestore";

const at = vi.hoisted(() => ({ ds: null as unknown }));
const ds = () => at.ds as MemoryDataSource;
const client = () => serverClientFor({ ds: ds(), db: null, getUser: async () => ({ id: "org", email: null, phone: null, user_metadata: {} }) as AppUser });
vi.mock("~/lib/firebase/client", () => ({ createClient: () => client() }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => client() }));
const called = vi.hoisted(() => [] as string[]);
vi.mock("../../../mobile/src/bridge/call-action", () => ({ callAction: (_: string, name: string) => async () => { called.push(name); return null; } }));
// A hook here only hands back what it would load, and what it makes of it.
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: null }) }));

import * as cups from "../../../mobile/src/data/tournament";
import { moveOf, whenOf, type When } from "../../../mobile/src/matches/more";
import { teamsIn, todosOf, winnerOf } from "../../../mobile/src/tournaments/page";
import { fixturesToMake, nextRoundOf, stageOf } from "../../../mobile/src/tournaments/rounds";
import { tablesOf } from "../../../mobile/src/tournaments/table";

const CUP = "850e8400-e29b-41d4-a716-4466554400aa";
const SIDES = Array.from({ length: 8 }, (_, i) => `t${i + 1}`);

/** A cup of these teams, which came in that order. */
function cup(tournament_format: string, teams = SIDES, more: Record<string, Doc[]> = {}) {
  at.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Organiser" }],
    tournaments: [{ id: CUP, name: "Cup", tournament_format, match_format: "T20", overs_per_innings: 20, created_by: "org", club_id: null }],
    teams: teams.map((id) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null, roster: [], created_by: "org", captain_id: "org" })),
    tournament_registrations: teams.map((id, i) => ({ id: `r-${id}`, tournament_id: CUP, team_id: id, status: "confirmed", registered_at: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString() })),
    tournament_standings: [], matches: [], team_players: [],
    ...more,
  });
}

/** What the page has, as its tabs get it. */
async function open(): Promise<cups.TournamentPage> {
  const { queryFn, select } = cups.useTournamentPage(CUP) as unknown as { queryFn: () => Promise<cups.TournamentPage | null>; select: (d: cups.TournamentPage | null) => cups.TournamentPage | null };
  return select(await queryFn())!;
}

const between = async (a: string, b: string) => (await ds().query("matches", [])).filter((m) => [m.team1_id, m.team2_id].sort().join() === [a, b].sort().join());
async function byHand(team1Id: string, team2Id: string): Promise<string> {
  const { data, error } = await createMatch({ title: "", matchFormat: "T20", oversPerInnings: 20, team1Id, team2Id, tournamentId: CUP, scheduledAt: "2026-07-20T10:00:00.000Z" });
  expect(error).toBeNull();
  return String(data!.id);
}

/** The first of the two won, by so many runs. */
const won = (home: string, away: string, by = 10) => ({
  status: "completed", result_type: "win", winning_team_id: home,
  innings_summary: inningsSummaryOf([[home, 100 + by], [away, 100]].map(([team_id, total_runs], i) => ({ id: `${home}${away}${i}`, team_id, innings_number: i + 1, total_runs, total_wickets: 5, total_balls: 120, is_completed: true }))),
});

beforeEach(() => {
  vi.useRealTimers();
  cup("mixed");
});

describe("what a tournament's page reads", () => {
  it("is each entry with its team, each row of the table and each match, once", async () => {
    const teams = Array.from({ length: 16 }, (_, i) => `t${i + 10}`);
    const snap = (id: string) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null });
    cup("league", teams, {
      matches: Array.from({ length: 60 }, (_, i): Doc => {
        const [a, b] = [teams[i % 16]!, teams[(i * 3 + 1) % 16]!];
        return { id: `m${i}`, tournament_id: CUP, status: "scheduled", team1_id: a, team2_id: b, team1_snapshot: snap(a), team2_snapshot: snap(b), innings_summary: [], scheduled_at: new Date(Date.UTC(2026, 6, i % 28)).toISOString() };
      }),
    });
    await recalculateTournamentStandings(ds(), CUP);
    const before = ds().billedReads;
    const { table } = await open();
    // The tournament once more for the names in its matches, and the captain all of them share.
    expect(ds().billedReads - before).toBe(2 + 16 + 16 + 16 + 60 + 1);
    expect(table.map((r) => r.team?.name).sort()).toEqual(teams.map((t) => `Team ${t}`).sort());
  });

  it("has the matches of one time by their pitch, as they were planned", async () => {
    cup("league", ["t1", "t2", "t3", "t4"]);
    const plan = { every: "once" as const, minutes: 45, pitches: 2 };
    expect((await generateTournamentFixtures(CUP, "2026-07-20T10:00:00.000Z", "day", plan)).error).toBeUndefined();
    // Asked for by their time, the database hands them on by their ids.
    for (const [i, m] of (await ds().query("matches", [])).entries()) await ds().update("matches", String(m.id), { venue: `Pitch ${2 - (i % 2)}` });
    expect((await open()).matches.map((m) => m.venue)).toEqual(["Pitch 1", "Pitch 2", "Pitch 1", "Pitch 2", "Pitch 1", "Pitch 2"]);
  });

  it("has the name of a side that plays without an entry", async () => {
    await ds().insert("teams", [{ id: "guests", name: "Guests", short_name: "GUE", logo_url: null, created_by: "org", captain_id: "org" }]);
    await ds().update("matches", await byHand("guests", "t1"), won("guests", "t1"));
    await recalculateTournamentStandings(ds(), CUP);
    expect((await open()).table[0]).toMatchObject({ team_id: "guests", points: 2, team: { name: "Guests", short_name: "GUE" } });
  });
});

describe("a league with a final", () => {
  const FINAL = { id: "final", tournament_id: CUP, stage: "knockout", round: 1, title: "Final: Team t2 vs Team t1", team1_id: "t2", team2_id: "t1", scheduled_at: "2026-07-20T10:00:00.000Z", created_at: "2026-07-19T10:00:00.000Z" };

  it("has the table of the league, and does not ask the server again and again for the final's points", async () => {
    cup("league", ["t1", "t2", "t3"]);
    for (const [home, away] of [["t1", "t2"], ["t1", "t3"], ["t2", "t3"]] as const) await ds().update("matches", await byHand(home, away), won(home, away));
    await recalculateTournamentStandings(ds(), CUP);
    await ds().insert("matches", [{ ...FINAL, ...won("t2", "t1"), actual_end_time: "2099-07-20T13:00:00.000Z" }]);
    await recalculateTournamentStandings(ds(), CUP);
    called.length = 0;
    const page = await open();
    expect(called).toEqual([]);
    expect(tablesOf(page).map((t) => [t.name, t.rows.map((r) => `${r.team_id} ${r.matches_played} ${r.points}`), t.left])).toEqual([[null, ["t1 2 4", "t2 2 2", "t3 2 0"], null]]);
  });

  /** A league of three whose final was added with New match, and won by the second. */
  async function finalAddedByHand() {
    cup("league", ["t1", "t2", "t3"]);
    vi.useFakeTimers();
    for (const [i, [home, away]] of ([["t1", "t2"], ["t1", "t3"], ["t2", "t3"], ["t2", "t1"]] as const).entries()) {
      vi.setSystemTime(new Date(Date.UTC(2026, 6, i + 1, 9)));
      await ds().update("matches", await byHand(home, away), won(home, away));
    }
    vi.setSystemTime(new Date(Date.UTC(2026, 6, 10)));
    await recalculateTournamentStandings(ds(), CUP);
    return String((await between("t1", "t2")).at(-1)!.id);
  }
  const points = async () => (await open()).table.map((r) => `${r.team_id} ${r.matches_played} ${r.points}`);

  it("that was added with New match leaves the table once its organiser says what it is", async () => {
    const id = await finalAddedByHand();
    expect(await points()).toEqual(["t1 3 4", "t2 3 4", "t3 2 0"]);
    const before = await open();
    expect(finalByHand(before.tournament, before.matches)).toMatchObject({ match: { id }, marked: false });
    // Also of one that is over: its table is there to be seen.
    await ds().update("tournaments", CUP, { status: "completed" });

    expect(await markFinal(CUP, id, true)).toEqual({ error: null });
    expect(await points()).toEqual(["t1 2 4", "t2 2 2", "t3 2 0"]);
    const after = await open();
    const final = after.matches.find((m) => m.id === id)!;
    expect([final.title, stageOf(final)]).toEqual(["Final: Team t2 vs Team t1", "Final"]);
    expect(winnerOf(after)).toEqual({ teamIds: ["t2"], words: "Winners" });
    expect(finalByHand(after.tournament, after.matches)).toMatchObject({ match: { id }, marked: true });
    // Said twice (its answer was lost): once is enough. The server may have stopped just before the table.
    await ds().update("tournament_standings", after.table[0]!.id, { matches_played: 3 });
    expect(await markFinal(CUP, id, true)).toEqual({ error: null });
    expect(await points()).toEqual(["t1 2 4", "t2 2 2", "t3 2 0"]);

    expect(await markFinal(CUP, id, false)).toEqual({ error: null });
    expect(await points()).toEqual(["t1 3 4", "t2 3 4", "t3 2 0"]);
    expect((await open()).matches.find((m) => m.id === id)).toMatchObject({ title: "Team t2 vs Team t1", stage: null });
    expect(await ds().getById("tournaments", CUP)).toMatchObject({ knockout_seeds: null, knockout_made_at: null });
  });

  it("was none after all: what the two played since counts again too", async () => {
    const id = await finalAddedByHand();
    await markFinal(CUP, id, true);
    vi.setSystemTime(new Date(Date.UTC(2026, 6, 11)));
    await ds().update("matches", await byHand("t1", "t2"), won("t1", "t2"));
    expect(await points()).toEqual(["t1 2 4", "t2 2 2", "t3 2 0"]);
    vi.setSystemTime(new Date(Date.UTC(2026, 6, 12)));
    expect(await markFinal(CUP, id, false)).toEqual({ error: null });
    expect(await points()).toEqual(["t1 4 6", "t2 4 4", "t3 2 0"]);
  });

  it("is no other match, and not one of a cup", async () => {
    await finalAddedByHand();
    const [first] = await between("t1", "t3");
    expect((await markFinal(CUP, String(first!.id), true)).error).toBe("This match cannot be the final");
    const last = String((await between("t1", "t2")).at(-1)!.id);
    await ds().update("tournaments", CUP, { tournament_format: "mixed" });
    expect((await markFinal(CUP, last, true)).error).toBe("This match cannot be the final");
    expect(await points()).toEqual(["t1 3 4", "t2 3 4", "t3 2 0"]);
  });

  it("has the words of whoever named it, unless they say final already", async () => {
    const id = await finalAddedByHand();
    const named = async (title: string) => {
      await ds().update("matches", id, { title });
      await markFinal(CUP, id, true);
      const now = (await ds().getById("matches", id))!.title;
      await markFinal(CUP, id, false);
      return now;
    };
    expect(await named("Sunday's big one")).toBe("Final: Sunday's big one");
    expect(await named("GRAND FINAL")).toBe("Final: Team t2 vs Team t1");
    expect(await named("Final: Tigers and Lions")).toBe("Final: Tigers and Lions");
  });

  /** Everyone against everyone: who came first wins. */
  async function played(teams: string[]) {
    cup("league", teams);
    expect((await generateTournamentFixtures(CUP)).error).toBeUndefined();
    for (const m of await ds().query("matches", [])) {
      const [home, away] = [String(m.team1_id), String(m.team2_id)].sort();
      await ds().update("matches", String(m.id), won(home!, away!));
    }
    await recalculateTournamentStandings(ds(), CUP);
  }
  const pairsOf = (round: ReturnType<typeof nextRoundOf>) => (round?.kind === "knockout" ? round.fixtures.map((f) => `Team ${f.homeTeamId} v Team ${f.awayTeamId}`) : round?.kind);
  const site = async (qualifiersPerGroup?: number) => (await previewNextRound(CUP, { qualifiersPerGroup })).data!;
  const sitePairs = async (n?: number) => (await site(n)).matches.map((m) => `${m.home} v ${m.away}`);
  const knockout = async () => (await ds().query("matches", [])).filter((m) => m.stage === "knockout").sort((a, b) => String(a.title).localeCompare(String(b.title)));

  it("goes on with the first two or the first four of the table that everybody sees", async () => {
    await played(["t1", "t2", "t3", "t4", "t5"]);
    expect(pairsOf(nextRoundOf(await open()))).toEqual(["Team t1 v Team t2"]);
    expect(await sitePairs()).toEqual(["Team t1 v Team t2"]);
    expect(await site()).toMatchObject({ label: "Final", message: null, needsQualifiers: true });
    expect(await sitePairs(4)).toEqual(["Team t1 v Team t4", "Team t2 v Team t3"]);
    expect(await site(3)).toMatchObject({ matches: [{ home: "Team t2", away: "Team t3" }], byes: ["Team t1"] });
    // What the organisers set in the table is so in both.
    await overridePointsTableEntry(CUP, "t2", 0, "Went home", "eliminated");
    expect(pairsOf(nextRoundOf(await open()))).toEqual(["Team t1 v Team t3"]);
    // Four of the five can still play on.
    expect(await site()).toMatchObject({ matches: [{ home: "Team t1", away: "Team t3" }], teamCount: 4 });
  });

  it("is played to its end: semi-finals, one that nobody won, one deleted, the final and the cup", async () => {
    await played(["t1", "t2", "t3", "t4", "t5"]);
    const table = (await open()).table;
    expect((await createNextRound(CUP, { qualifiersPerGroup: 4 }, "2026-08-01T10:00:00.000Z")).data).toEqual({ count: 2, label: "Semi-final" });
    expect(await ds().getById("tournaments", CUP)).toMatchObject({ knockout_seeds: ["t1", "t2", "t3", "t4"] });
    const [first, second] = await knockout();
    expect([first!.title, second!.title]).toEqual(["Semi-final 1: Team t1 vs Team t4", "Semi-final 2: Team t2 vs Team t3"]);
    expect(await site()).toMatchObject({ kind: "waiting", needsQualifiers: false });

    await ds().delete("matches", String(second!.id));
    expect(todosOf(await open()).map((t) => t.note)).toContain("Semi-final 2 was deleted");
    expect((await createNextRound(CUP, {}, "2026-08-01T10:00:00.000Z")).data).toEqual({ count: 1, label: "Semi-final" });

    await ds().update("matches", String(first!.id), won("t4", "t1"));
    const again = (await knockout()).find((m) => m.id !== first!.id)!;
    await ds().update("matches", String(again.id), { status: "abandoned", result_type: "abandoned", winning_team_id: null });
    expect(todosOf(await open()).map((t) => t.title)).toContain("Who goes through?");
    expect(await putThrough(CUP, String(again.id), ["t3"])).toEqual({ error: null });
    expect((await createNextRound(CUP, {}, "2026-08-02T10:00:00.000Z")).data).toEqual({ count: 1, label: "Final" });

    const final = (await knockout())[0]!;
    expect(final).toMatchObject({ title: "Final: Team t3 vs Team t4", round: 2 });
    await ds().update("matches", String(final.id), won("t4", "t3"));
    await recalculateTournamentStandings(ds(), CUP);
    const over = await open();
    expect(winnerOf(over)).toEqual({ teamIds: ["t4"], words: "Winners" });
    expect(todosOf(over).map((t) => [t.key, t.note])).toEqual([["close", "The final is over"]]);
    // It stands as the league left it.
    const figures = (rows: typeof table) => rows.map((r) => [r.team_id, r.matches_played, r.points, r.net_run_rate]);
    expect(figures(over.table)).toEqual(figures(table));
  });

  it("is made early when its organiser says so, and stays as it was made", async () => {
    await played(["t1", "t2", "t3"]);
    const last = String((await between("t2", "t3"))[0]!.id);
    await ds().update("matches", last, { status: "scheduled", result_type: null, winning_team_id: null, innings_summary: [] });
    expect(await site()).toMatchObject({ message: "1 match is still to play, so the table can change.", matches: [{ home: "Team t1", away: "Team t2" }] });
    expect(todosOf(await open())).toEqual([]);
    expect((await createNextRound(CUP)).data).toEqual({ count: 1, label: "Final" });
    await ds().update("matches", last, won("t3", "t2", 90));
    expect(await site()).toMatchObject({ kind: "waiting", message: "1 match of the current round still to finish." });
    // The final is deleted: then the table as it is now tells.
    await ds().delete("matches", String((await knockout())[0]!.id));
    await recalculateTournamentStandings(ds(), CUP);
    expect(await sitePairs()).toEqual(["Team t1 v Team t3"]);
    expect(pairsOf(nextRoundOf(await open()))).toEqual(["Team t1 v Team t3"]);
  });

  it("is made or marked by two organisers at one moment, and the second is told what is so by then", async () => {
    await played(["t1", "t2", "t3"]);
    await overridePointsTableEntry(CUP, "t2", 0, "Went home", "eliminated");
    // As for real: one after the other in the database too.
    Object.assign(ds(), { firestore: serializableFirestore(ds()) });
    const made = await Promise.all([createNextRound(CUP), createNextRound(CUP)]);
    expect(made.map((m) => m.error).sort()).toEqual(["1 match of the current round still to finish.", null]);
    expect(await knockout()).toMatchObject([{ title: "Final: Team t1 vs Team t3" }]);

    const id = await finalAddedByHand();
    vi.useRealTimers();
    Object.assign(ds(), { firestore: serializableFirestore(ds()) });
    expect(await Promise.all([markFinal(CUP, id, true), markFinal(CUP, id, true)])).toEqual([{ error: null }, { error: null }]);
  });

  it("still has all its matches made after a final that was made early", async () => {
    cup("league", ["t1", "t2", "t3"]);
    await ds().insert("matches", [{ ...FINAL, status: "scheduled" }]);
    expect(await generateTournamentFixtures(CUP)).toMatchObject({ count: 3 });
    expect((await between("t1", "t2")).map((m) => m.stage ?? null).sort()).toEqual(["knockout", null]);
  });
});

// The server takes off what is not sent, so the page has to know all of it.
describe("a match changed from its tournament's page", () => {
  it("keeps its ground and its umpires when only the time is another, and takes the ones it is given", async () => {
    const id = await byHand("t1", "t2");
    await ds().update("matches", id, { venue: "North Park", umpire1_name: "Lee Brook" });
    const now = async () => (await open()).matches.find((m) => m.id === id)!;
    const change = async (to: Partial<When>) => {
      const match = await now();
      expect(await rescheduleMatch(id, moveOf(match, { ...whenOf(match), ...to })!)).toEqual({ error: null });
      return whenOf(await now());
    };
    expect(await change({ time: "09:00" })).toMatchObject({ time: "09:00", venue: "North Park", umpire1: "Lee Brook", umpire2: "" });
    expect(await change({ umpire2: "Sam Reed" })).toMatchObject({ time: "09:00", venue: "North Park", umpire1: "Lee Brook", umpire2: "Sam Reed" });
    expect(await change({ umpire1: "" })).toMatchObject({ umpire1: "", umpire2: "Sam Reed" });
  });
});

describe("a cup's group tables, the points table and the next round", () => {
  /** The groups are played: the side that came first wins, by one run more in each match. */
  async function groupsPlayed() {
    expect((await createNextRound(CUP)).error).toBeNull();
    for (const [i, m] of (await ds().query("matches", [])).entries()) {
      const [home, away] = [String(m.team1_id), String(m.team2_id)].sort();
      await ds().update("matches", String(m.id), won(home!, away!, 10 + i));
    }
    await recalculateTournamentStandings(ds(), CUP);
  }
  const FIGURES = ["matches_played", "wins", "losses", "ties", "draws", "no_results", "points", "net_run_rate"] as const;
  /** Who plays next, or why nobody does: by the app, and by the site. */
  async function next() {
    const round = nextRoundOf(await open());
    const { data: site } = await previewNextRound(CUP);
    return {
      app: round?.kind === "knockout" ? round.fixtures.map((f) => `Team ${f.homeTeamId} v Team ${f.awayTeamId}`) : round?.kind,
      site: site?.matches.length ? site.matches.map((m) => `${m.home} v ${m.away}`) : site?.kind,
    };
  }
  /** All three as they are now, one beside the other. */
  async function now() {
    await recalculateTournamentStandings(ds(), CUP);
    const page = await open();
    const stored = new Map((await ds().query("tournament_standings", [])).map((r) => [r.team_id, r]));
    const tables = tablesOf(page);
    for (const row of tables.flatMap((t) => t.rows)) {
      const kept = stored.get(row.team_id)!;
      expect([row.team_id, ...FIGURES.map((f) => row[f] ?? 0)]).toEqual([row.team_id, ...FIGURES.map((f) => kept[f] ?? 0)]);
    }
    return { tables: Object.fromEntries(tables.map((t) => [t.name, t.rows.map((r) => r.team_id)])), ...(await next()) };
  }
  const semis = (...pairs: [string, string][]) => { const said = pairs.map(([a, b]) => `Team ${a} v Team ${b}`); return { app: said, site: said }; };

  it("agree from the first match to the final, whatever is made again, taken or set", async () => {
    await groupsPlayed();
    expect(await now()).toEqual({ tables: { "Group A": ["t1", "t4", "t5", "t8"], "Group B": ["t2", "t3", "t6", "t7"] }, ...semis(["t1", "t3"], ["t2", "t4"]) });

    // Scored wrongly, deleted, and made again with New match: the next round waits for it, and then it counts.
    const [wrong] = await between("t4", "t5");
    await ds().delete("matches", String(wrong!.id));
    const again = await byHand("t5", "t4");
    expect(await now()).toMatchObject({ app: "waiting", site: "waiting" });
    await ds().update("matches", again, won("t5", "t4", 40));
    expect(await now()).toEqual({ tables: { "Group A": ["t1", "t5", "t4", "t8"], "Group B": ["t2", "t3", "t6", "t7"] }, ...semis(["t1", "t3"], ["t2", "t5"]) });

    // Called off after some overs and given to a side: its points count, not its runs.
    const [awarded] = await between("t3", "t6");
    await ds().update("matches", String(awarded!.id), { ...won("t6", "t3", 90), status: "abandoned" });
    expect((await now()).tables["Group B"]).toEqual(["t2", "t6", "t3", "t7"]);

    // Points are taken, and a side is put out.
    await overridePointsTableEntry(CUP, "t5", -3, "An unregistered player");
    await overridePointsTableEntry(CUP, "t6", 0, null, "eliminated");
    expect(await now()).toEqual({ tables: { "Group A": ["t1", "t4", "t5", "t8"], "Group B": ["t2", "t6", "t3", "t7"] }, ...semis(["t1", "t3"], ["t2", "t4"]) });

    // The semi-finals are made and played; who lost is marked, and points are taken once more.
    expect((await createNextRound(CUP)).error).toBeNull();
    for (const [home, away] of [["t3", "t1"], ["t2", "t4"]] as const) await ds().update("matches", String((await between(home, away)).at(-1)!.id), won(home, away));
    await overridePointsTableEntry(CUP, "t1", 0, null, "eliminated");
    await overridePointsTableEntry(CUP, "t2", -4, "Late for the semi-final");
    const page = await open();
    const final = nextRoundOf(page);
    expect(final).toMatchObject({ kind: "knockout", label: "Final" });
    expect((await previewNextRound(CUP)).data?.matches).toMatchObject([{ label: "Final", home: "Team t2", away: "Team t3" }]);
  });

  it("count the whole overs of a short side that was all out with its last batter alone", async () => {
    await groupsPlayed();
    const [m] = await between("t1", "t8");
    const [first, chase] = won("t1", "t8").innings_summary;
    const alone = { lone_batter_id: "last", batting: [{ user_id: "last", is_out: true }] };
    const rate = async (total_balls: number, more: object) => {
      await ds().update("matches", String(m!.id), { last_man_stands: true, innings_summary: inningsSummaryOf([first!, { ...chase, total_balls, ...more }]) });
      await now();
      return (await ds().query("tournament_standings", [])).find((r) => r.team_id === "t8")!.net_run_rate;
    };
    expect(await rate(60, alone)).toBe(await rate(120, {}));
  });

  it("say the same of a match of the knockout that was deleted, and take one made with New match for it", async () => {
    const later = () => vi.setSystemTime(Date.now() + 60_000);
    const said = async () => [todosOf(await open()).find((t) => t.key === "round")?.note, (await previewNextRound(CUP)).data!.message];
    await groupsPlayed();
    // Two groups, and their winners in the final: that is the whole knockout.
    expect((await createNextRound(CUP, { qualifiersPerGroup: 1 })).data).toEqual({ count: 1, label: "Final" });
    const last = async () => String((await between("t1", "t2")).at(-1)!.id);
    await ds().delete("matches", await last());
    later();
    const final = await byHand("t2", "t1");
    expect(await next()).toEqual({ app: "waiting", site: "waiting" });
    await ds().update("matches", final, won("t2", "t1"));
    expect([winnerOf(await open()), (await previewNextRound(CUP)).data!.message]).toEqual([{ teamIds: ["t2"], words: "Winners" }, "Team t2 won the tournament."]);

    // All of it is gone: one of each group again, or as many as are chosen now.
    await ds().delete("matches", final);
    expect([nextRoundOf(await open()), (await previewNextRound(CUP)).data]).toMatchObject([{ label: "Final" }, { label: "Final", qualifiersPerGroup: 1 }]);
    expect((await createNextRound(CUP, { qualifiersPerGroup: 2 })).data).toEqual({ count: 2, label: "Semi-final" });
    await ds().delete("matches", String((await between("t2", "t4"))[0]!.id));
    expect([await next(), await said()]).toEqual([semis(["t2", "t4"]), ["Semi-final 2 was deleted", "Semi-final 2 was deleted"]]);
    later();
    const semi = await byHand("t4", "t2");
    expect(await next()).toEqual({ app: "waiting", site: "waiting" });
    await ds().update("matches", semi, won("t4", "t2"));
    await ds().update("matches", String((await between("t1", "t3"))[0]!.id), won("t1", "t3"));
    expect(await next()).toEqual(semis(["t1", "t4"]));
  });

  it("go on with whom the organisers put through, and count no win for it", async () => {
    await groupsPlayed();
    await createNextRound(CUP);
    const semi = (await between("t2", "t4")).at(-1)!;
    const rained = (id: string) => ds().update("matches", id, { status: "abandoned", result_type: "abandoned", result_description: "Match abandoned: Rain", winning_team_id: null });
    await ds().update("matches", String((await between("t1", "t3")).at(-1)!.id), won("t1", "t3"));
    await rained(String(semi.id));
    /** Each group's table, and the stored one, which counts the knockout as well. */
    const tables = async () => {
      await recalculateTournamentStandings(ds(), CUP);
      const d = await open();
      return [...tablesOf(d).map((t) => t.rows), d.table].map((rows) => rows.map((r) => [r.team_id, ...FIGURES.map((f) => r[f])]));
    };
    const before = await tables();
    const page = async () => {
      const d = await open();
      return { todo: todosOf(d).map((t) => `${t.title} ${t.note}`), said: formatMatchResult(d.matches.find((m) => m.id === semi.id)!), winner: winnerOf(d) };
    };
    expect(await page()).toEqual({ todo: ["Who goes through? Team t2 or Team t4"], said: "Match abandoned: Rain", winner: null });

    expect(await putThrough(CUP, String(semi.id), ["t4"])).toEqual({ error: null });
    expect([await next(), await tables()]).toEqual([semis(["t1", "t4"]), before]);
    expect(await page()).toEqual({ todo: ["Make the next round Final: everything before it is played"], said: "Match abandoned: Rain. Team t4 go through", winner: null });

    // The final is rained off as well, and they share the cup.
    await createNextRound(CUP);
    const final = String((await between("t1", "t4")).at(-1)!.id);
    await rained(final);
    const after = await tables();
    expect(await page()).toMatchObject({ todo: ["Who gets the cup? Team t1 or Team t4"], winner: null });
    expect(await putThrough(CUP, final, ["t1", "t4"])).toEqual({ error: null });
    expect(await page()).toMatchObject({ todo: ["Close the tournament The final is over"], winner: { teamIds: ["t1", "t4"], words: "Joint winners" } });
    expect(await tables()).toEqual(after);
  });

  it("has a side that came late in a table of its own", async () => {
    await groupsPlayed();
    await ds().insert("teams", [{ id: "late", name: "Late", created_by: "org", captain_id: "org" }]);
    await ds().update("matches", await byHand("late", "t1"), won("late", "t1"));
    await recalculateTournamentStandings(ds(), CUP);
    const [a, , none] = tablesOf(await open());
    expect([none!.name, none!.rows.map((r) => [r.team_id, r.points])]).toEqual(["No group", [["late", 2]]]);
    expect(a!.rows[0]).toMatchObject({ team_id: "t1", matches_played: 3 });
  });
});

describe("what the sheet says before a league's matches are made", () => {
  const FIRST = "2026-12-06T04:30:00.000Z";
  const listed = async () => ds().query("matches", []);
  /** Said by the phone, then done by the server. */
  async function make(every: "day" | "week" = "day") {
    // As on another day: so many are not made in one.
    await ds().delete(ACCOUNT_USAGE, "org");
    const page = await open();
    const { matches, rounds } = fixturesToMake(teamsIn(page.entries).map((e) => e.team_id), page.matches, page.tournament);
    const before = new Set((await listed()).map((m) => m.id));
    expect(await generateTournamentFixtures(CUP, FIRST, every)).toMatchObject({ count: matches });
    const days = [...new Set((await listed()).filter((m) => !before.has(m.id)).map((m) => String(m.scheduled_at)))].sort();
    expect([days[0], days.length, days.at(-1)]).toEqual([FIRST, rounds, roundAt(FIRST, rounds, every)]);
    return rounds;
  }

  it("is what the server then does, whichever two matches are made again", async () => {
    // Their ids are in another order than they came in: the database gives them by id.
    cup("league", ["f", "b", "d", "a", "e", "c"]);
    expect(await make()).toBe(5);
    const pairs = (await listed()).map((m) => [String(m.team1_id), String(m.team2_id)] as const);
    const said = new Set<number>();
    for (const one of pairs) {
      for (const other of pairs.slice(0, pairs.indexOf(one))) {
        for (const [a, b] of [one, other]) await ds().delete("matches", String((await between(a, b))[0]!.id));
        said.add(await make("week"));
      }
    }
    expect([...said].sort()).toEqual([1, 2]);
  });

  it("is so where everyone meets everyone twice, also for the second half alone", async () => {
    cup("league", ["f", "b", "d", "a", "e", "c"]);
    expect(await make()).toBe(5);
    await ds().update("tournaments", CUP, { tournament_format: "round_robin" });
    expect(await make("week")).toBe(5);
    cup("round_robin", ["f", "b", "d", "a", "e", "c"]);
    expect(await make()).toBe(10);
    await ds().delete("matches", String((await between("a", "b"))[0]!.id));
    expect(await make("week")).toBe(1);
  });

  it("is so for a team that came late, with no round free", async () => {
    cup("league", ["f", "b", "d", "a", "e", "c"]);
    await make();
    await ds().insert("teams", [{ id: "late", name: "Late", created_by: "org" }]);
    await ds().insert("tournament_registrations", [{ id: "r-late", tournament_id: CUP, team_id: "late", status: "confirmed", registered_at: "2026-07-01T00:00:00.000Z" }]);
    expect(await make()).toBe(6);
  });
});
