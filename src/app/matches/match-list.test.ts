import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { fetchMatchList, fetchMyMatches } from "./match-list";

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
    // Neither MemoryDataSource nor the emulator misses an index: these are
    // the queries as sent, held against what is deployed.
    const { indexes } = JSON.parse(
      readFileSync(join(process.cwd(), "firestore.indexes.json"), "utf8"),
    ) as {
      indexes: {
        collectionGroup: string;
        fields: { fieldPath: string; order?: string; arrayConfig?: string }[];
      }[];
    };
    // The fields asked to equal something may stand in any order, before
    // the one the list is ordered by.
    const named = (table: string, fields: string[]) =>
      `${table}: ${[...fields.slice(0, -1).sort(), fields.at(-1)].join(", ")}`;
    const have = indexes.map((i) =>
      named(
        i.collectionGroup,
        i.fields.map((f) => `${f.fieldPath} ${f.order ?? f.arrayConfig}`),
      ),
    );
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
    for (const [table, filters, options] of sent) {
      expect(options?.limit).toBe(20);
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
  });
});
