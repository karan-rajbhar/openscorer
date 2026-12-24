import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import { serverClientFor } from "~/lib/firebase/server-client";
import {
  fetchListMatch,
  fetchMatchList,
  fetchMatchPart,
  fetchMyMatches,
  fetchMyMatchPart,
  fetchMyTeamIds,
  fetchTeamResults,
  searchMatchList,
  type Place,
} from "./match-list";

const NOW = new Date("2026-11-10T08:00:00.000Z");
const snap = (id: string) => ({ id, name: id, short_name: id, logo_url: null });

function match(id: string, status: string, scheduledAt: string): Doc {
  return {
    id,
    title: id,
    status,
    scheduled_at: scheduledAt,
    team1_id: "A",
    team2_id: "B",
    team1_snapshot: snap("A"),
    team2_snapshot: snap("B"),
    innings_summary: [],
  };
}

/** Fixtures on the 11th to the 20th, at 10:00. */
const fixtures = Array.from({ length: 10 }, (_, i) =>
  match(`sched-${11 + i}`, "scheduled", `2026-11-${11 + i}T10:00:00.000Z`),
);

function client(matches: Doc[]) {
  const ds = new MemoryDataSource({ matches });
  return serverClientFor({ ds, db: null, getUser: async () => null });
}

const ids = (rows: unknown[]) => (rows as { id: string }[]).map((m) => m.id);

const { indexes } = JSON.parse(
  readFileSync(join(process.cwd(), "firestore.indexes.json"), "utf8"),
) as {
  indexes: {
    collectionGroup: string;
    fields: { fieldPath: string; order?: string; arrayConfig?: string }[];
  }[];
};
// The fields asked to equal something may stand in any order, before the
// one the list is ordered by.
const named = (table: string, fields: string[]) =>
  `${table}: ${[...fields.slice(0, -1).sort(), fields.at(-1)].join(", ")}`;
const have = indexes.map((i) =>
  named(
    i.collectionGroup,
    i.fields.map((f) => `${f.fieldPath} ${f.order ?? f.arrayConfig}`),
  ),
);

/**
 * Neither MemoryDataSource nor the emulator misses an index: the queries as
 * sent are held against what is deployed. One without a length would read
 * the whole collection.
 */
function expectIndexed(sent: Parameters<MemoryDataSource["query"]>[]) {
  for (const [table, filters, options] of sent) {
    expect(options?.limit).toBeGreaterThan(0);
    const [order] = options?.orderBy ?? [];
    const same = filters.filter((f) => f.field !== order?.field);
    const index = named(table, [
      ...same.map((f) =>
        f.op === "array-contains"
          ? `${f.field} CONTAINS`
          : `${f.field} ASCENDING`,
      ),
      `${order?.field} ${order?.direction === "desc" ? "DESCENDING" : "ASCENDING"}`,
    ]);
    expect(have).toContain(index);
  }
}

describe("fetchMatchList", () => {
  it("lists the soonest fixtures first", async () => {
    const rows = await fetchMatchList(
      client(fixtures),
      { status: "scheduled", limit: 6 },
      NOW,
    );
    expect(ids(rows)).toEqual([
      "sched-11",
      "sched-12",
      "sched-13",
      "sched-14",
      "sched-15",
      "sched-16",
    ]);
  });

  it("leaves out fixtures that were due long ago and never started", async () => {
    const rows = await fetchMatchList(
      client([
        match("stale", "scheduled", "2026-10-01T10:00:00.000Z"),
        match("due-now", "scheduled", "2026-11-10T07:30:00.000Z"),
        ...fixtures,
      ]),
      { status: "scheduled", limit: 2 },
      NOW,
    );
    expect(ids(rows)).toEqual(["due-now", "sched-11"]);
  });

  it("keeps live matches and recent results in All however many fixtures there are", async () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      match(`f-${i}`, "scheduled", new Date(NOW.getTime() + (i + 1) * 3.6e6).toISOString()),
    );
    const rows = await fetchMatchList(
      client([
        ...many,
        match("live-1", "live", "2026-11-10T06:00:00.000Z"),
        match("done-1", "completed", "2026-11-09T10:00:00.000Z"),
        match("rained-off", "abandoned", "2026-11-08T10:00:00.000Z"),
      ]),
      {},
      NOW,
    );
    const listed = ids(rows);
    expect(listed).toEqual(
      expect.arrayContaining(["live-1", "done-1", "rained-off", "f-0"]),
    );
    expect(listed.length).toBeLessThanOrEqual(50 + 1);
  });

  it("lists results latest first", async () => {
    const rows = await fetchMatchList(
      client([
        match("older", "completed", "2026-11-01T10:00:00.000Z"),
        match("newer", "completed", "2026-11-09T10:00:00.000Z"),
      ]),
      { status: "completed" },
      NOW,
    );
    expect(ids(rows)).toEqual(["newer", "older"]);
  });

  it("lists abandoned and cancelled matches among the finished ones", async () => {
    const rows = await fetchMatchList(
      client([
        match("won", "completed", "2026-11-01T10:00:00.000Z"),
        match("rain", "abandoned", "2026-11-02T10:00:00.000Z"),
        match("off", "cancelled", "2026-11-03T10:00:00.000Z"),
        match("on", "live", "2026-11-10T07:00:00.000Z"),
        ...fixtures,
      ]),
      { status: "finished" },
      NOW,
    );
    expect(ids(rows).sort()).toEqual(["off", "rain", "won"]);
  });
});

describe("fetchMyMatches", () => {
  const ME = "me";
  const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}T10:00:00.000Z`;
  /** Someone else's match of two other teams, but for `fields`. */
  const of = (id: string, status: string, at: string, fields: object = {}): Doc => ({
    ...match(id, status, at),
    created_by: "other",
    match_admins: ["other"],
    ...fields,
  });
  const mine = async (matches: Doc[], more: Record<string, Doc[]> = {}, limit?: number) => {
    const ds = new MemoryDataSource({ matches, ...more });
    const db = serverClientFor({ ds, db: null, getUser: async () => null });
    return ids(await fetchMyMatches(db, ME, limit, NOW));
  };

  it("lists the matches they made, score, play in and played in, once each", async () => {
    const listed = await mine(
      [
        of("made", "completed", day(1), { created_by: ME }),
        of("made-and-scored", "live", day(10), { created_by: ME, match_admins: [ME] }),
        of("co-scored", "completed", day(2), { match_admins: ["other", ME] }),
        of("my-team-home", "scheduled", day(12), { team1_id: "MINE" }),
        of("my-team-away", "completed", day(3), { team2_id: "MINE", match_admins: [ME] }),
        of("team-i-left", "completed", day(4)),
        of("nobody-i-know", "live", day(10)),
        of("nobody-i-know-2", "completed", day(9)),
      ],
      {
        team_players: [
          { id: "tp1", team_id: "MINE", user_id: ME },
          { id: "tp2", team_id: "A", user_id: "other" },
        ],
        player_matches: [
          { id: "p1", user_id: ME, match_id: "team-i-left", match_date: day(4) },
          { id: "p2", user_id: ME, match_id: "my-team-away", match_date: day(3) },
          { id: "p3", user_id: ME, match_id: "deleted", match_date: day(3) },
          { id: "p4", user_id: "other", match_id: "nobody-i-know-2", match_date: day(9) },
        ],
      },
    );
    expect([...listed].sort()).toEqual([
      "co-scored",
      "made",
      "made-and-scored",
      "my-team-away",
      "my-team-home",
      "team-i-left",
    ]);
  });

  it("keeps today's match and the results however many fixtures they made", async () => {
    const own = { created_by: ME };
    const listed = await mine(
      [
        ...Array.from({ length: 60 }, (_, i) =>
          of(`f-${i}`, "scheduled", new Date(NOW.getTime() + (i + 25) * 3.6e6).toISOString(), own),
        ),
        of("on", "live", day(10), own),
        // Started ahead of its time: live all the same.
        of("on-early", "live", day(25), own),
        of("won", "completed", day(9), own),
        of("rained-off", "abandoned", day(8), own),
        of("never-started", "scheduled", day(1), own),
      ],
      {},
      10,
    );
    expect(listed).toEqual(
      expect.arrayContaining(["on", "on-early", "won", "rained-off", "f-0"]),
    );
    expect(listed).not.toContain("f-30");
  });

  it("puts fixtures soonest first and results latest first", async () => {
    const own = { created_by: ME };
    const listed = await mine([
      of("next-week", "scheduled", day(17), own),
      of("tomorrow", "scheduled", day(11), own),
      of("older", "completed", day(1), own),
      of("newer", "completed", day(5), own),
    ]);
    const at = (id: string) => listed.indexOf(id);
    expect(at("tomorrow")).toBeLessThan(at("next-week"));
    expect(at("newer")).toBeLessThan(at("older"));
  });

  it("leaves out fixtures that never started, and keeps the order around them", async () => {
    const own = { created_by: ME };
    const listed = await mine([
      of("stale", "scheduled", day(2), own),
      of("stale-2", "scheduled", day(6), own),
      of("due-now", "scheduled", "2026-11-10T07:30:00.000Z", own),
      of("next-week", "scheduled", day(17), own),
      of("tomorrow", "scheduled", day(11), own),
      of("won", "completed", day(5), own),
      of("lost", "completed", day(1), own),
    ]);
    expect(listed).toEqual(["due-now", "tomorrow", "next-week", "won", "lost"]);
  });

  it("keeps a match called off or played days before its date", async () => {
    const scored = { match_admins: ["other", ME] };
    const listed = await mine([
      of("called-off", "abandoned", day(21), scored),
      of("played-early", "completed", day(22), scored),
    ]);
    expect(listed).toEqual(["played-early", "called-off"]);
  });

  it("keeps the squads joined last when there are more than one query can name", async () => {
    const squads = Array.from({ length: 35 }, (_, i) => ({
      id: `tp-${i}`,
      team_id: `T${i}`,
      user_id: ME,
      created_at: new Date(NOW.getTime() - i * 3.6e6).toISOString(),
    }));
    const listed = await mine(
      [
        of("newest-team", "live", day(10), { team1_id: "T0" }),
        of("oldest-team", "live", day(10), { team1_id: "T34" }),
      ],
      // As stored: by id, not by date.
      { team_players: squads.reverse() },
    );
    expect(listed).toEqual(["newest-team"]);
  });

  it("is empty for someone with none", async () => {
    expect(await mine([of("x", "live", day(10))])).toEqual([]);
  });

  it("says that a read failed, rather than that there are none", async () => {
    const ds = new MemoryDataSource({ matches: [] });
    ds.query = async () => {
      throw new Error("14 UNAVAILABLE");
    };
    const db = serverClientFor({ ds, db: null, getUser: async () => null });
    await expect(fetchMyMatches(db, ME, 50, NOW)).rejects.toThrow("UNAVAILABLE");
  });

  it("asks Firestore for each list in order and no longer than it is, with an index for each", async () => {
    const ds = new MemoryDataSource({
      matches: [],
      team_players: [{ id: "tp", team_id: "MINE", user_id: ME }],
      player_matches: [],
    });
    const query = vi.spyOn(ds, "query");
    const db = serverClientFor({ ds, db: null, getUser: async () => null });
    await fetchMyMatches(db, ME, 20, NOW);
    const sent = query.mock.calls.filter(([table]) => table !== "team_players");
    // 3 for each of 4 ways, 3 called off, 1 of figures.
    expect(sent).toHaveLength(16);
    for (const [, , options] of sent) expect(options?.limit).toBe(20);
    expectIndexed(sent);
  });
});

/** All parts of a list one after the other, and what each cost. */
async function parts(
  matches: Doc[],
  more: Record<string, Doc[]>,
  load: (
    db: ReturnType<typeof serverClientFor>,
    place: Place | null,
  ) => Promise<{ matches: unknown[]; next: Place | null }>,
) {
  const ds = new MemoryDataSource({ matches, ...more });
  const sent = vi.spyOn(ds, "query");
  const db = serverClientFor({ ds, db: null, getUser: async () => null });
  const lists: string[][] = [];
  const reads: number[] = [];
  let place: Place | null = null;
  do {
    const before = ds.billedReads;
    const part = await load(db, place);
    lists.push(ids(part.matches));
    reads.push(ds.billedReads - before);
    place = part.next;
  } while (place && lists.length < 30);
  expectIndexed(sent.mock.calls);
  return { lists, reads, all: [...new Set(lists.flat())] };
}

const hoursOn = (n: number) => new Date(NOW.getTime() + n * 3.6e6).toISOString();

describe("a list in parts", () => {
  it("shows every result, latest first, though a whole club day began at one minute", async () => {
    const results = Array.from({ length: 65 }, (_, i) =>
      match(
        `r-${String(i).padStart(2, "0")}`,
        i % 7 ? "completed" : "abandoned",
        // 30 of them on one morning.
        hoursOn(i < 10 ? -i - 1 : i < 40 ? -20 : -i),
      ),
    );
    const { lists, reads, all } = await parts(
      [...results, ...fixtures, match("on", "live", hoursOn(-1))],
      {},
      (db, place) => fetchMatchPart(db, "finished", place, 20, NOW),
    );
    expect(lists[0]).toHaveLength(20);
    expect([...all].sort()).toEqual(ids(results));
    const at = new Map(results.map((m) => [m.id, String(m.scheduled_at)]));
    const times = all.map((id) => at.get(id)!);
    expect(times).toEqual([...times].sort().reverse());
    // The first costs what it shows; a later one also what it shows again.
    expect(reads[0]).toBe(20);
    expect(reads.reduce((a, b) => a + b)).toBeLessThanOrEqual(65 + 30 + 20);
  });

  it("goes on with the fixtures, soonest first, from a day ago", async () => {
    const { lists } = await parts(
      [
        match("stale", "scheduled", hoursOn(-30)),
        match("due", "scheduled", hoursOn(-2)),
        ...fixtures,
      ],
      {},
      (db, place) => fetchMatchPart(db, "scheduled", place, 4, NOW),
    );
    expect([...new Set(lists.flat())]).toEqual(["due", ...ids(fixtures)]);
    expect(lists[0]).toEqual(["due", "sched-11", "sched-12", "sched-13"]);
  });
});

describe("my matches in parts", () => {
  const ME = "me";
  const who = { id: ME, teamIds: ["MINE", "MINE-2"] };
  const of = (id: string, status: string, at: string, fields: object = {}): Doc => ({
    ...match(id, status, at),
    created_by: "other",
    match_admins: ["other"],
    ...fields,
  });
  /** The ways a match is mine, one after the other. */
  const HOW = [
    { match_admins: ["other", ME] },
    { created_by: ME },
    { team1_id: "MINE" },
    { team2_id: "MINE-2", match_admins: [ME] },
    {},
  ];

  it("shows all that is over, each way it is mine, and leaves no gap between the parts", async () => {
    // Many they scored, few they played, some only their figures tell of;
    // and fixtures in between that never started.
    const past = Array.from({ length: 90 }, (_, i) =>
      of(
        `p-${String(i).padStart(2, "0")}`,
        i % 9 === 4 ? "scheduled" : i % 11 === 5 ? "cancelled" : "completed",
        hoursOn(-5 * i - 1),
        HOW[i % 13 === 0 ? 4 : i % 10 === 0 ? 2 : i % 6 === 0 ? 1 : i % 5 === 0 ? 3 : 0],
      ),
    );
    const figures = past
      .filter((m) => m.team1_id === "A" && m.created_by === "other" && !(m.match_admins as string[]).includes(ME))
      .map((m) => ({ id: `f-${m.id}`, user_id: ME, match_id: m.id, match_date: m.scheduled_at }));
    const { lists, all } = await parts(
      [
        ...past,
        of("called-off", "cancelled", hoursOn(300), HOW[0]),
        of("not-mine", "completed", hoursOn(-3)),
        of("on", "live", hoursOn(-1), HOW[0]),
        of("ahead", "scheduled", hoursOn(40), HOW[0]),
      ],
      { player_matches: figures },
      (db, place) => fetchMyMatchPart(db, who, "finished", place, 20, NOW),
    );
    expect(figures.length).toBeGreaterThan(5);
    expect(lists.length).toBeGreaterThan(2);
    // In one order from the first part to the last: nothing slips in later.
    expect(all).toEqual(["called-off", ...ids(past.filter((m) => m.status !== "scheduled"))]);
  });

  it("begins their fixtures with those they score that never started", async () => {
    const { lists } = await parts(
      [
        of("long-ago", "scheduled", hoursOn(-900), HOW[0]),
        of("last-week", "scheduled", hoursOn(-170), HOW[3]),
        // Theirs to play, not theirs to start.
        of("last-week-team", "scheduled", hoursOn(-170), HOW[2]),
        of("today", "scheduled", hoursOn(-1), HOW[2]),
        of("both", "scheduled", hoursOn(20), { ...HOW[0], team1_id: "MINE", team2_id: "MINE-2" }),
        ...Array.from({ length: 6 }, (_, i) => of(`n-${i}`, "scheduled", hoursOn(30 + i), HOW[i % 2 ? 0 : 2])),
        of("over", "completed", hoursOn(-3), HOW[0]),
      ],
      {},
      (db, place) => fetchMyMatchPart(db, who, "scheduled", place, 3, NOW),
    );
    expect([...new Set(lists.flat())]).toEqual([
      "long-ago", "last-week", "today", "both", "n-0", "n-1", "n-2", "n-3", "n-4", "n-5",
    ]);
    expect(lists.length).toBeGreaterThan(1);
  });

  it("has last weekend's among them, though a season before it never started either", async () => {
    const season = Array.from({ length: 30 }, (_, i) => of(`week-${i}`, "scheduled", hoursOn(-30 - 7 * 24 * i), HOW[0]));
    const { lists, reads } = await parts(season, {}, (db, place) => fetchMyMatchPart(db, { id: ME, teamIds: [] }, "scheduled", place, 20, NOW));
    expect(lists).toEqual([ids(season).reverse()]);
    // One more to ask for what is still to come.
    expect(reads).toEqual([31]);
  });

  it("costs somebody with nothing a read for each question", async () => {
    const empty = { matches: [], player_matches: [] };
    const next = await parts([], empty, (db) => fetchMyMatchPart(db, { id: ME, teamIds: [] }, "scheduled", null, 20, NOW));
    expect(next).toMatchObject({ lists: [[]], reads: [2] });
    const over = await parts([], empty, (db) => fetchMyMatchPart(db, { id: ME, teamIds: [] }, "finished", null, 20, NOW));
    expect(over).toMatchObject({ lists: [[]], reads: [6] });
  });
});

describe("single questions", () => {
  const side = (matches: Doc[], more: Record<string, Doc[]> = {}) => {
    const ds = new MemoryDataSource({ matches, ...more });
    return { ds, sent: vi.spyOn(ds, "query"), db: serverClientFor({ ds, db: null, getUser: async () => null }) };
  };

  it("reads one match for one read, with both sides, and says when it is gone", async () => {
    const { ds, db } = side([match("m", "completed", NOW.toISOString()), ...fixtures]);
    expect(await fetchListMatch(db, "m")).toMatchObject({ id: "m", status: "completed", team1: { name: "A" }, team2: { name: "B" } });
    expect(ds.billedReads).toBe(1);
    expect(await fetchListMatch(db, "gone")).toBeNull();
  });

  it("finds matches by a word of their title among all of them, latest first", async () => {
    const titled = (id: string, title: string, at: string) => {
      const doc = { ...match(id, "completed", at), title };
      return { ...doc, ...searchFieldsOf("matches", doc) } as Doc;
    };
    const { db, ds, sent } = side([
      titled("old", "Riverside vs Hill", "2019-05-04T10:00:00.000Z"),
      titled("new", "Hill vs Riverside", "2026-05-04T10:00:00.000Z"),
      titled("other", "Lake vs Hill", "2026-06-04T10:00:00.000Z"),
    ]);
    const found = await searchMatchList(db, "river", 10);
    expect(ids(found)).toEqual(["new", "old"]);
    expect(found[0]).toMatchObject({ team1: { name: "A" } });
    expect(ds.billedReads).toBe(2);
    expectIndexed(sent.mock.calls);
    ds.query = async () => { throw new Error("14 UNAVAILABLE"); };
    await expect(searchMatchList(db, "river", 10)).rejects.toThrow("UNAVAILABLE");
  });

  it("reads the latest results of some teams, at home and away", async () => {
    const played = (id: string, at: string, sides: object, status = "completed") => ({ ...match(id, status, at), ...sides });
    const { db, sent } = side([
      played("home", hoursOn(-5), { team1_id: "T1" }),
      played("away", hoursOn(-4), { team2_id: "T2" }),
      played("each-other", hoursOn(-9), { team1_id: "T1", team2_id: "T2" }),
      played("never-started", hoursOn(-2), { team1_id: "T1" }, "scheduled"),
      played("next", hoursOn(9), { team1_id: "T1" }, "scheduled"),
      played("others", hoursOn(-1), {}),
    ]);
    expect(ids(await fetchTeamResults(db, ["T1", "T2"], 4, NOW))).toEqual(["away", "home", "each-other"]);
    expectIndexed(sent.mock.calls);
    expect(await fetchTeamResults(db, [], 4, NOW)).toEqual([]);
  });

  it("knows whose squads somebody is in", async () => {
    const { db } = side([], { team_players: [{ id: "a", team_id: "T1", user_id: "me" }, { id: "b", team_id: "T2", user_id: "other" }] });
    expect(await fetchMyTeamIds(db, "me")).toEqual(["T1"]);
  });
});
