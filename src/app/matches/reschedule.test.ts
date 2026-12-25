import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
vi.mock("~/lib/firebase/live-sync", () => ({ refreshLiveState: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { refreshLiveState } from "~/lib/firebase/live-sync";
import { revalidatePath } from "next/cache";
import { invalidateMatchCache } from "~/lib/match-cache";
import { serializableFirestore } from "~/test/serializable-firestore";
import { rescheduleMatch, rescheduleMatches } from "./reschedule";

let ds: MemoryDataSource;

function signIn(id: string) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  ds = new MemoryDataSource({
    users: [{ id: "owner" }, { id: "co" }, { id: "stranger" }],
    matches: [
      {
        id: "m1",
        status: "scheduled",
        created_by: "owner",
        match_admins: ["owner", "co"],
        scheduled_at: "2026-11-01T04:30:00.000Z",
        venue: "Oval",
      },
      { id: "m2", status: "live", created_by: "owner", match_admins: ["owner"] },
    ],
  });
});

const input = {
  scheduledAt: "2026-11-02T09:00:00.000Z",
  venue: "  Park ground ",
  umpire1Name: "Dar",
  umpire2Name: "",
};

describe("rescheduleMatch", () => {
  it("moves a scheduled match for its creator", async () => {
    signIn("owner");
    expect(await rescheduleMatch("m1", input)).toEqual({ error: null });
    expect(await ds.getById("matches", "m1")).toMatchObject({
      scheduled_at: "2026-11-02T09:00:00.000Z",
      venue: "Park ground",
      umpire1_name: "Dar",
      umpire2_name: null,
    });
    expect(refreshLiveState).toHaveBeenCalledWith(expect.anything(), "m1");
  });

  it("refuses co-scorers and strangers", async () => {
    for (const id of ["co", "stranger"]) {
      signIn(id);
      expect((await rescheduleMatch("m1", input)).error).toMatch(
        /can reschedule it/,
      );
    }
    expect(await ds.getById("matches", "m1")).toMatchObject({ venue: "Oval" });
  });

  it("refuses a match that has started", async () => {
    signIn("owner");
    expect(await rescheduleMatch("m2", input)).toEqual({
      error: "Only a match that has not started can be rescheduled",
    });
  });

  it("refuses a missing date", async () => {
    signIn("owner");
    expect(await rescheduleMatch("m1", { scheduledAt: "" })).toEqual({
      error: "Pick a date and time",
    });
  });

  it("refuses details that are not text, or too long, and keeps the old", async () => {
    signIn("owner");
    for (const bad of [
      { venue: { a: 1 } },
      { venue: ["x"] },
      { venue: "x".repeat(301) },
      { umpire1Name: { a: 1 } },
      { umpire2Name: 5 },
      { scheduledAt: { a: 1 } },
      { scheduledAt: 5 },
    ]) {
      expect(
        await rescheduleMatch("m1", { ...input, ...bad } as never),
        JSON.stringify(bad),
      ).toEqual({ error: expect.any(String) });
    }
    expect(await ds.getById("matches", "m1")).toMatchObject({
      venue: "Oval",
      scheduled_at: "2026-11-01T04:30:00.000Z",
    });
  });
});

describe("rescheduleMatches", () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 10, 2, hour)).toISOString();
  const cup = (id: string, more: object = {}) => ({ id, status: "scheduled", tournament_id: "cup", created_by: "co", match_admins: ["co"], scheduled_at: at(4), venue: "Mill Lane", ...more });
  const stored = async (id: string) => {
    const { scheduled_at, venue } = (await ds.getById("matches", id))!;
    return [scheduled_at, venue];
  };

  beforeEach(async () => {
    await ds.insert("tournaments", [{ id: "cup", created_by: "owner", club_id: null }, { id: "other", created_by: "stranger", club_id: null }]);
    await ds.insert("matches", [
      cup("a"), cup("b", { venue: "Mill Lane, pitch 2" }), cup("c", { venue: null }),
      cup("on", { status: "live" }), cup("done", { status: "completed" }), cup("theirs", { tournament_id: "other" }),
    ]);
  });

  it("moves those of the tournament that have not begun, and says how many", async () => {
    signIn("owner");
    const moves = ["a", "b", "on", "done", "theirs", "m1", "gone"].map((id) => ({ id, at: at(5) }));
    expect(await rescheduleMatches("cup", moves)).toEqual({ moved: 2, error: null });
    expect([await stored("a"), await stored("b")]).toEqual([[at(5), "Mill Lane"], [at(5), "Mill Lane, pitch 2"]]);
    for (const id of ["on", "done", "theirs"]) expect(await stored(id)).toEqual([at(4), "Mill Lane"]);
    expect((await stored("m1"))[1]).toBe("Oval");
    // Whoever has one of them open, or in a list, sees it.
    expect(vi.mocked(refreshLiveState).mock.calls.map(([, id]) => id).sort()).toEqual(["a", "b"]);
    expect(vi.mocked(invalidateMatchCache).mock.calls.flat().sort()).toEqual(["a", "b"]);
    expect(vi.mocked(revalidatePath).mock.calls.flat().sort()).toEqual(["/matches", "/matches/a", "/matches/b", "/tournaments/cup"]);
    // The answer was lost, and it is sent again.
    expect(await rescheduleMatches("cup", moves)).toEqual({ moved: 2, error: null });
    expect((await stored("a"))[0]).toBe(at(5));
  });

  it("says so when all of them have begun meanwhile", async () => {
    signIn("owner");
    expect(await rescheduleMatches("cup", ["on", "done"].map((id) => ({ id, at: at(5) })))).toEqual({ moved: 0, error: "These matches have begun already" });
  });

  it("gives a match its pitch, another one or none", async () => {
    signIn("owner");
    await rescheduleMatches("cup", [{ id: "a", at: at(5), pitch: 1 }, { id: "b", at: at(5), pitch: null }, { id: "c", at: at(5), pitch: 3 }]);
    expect([await stored("a"), await stored("b"), await stored("c")].map(([, venue]) => venue)).toEqual(["Mill Lane, pitch 1", "Mill Lane", "Pitch 3"]);
  });

  it("is for the tournament's organisers only", async () => {
    for (const id of ["co", "stranger"]) {
      signIn(id);
      expect(await rescheduleMatches("cup", [{ id: "a", at: at(5) }])).toEqual({ moved: 0, error: "Only the tournament's organisers can change its times" });
    }
    state.client = serverClientFor({ ds, db: null, getUser: async () => null });
    expect((await rescheduleMatches("cup", [{ id: "a", at: at(5) }])).error).toBe("You must be logged in");
    expect(await stored("a")).toEqual([at(4), "Mill Lane"]);
  });

  it("takes none that cannot be played", async () => {
    signIn("owner");
    const move = { id: "a", at: at(5) };
    for (const bad of [[], null, "a", [{ ...move, at: "" }], [{ ...move, at: "soon" }], [{ ...move, id: 5 }], [{ ...move, pitch: 9 }], [{ ...move, pitch: "2" }], Array.from({ length: 501 }, () => move)])
      expect(await rescheduleMatches("cup", bad as never), JSON.stringify(bad)?.slice(0, 80)).toEqual({ moved: 0, error: expect.any(String) });
    expect(await stored("a")).toEqual([at(4), "Mill Lane"]);
  });

  it("keeps the times of one organiser together when two move them at once", async () => {
    signIn("owner");
    const all = ["q1", "q2", "q3"].map((id) => cup(id));
    await ds.insert("matches", all);
    // Its transactions run one at a time, as Firestore's do.
    Object.assign(ds, { firestore: serializableFirestore(ds) });
    const update = ds.update.bind(ds);
    // One of the first one's takes long to be written.
    vi.spyOn(ds, "update").mockImplementation(async (table, id, patch) => {
      if (id === "q2" && patch.scheduled_at === at(6)) await new Promise((done) => setTimeout(done, 20));
      return update(table, id, patch);
    });
    const both = await Promise.all([6, 7].map((hour) => rescheduleMatches("cup", all.map(({ id }) => ({ id, at: at(hour) })))));
    expect(both).toEqual([{ moved: 3, error: null }, { moved: 3, error: null }]);
    const times = await Promise.all(all.map(async ({ id }) => (await stored(id))[0]));
    expect(new Set(times).size, times.join()).toBe(1);
  });

  it("moves a whole season, and says so when some of it did not go", async () => {
    signIn("owner");
    const all = Array.from({ length: 70 }, (_, i) => cup(`s${i}`));
    await ds.insert("matches", all);
    const moves = all.map(({ id }) => ({ id, at: at(6) }));
    expect(await rescheduleMatches("cup", moves)).toEqual({ moved: 70, error: null });
    const update = ds.update.bind(ds);
    vi.spyOn(ds, "update").mockImplementation((table, id, patch) => (id === "s69" ? Promise.reject(new Error("unavailable")) : update(table, id, patch)));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const again = await rescheduleMatches("cup", moves.map((m) => ({ ...m, at: at(7) })));
    expect(again).toEqual({ moved: 69, error: "Not all of them were moved. Please try again" });
  });
});
