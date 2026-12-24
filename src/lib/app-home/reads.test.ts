import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { fetchMyMatchPart, fetchMyTeamIds, fetchTeamResults } from "~/app/matches/match-list";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import { serverClientFor } from "~/lib/firebase/server-client";
import { followingFeed } from "~/lib/follows/following-feed";

const ds = vi.hoisted(() => ({ current: null as unknown }));
const client = () => serverClientFor({ ds: ds.current as MemoryDataSource, db: null, getUser: async () => null });
vi.mock("~/lib/firebase/client", () => ({ createClient: () => client(), getFirebaseDb: () => ({}) }));
vi.mock("~/app/matches/queries", () => ({}));
vi.mock("~/app/follows/actions", () => ({}));
// A hook here only hands back what it would load.
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options, keepPreviousData: undefined }));

import { searchState, useLatest, useLive, useMatchSearch, useSoon } from "../../../mobile/src/data/matches";
import { useNames } from "../../../mobile/src/data/search";

const HOUR = 3_600_000;
const NOW = Date.now();
const snap = (id: string) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null });
const load = (query: unknown): Promise<unknown> =>
  (query as { queryKey: unknown; queryFn: (c: unknown) => Promise<unknown> }).queryFn({ client: { getQueryData: () => undefined }, queryKey: [] });

/** Three years of an area with forty teams, and a busy Saturday. */
function area(): Record<string, Doc[]> {
  const matches = Array.from({ length: 1000 }, (_, i): Doc => {
    const [a, b] = [`t${i % 40}`, `t${(i * 7 + 3) % 40}`];
    const title = `Team ${a} vs Team ${b}`;
    const status = i < 12 ? "live" : i < 140 ? "scheduled" : "completed";
    return {
      id: `m${i}`, title, status, scheduled_at: new Date(NOW + (status === "scheduled" ? i - 20 : -i) * HOUR).toISOString(),
      team1_id: a, team2_id: b, team1_snapshot: snap(a), team2_snapshot: snap(b), innings_summary: [], match_admins: [i % 50 === 0 ? "me" : "x"],
      ...searchFieldsOf("matches", { title }),
    };
  });
  const teams = Array.from({ length: 40 }, (_, i): Doc => ({ id: `t${i}`, name: `Team t${i}`, short_name: `T${i}`, logo_url: null, ...searchFieldsOf("teams", { name: `Team t${i}` }) }));
  const users = Array.from({ length: 400 }, (_, i): Doc => ({ id: `u${i}`, full_name: `Teammate ${i}`, username: null, avatar_url: null, ...searchFieldsOf("users", { full_name: `Teammate ${i}` }) }));
  return { matches, teams, users, clubs: [], tournaments: [], team_players: [{ id: "a", user_id: "me", team_id: "t1" }, { id: "b", user_id: "me", team_id: "t2" }] };
}

/** What `work` reads from the database. */
async function cost(work: () => Promise<unknown>) {
  const source = ds.current as MemoryDataSource;
  const before = source.billedReads;
  await work();
  return source.billedReads - before;
}

beforeEach(() => { ds.current = new MemoryDataSource(area()); });

describe("what the app reads", () => {
  it("for Home: each live match, and a handful for each part", async () => {
    const teamIds = await fetchMyTeamIds(client(), "me");
    const who = { id: "me", teamIds };
    expect({
      live: await cost(() => load(useLive(true))),
      next: await cost(() => load(useSoon(true))),
      results: await cost(() => load(useLatest(true))),
      myTeams: await cost(() => fetchMyTeamIds(client(), "me")),
      mine: await cost(() => fetchMyMatchPart(client(), who, "scheduled", null, 20)),
      following: await cost(() => followingFeed(client(), ["team:t5", "team:t6", "player:u1"], new Date(NOW))),
      // Only when none of theirs is among the latest.
      resultsOfMyTeams: await cost(() => fetchTeamResults(client(), teamIds, 4)),
    }).toEqual({ live: 12, next: 8, results: 8, myTeams: 2, mine: 16, following: 13, resultsOfMyTeams: 8 });
  });

  it("for a search: a handful of each kind, a few more to look again for a name spelt otherwise", async () => {
    const reads: Record<string, number> = {};
    for (const words of ["zz", "te", "team", "nobody", "team t1"]) {
      reads[words] = await cost(() => Promise.all([load(useNames(words)), load(useMatchSearch(words, 6))]));
    }
    expect(reads).toEqual({ zz: 5, te: 20, team: 24, nobody: 15, "team t1": 38 });
  });
});

describe("a search by name", () => {
  it("finds each kind, and one more than is shown", async () => {
    const found = (await load(useNames("team"))) as Record<string, { title: string }[]>;
    expect(Object.fromEntries(Object.entries(found).map(([kind, rows]) => [kind, rows.length]))).toEqual({ players: 6, teams: 6, clubs: 0, tournaments: 0 });
    expect(found.teams![0]).toMatchObject({ kind: "team", path: "/teams/t0", title: "Team t0" });
  });

  it("leaves out a private club, which only its members see", async () => {
    const club = (id: string, name: string, is_public: boolean): Doc => ({ id, name, short_name: null, location: null, logo_url: null, is_public, ...searchFieldsOf("clubs", { name }) });
    ds.current = new MemoryDataSource({ ...area(), clubs: [club("open", "Riverside CC", true), club("quiet", "Riverside Juniors", false)] });
    expect(((await load(useNames("riverside"))) as { clubs: { title: string }[] }).clubs.map((c) => c.title)).toEqual(["Riverside CC"]);
  });

  it("fails when one kind could not be read: that is not nothing found", async () => {
    const source = ds.current as MemoryDataSource;
    const query = source.query.bind(source);
    vi.spyOn(source, "query").mockImplementation((...asked) => (asked[0] === "clubs" ? Promise.reject(new Error("offline")) : query(...asked)));
    await expect(load(useNames("team"))).rejects.toThrow("offline");
    await expect(load(useMatchSearch("team", 6))).resolves.toHaveLength(6);
  });

  it("has no answer yet while it shows what was found for the words before", () => {
    const found = { data: [], status: "success", error: null, errorUpdateCount: 0, fetchStatus: "fetching", isPlaceholderData: true };
    expect(searchState(found as never)).toBe("loading");
    // Without a network it waits, and says so.
    expect(searchState({ ...found, fetchStatus: "paused" } as never)).toBe("failed");
    expect(searchState({ ...found, isPlaceholderData: false } as never)).toBe("ready");
  });
});
