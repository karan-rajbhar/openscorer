import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import { serverClientFor } from "~/lib/firebase/server-client";

const ds = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("~/lib/firebase/client", () => ({
  createClient: () => serverClientFor({ ds: ds.current as MemoryDataSource, db: null, getUser: async () => null }),
}));
vi.mock("../../../mobile/src/bridge/call-action", () => ({ callAction: () => async () => null }));
// A hook here only hands back what it would load.
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options, keepPreviousData: null }));

import * as player from "../../../mobile/src/data/player";

const { findPlayers, isWord, readPlayed, readPlayers } = player;
const load = (raw: string) => (player.usePlayerPage(raw) as unknown as { queryFn: () => Promise<player.PlayerPage | null> }).queryFn();
const memory = (data: Record<string, Doc[]>) => {
  const made = new MemoryDataSource(data);
  ds.current = made;
  return made;
};
const person = (id: string, full_name: string, username: string | null = null): Doc => ({ id, full_name, username, avatar_url: null, name_lower: full_name.toLowerCase(), ...searchFieldsOf("users", { full_name, username }) });

describe("the players list of the app", () => {
  const pad = (n: number) => String(n).padStart(3, "0");
  const CROWD = [...Array.from({ length: 230 }, (_, n) => person(`c${pad(n)}`, `Asha ${pad(n)}`)), person("zoya", "Zoya Example", "asha")];

  it("goes on to the last of them, a page at a time", async () => {
    memory({ users: CROWD });
    const seen: string[] = [];
    let after: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof readPlayers>> = await readPlayers(after);
      seen.push(...page.rows.map((p) => p.id));
      after = page.next;
    } while (after);
    expect(seen).toHaveLength(231);
    expect(new Set(seen).size).toBe(231);
    expect(seen.at(-1)).toBe("zoya");
  });

  it("finds who is past the first pages, and says when there are more", async () => {
    memory({ users: CROWD });
    expect(await findPlayers("zoya")).toMatchObject({ rows: [{ id: "zoya" }], cut: false });
    expect((await findPlayers("asha")).cut).toBe(true);
    expect(await findPlayers("nobody here")).toEqual({ rows: [], next: null, cut: false });
    expect(["a", "@a", " "].map(isWord)).toEqual([false, false, false]);
    expect(["as", "@as"].map(isWord)).toEqual([true, true]);
  });

  it("puts the exact @username before everybody of that name", async () => {
    memory({ users: CROWD });
    const { rows } = await findPlayers("@Asha");
    expect(rows[0]?.id).toBe("zoya");
    expect(rows.filter((p) => p.id === "zoya")).toHaveLength(1);
  });
});

const MATCH = (id: string, more: Doc | object = {}): Doc => ({ id, title: id, status: "completed", team1_id: "a", team2_id: "b", team1_snapshot: { id: "a", name: "Reds" }, team2_snapshot: { id: "b", name: "Blues" }, innings_summary: [], scheduled_at: null, tournament_id: null, ...more });

describe("a player's page in the app", () => {
  const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const DATA = {
    users: [person("p", "Asha Example", "asha")],
    clubs: [],
    teams: [{ id: "a", name: "Reds", club_id: null }],
    team_players: [{ id: "tp", user_id: "p", team_id: "a", role_in_team: "captain", jersey_number: 7, created_at: "2026-01-01" }],
    player_matches: ["2025-05-01", "2026-05-01", "2024-05-01"].map((d, i) => ({ id: `m${i}_p`, user_id: "p", match_id: `m${i}`, match_date: d, batting: [], bowling: [], fielding: { catches: 1, stumpings: 0, run_outs: 0 } })),
    matches: [
      MATCH("on", { status: "live", scheduled_at: soon(-1) }),
      MATCH("later", { status: "scheduled", scheduled_at: soon(48) }), MATCH("sooner", { status: "scheduled", team1_id: "b", team2_id: "a", scheduled_at: soon(24) }),
      MATCH("forgotten", { status: "scheduled", scheduled_at: soon(-24 * 30) }),
    ],
  };
  beforeEach(() => void memory(structuredClone(DATA) as unknown as Record<string, Doc[]>));

  it("has every match, newest first, and what is on and next", async () => {
    const page = (await load("p"))!;
    expect(page.records.map((r) => r.match_date)).toEqual(["2026-05-01", "2025-05-01", "2024-05-01"]);
    expect(page.teams).toMatchObject([{ role_in_team: "captain", jersey_number: 7, team: { name: "Reds" } }]);
    expect(page.live.map((m) => m.id)).toEqual(["on"]);
    expect(page.next.map((m) => m.id)).toEqual(["sooner", "later"]);
  });

  it("opens from an id, a handle, and an old link without the @", async () => {
    for (const raw of ["p", "@asha", "%40Asha", "asha"]) expect((await load(raw))?.user.id, raw).toBe("p");
    expect(await load("nobody")).toBeNull();
  });

  it("is not there for somebody who deleted their account", async () => {
    await (ds.current as MemoryDataSource).insert("users", [{ id: "p", full_name: "Former player", is_former: true }]);
    expect(await load("p")).toBeNull();
  });

  it("shows their figures when their teams' matches cannot be read", async () => {
    const made = ds.current as MemoryDataSource;
    const query = made.query.bind(made);
    vi.spyOn(made, "query").mockImplementation(async (table, ...rest) => {
      if (table === "matches") throw new Error("The query requires an index");
      return query(table, ...rest);
    });
    expect(await load("p")).toMatchObject({ live: [], next: [], records: { length: 3 } });
  });
});

describe("the matches behind a player's lines", () => {
  it("are read together, one read each", async () => {
    const made = memory({ matches: ["m1", "m2", "m3"].map((id) => MATCH(id)), teams: [], tournaments: [] });
    const byIds = vi.spyOn(made, "getByIds");
    const found = await Promise.all(["m1", "m2", "gone", "m3"].map(readPlayed));
    expect(found.map((m) => m?.id ?? null)).toEqual(["m1", "m2", null, "m3"]);
    expect(found[0]?.team1.name).toBe("Reds");
    expect(byIds.mock.calls.filter(([table]) => table === "matches")).toHaveLength(1);
    expect(made.billedReads).toBeLessThanOrEqual(4);
    // The next ones are another batch.
    expect((await readPlayed("m2"))?.id).toBe("m2");
  });
});

it("the app's own search has its index", () => {
  const { indexes } = JSON.parse(readFileSync(join(process.cwd(), "firestore.indexes.json"), "utf8")) as { indexes: { collectionGroup: string; fields: { fieldPath: string }[] }[] };
  expect(indexes.filter((i) => i.collectionGroup === "users").map((i) => i.fields.map((f) => f.fieldPath))).toContainEqual(["search_prefixes", "name_lower"]);
});
