// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const { state, account, revoke, remove } = vi.hoisted(() => ({
  state: { ds: null as unknown, me: null as string | null, storageFails: false },
  account: vi.fn<(uid: string, patch: object) => Promise<unknown>>(),
  revoke: vi.fn<(uid: string) => Promise<void>>(),
  remove: vi.fn<(folder: string, paths: string[]) => void>(),
}));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/admin", () => ({
  getAdminAuth: () => ({ updateUser: account, revokeRefreshTokens: revoke, getUser: async () => ({ disabled: false }) }),
}));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () => (state.me ? ({ id: state.me, email: null, phone: null, user_metadata: {} } as never) : null),
        storage: {
          from: (folder: string) => ({
            remove: async (paths: string[]) => {
              remove(folder, paths);
              return { data: [], error: state.storageFails ? { message: "no" } : null };
            },
          }),
        } as never,
      }),
  };
});

import { AUCTION_LIVE, AUCTION_LOTS, AUCTION_POOL, AUCTION_RESULTS, AUCTIONS, type ResultsDoc } from "~/lib/auction/types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { UID, WHO, wholeAccount } from "~/lib/firebase/rpc/__fixtures__/whole-account";
import { MODERATORS, REPORTS, addReport, type ReportDoc } from "~/lib/reports/store";
import type { ReportAct, ReportKind } from "~/lib/reports/words";
import { actOnReport, readReports, reportsWaiting } from "./actions";

const fileUrl = (path: string) => `https://files.example/v0/b/x/o/${encodeURIComponent(path)}?alt=media&token=t`;

let ds: MemoryDataSource;
const doc = async (table: string, id: string) => (await ds.getById(table, id))!;
const reportOf = async (id: string) => (await doc(REPORTS, id)) as unknown as ReportDoc;

async function reported(kind: ReportKind, id: string, maker: string | null, by: string | null = "asha", at = "2026-12-24T09:00:00Z") {
  await addReport(ds, { kind, id, name: `${id} then`, maker, by, why: "rude" }, new Date(at));
}
const shown = async (id: string) => {
  const { data } = await readReports();
  return [...data!.open, ...data!.closed].find((r) => r.id === id)!;
};

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  remove.mockReset();
  revoke.mockReset().mockResolvedValue(undefined);
  account.mockReset().mockResolvedValue({});
  Object.assign(state, { me: "mod", storageFails: false });
  ds = new MemoryDataSource({
    [MODERATORS]: [{ id: "mod" }, { id: "mod2" }],
    users: [
      { id: "asha", full_name: "Asha Menon" },
      { id: "mod", full_name: "Mira Das" },
      { id: "mod2", full_name: "Noel Dias" },
      { id: "maker", full_name: "Rude Name", username: "rude_name", location: "Rude Town", avatar_url: fileUrl("user-avatars/maker/1.jpg"), avatar_source: "upload" },
      { id: "guest", full_name: "Guest Player", username: "guest_player", is_placeholder: true, avatar_url: null },
    ],
    usernames: [{ id: "rude_name", user_id: "maker" }],
    teams: [
      { id: "t1", name: "Rude XI", short_name: "RUDE", description: "Rude words", created_by: "maker", logo_url: fileUrl("team-logos/t1/logo-1.png") },
      { id: "t2", name: "Mira's team", created_by: "mod", logo_url: null },
      { id: "t3", name: "Noel's team", created_by: "mod2", logo_url: null },
    ],
    clubs: [{ id: "c1", name: "Rude Club", description: "x", website_url: "https://x.example", owner_id: "maker", logo_url: fileUrl("club-assets/c1/logo-1.png"), banner_url: fileUrl("club-assets/other/banner-1.png") }],
    tournaments: [{ id: "cup", name: "Rude Cup", description: "x", rules: "x", created_by: "maker" }],
    matches: [{ id: "m1", title: "Rude match", venue: "Rude ground", umpire1_name: "Rude", created_by: "maker", team1_id: "t1", team2_id: "t2", status: "completed" }],
  });
  state.ds = ds;
});

describe("whoever is not a moderator", () => {
  it.each([["asha"], [null]])("learns nothing about reports (%s)", async (me) => {
    await reported("team", "t1", "maker");
    const before = JSON.stringify([ds.all(REPORTS), ds.all("teams")]);
    state.me = me;
    ds.readsByTable = {};
    expect(await reportsWaiting()).toEqual({ data: null, error: null });
    expect(await readReports()).toEqual({ data: null, error: null });
    // The same words for a report there is and one there is not.
    const there = await actOnReport("team_t1", "name");
    expect(there.data).toBeNull();
    expect(await actOnReport("team_made-up", "name")).toEqual(there);
    expect(await actOnReport("../moderators/asha", "name")).toEqual(there);
    expect(ds.readsByTable[REPORTS]).toBeUndefined();
    expect(JSON.stringify([ds.all(REPORTS), ds.all("teams")])).toBe(before);
    // One look-up says that they are none; nobody signed in costs none.
    expect(ds.readsByTable[MODERATORS] ?? 0).toBe(me ? 5 : 0);
  });

  it("nor is one whose right was taken back, from the next tap on", async () => {
    await reported("team", "t1", "maker");
    expect((await readReports()).data!.open).toHaveLength(1);
    await ds.delete(MODERATORS, "mod");
    expect((await actOnReport("team_t1", "name")).data).toBeNull();
    expect((await doc("teams", "t1")).name).toBe("Rude XI");
  });
});

describe("reading the reports", () => {
  it("says that it did not work, which is not the same as none", async () => {
    vi.spyOn(ds, "count").mockRejectedValue(new Error("unavailable"));
    vi.spyOn(ds, "query").mockRejectedValue(new Error("unavailable"));
    expect(await reportsWaiting()).toEqual({ data: null, error: "Could not load the reports." });
    expect(await readReports()).toEqual({ data: null, error: "Could not load the reports." });
  });

  it("shows what it is, why, what was typed and how often, and never who reported it", async () => {
    await reported("team", "t1", "maker");
    await reported("team", "t1", "maker", null, "2026-12-24T10:00:00Z");
    await reported("player", "maker", "maker", "asha", "2026-12-24T09:30:00Z");
    expect((await reportsWaiting()).data).toBe(2);
    const { data } = await readReports();
    expect(data!.open.map((r) => r.id)).toEqual(["team_t1", "player_maker"]);
    expect(data!.open[0]).toMatchObject({
      kind: "team",
      path: "/teams/t1",
      name: "t1 then",
      nameNow: "Rude XI",
      picture: fileUrl("team-logos/t1/logo-1.png"),
      times: 2,
      // The newest first.
      said: [
        { why: "rude", text: null },
        { why: "rude", text: null },
      ],
      open: true,
      done: [],
      can: ["picture", "name", "account", "fine"],
      // Whose account would be blocked: they may not be the one who put it up.
      maker: "Rude Name",
    });
    // A player is their own.
    expect(data!.open[1]!.maker).toBeNull();
    expect(JSON.stringify(data)).not.toMatch(/asha|Asha/);
  });

  it("offers only what can be done", async () => {
    await reported("match", "m1", "maker");
    await reported("player", "guest", "guest");
    await reported("team", "gone", "maker");
    expect((await shown("match_m1")).can).toEqual(["name", "account", "fine"]);
    // Nobody signs in as them.
    expect((await shown("player_guest")).can).toEqual(["name", "fine"]);
    // Whoever made it has deleted their account since.
    await ds.insert("users", [{ id: "left", full_name: "Former player", is_former: true }]);
    await ds.update("teams", "t2", { created_by: "left" });
    await reported("team", "t2", "left");
    expect(await shown("team_t2")).toMatchObject({ can: ["name", "fine"], maker: null });
    expect(await shown("team_gone")).toMatchObject({ nameNow: null, can: ["fine"], maker: null });
  });
});

describe("taking the picture off", () => {
  it("clears it and deletes the file, and never one from another folder", async () => {
    await reported("player", "maker", "maker");
    await reported("team", "t1", "maker");
    await reported("club", "c1", "maker");
    for (const id of ["player_maker", "team_t1", "club_c1"]) {
      expect((await actOnReport(id, "picture")).error).toBeNull();
    }
    expect(await doc("users", "maker")).toMatchObject({ avatar_url: null, avatar_source: "none", full_name: "Rude Name" });
    expect(account).toHaveBeenCalledWith("maker", { photoURL: null });
    expect(await doc("teams", "t1")).toMatchObject({ logo_url: null, name: "Rude XI" });
    expect(await doc("clubs", "c1")).toMatchObject({ logo_url: null, banner_url: null });
    expect(remove.mock.calls).toEqual([
      ["user-avatars", ["maker/1.jpg"]],
      ["team-logos", ["t1/logo-1.png"]],
      ["club-assets", ["c1/logo-1.png"]],
    ]);
  });

  it("answers how the report stands now, with what else can be done", async () => {
    await reported("team", "t1", "maker");
    const { data } = await actOnReport("team_t1", "picture");
    expect(data).toMatchObject({ open: false, picture: null, done: [{ what: "picture", by: "Mira Das" }], can: ["name", "account"] });
    expect((await reportsWaiting()).data).toBe(0);
    expect((await reportOf("team_t1")).done).toMatchObject([{ what: "picture", by: "mod" }]);
  });

  it("stays open when the file could not be deleted: it can still be seen", async () => {
    state.storageFails = true;
    await reported("team", "t1", "maker");
    expect((await actOnReport("team_t1", "picture")).error).toMatch(/try again/i);
    expect((await reportOf("team_t1")).open_at).not.toBeNull();
    state.storageFails = false;
  });
});

describe("taking the name off", () => {
  it("writes \"Name removed\" and clears what was typed about it", async () => {
    for (const [kind, id] of [["player", "maker"], ["team", "t1"], ["club", "c1"], ["tournament", "cup"], ["match", "m1"]] as const) {
      await reported(kind, id, "maker");
      expect(await actOnReport(`${kind}_${id}`, "name")).toMatchObject({ error: null, data: { nameNow: "Name removed" } });
    }
    expect(await doc("users", "maker")).toMatchObject({ full_name: "Name removed", username: "name_removed", location: null });
    expect(await ds.getById("usernames", "rude_name")).toBeNull();
    expect(await doc("teams", "t1")).toMatchObject({ name: "Name removed", short_name: null, description: null });
    expect(await doc("clubs", "c1")).toMatchObject({ name: "Name removed", description: null, website_url: null });
    expect(await doc("tournaments", "cup")).toMatchObject({ name: "Name removed", description: null, rules: null });
    expect(await doc("matches", "m1")).toMatchObject({ title: "Name removed", venue: null, umpire1_name: null });
    // Searches find them by it no more.
    expect(JSON.stringify([ds.all("users")[3], ds.all("teams")[0], ds.all("clubs")[0]])).not.toMatch(/rude/i);
  });

  it("takes it out of auctions too, where they stay: bought for what they were, and an owner", async () => {
    state.ds = ds = (await wholeAccount()).raw;
    // They read the reports themselves in there.
    await ds.delete(MODERATORS, UID);
    await ds.insert(MODERATORS, [{ id: "mod" }]);
    const sales = () => (ds.all(AUCTION_RESULTS)[0] as unknown as ResultsDoc).sales;
    const before = sales();
    await reported("player", UID, UID);
    expect((await actOnReport(`player_${UID}`, "name")).error).toBeNull();
    const auctions = [AUCTIONS, AUCTION_POOL, AUCTION_RESULTS, AUCTION_LIVE, AUCTION_LOTS].flatMap((table) => ds.all(table));
    expect(JSON.stringify(auctions)).not.toMatch(new RegExp(`${WHO.name}|${WHO.handle}`));
    expect(sales()).toEqual(before.map((sale) => (sale.player_id === UID ? { ...sale, name: "Name removed" } : sale)));
    expect(ds.all(AUCTIONS)[0]).toMatchObject({ owner_ids: expect.arrayContaining([UID]) });
    expect(ds.all(AUCTION_POOL)[0]).toMatchObject({ players: expect.arrayContaining([expect.objectContaining({ id: UID, name: "Name removed", role: "all_rounder" })]) });
  });

  it("can be done again when it got half way", async () => {
    await reported("player", "maker", "maker");
    const getById = ds.getById.bind(ds);
    const down = vi.spyOn(ds, "getById").mockImplementation(async (table, id) => {
      if (table === "usernames") throw new Error("unavailable");
      return getById(table, id);
    });
    expect((await actOnReport("player_maker", "name")).error).toMatch(/try again/i);
    down.mockRestore();
    expect(await actOnReport("player_maker", "name")).toMatchObject({ error: null, data: { open: false } });
    expect(await doc("users", "maker")).toMatchObject({ full_name: "Name removed", username: "name_removed" });
  });
});

describe("blocking the account", () => {
  it("shuts the account out: no sign-in, no session, no messages to its phones", async () => {
    await ds.insert("push_subscriptions", [{ id: "d1", user_id: "maker" }, { id: "d2", user_id: "asha" }]);
    await reported("team", "t1", "maker");
    const { data } = await actOnReport("team_t1", "account");
    expect(account).toHaveBeenCalledWith("maker", { disabled: true });
    expect(revoke).toHaveBeenCalledWith("maker");
    expect(ds.all("push_subscriptions").map((d) => d.id)).toEqual(["d2"]);
    expect(data!.can).toEqual(["picture", "name"]);
  });

  it("is done when they deleted it meanwhile", async () => {
    account.mockRejectedValue(Object.assign(new Error("no user"), { code: "auth/user-not-found" }));
    await reported("team", "t1", "maker");
    expect((await actOnReport("team_t1", "account")).error).toBeNull();
    expect((await reportOf("team_t1")).open_at).toBeNull();
  });

  it("says so when Firebase does not answer, and the report stays open", async () => {
    account.mockRejectedValue(new Error("unavailable"));
    await reported("team", "t1", "maker");
    expect(await actOnReport("team_t1", "account")).toEqual({ data: null, error: "That did not work. Please try again." });
    expect(await reportOf("team_t1")).toMatchObject({ done: [], closed_at: null });
  });
});

describe("one's own, and another moderator's", () => {
  const ACTS: ReportAct[] = ["picture", "name", "account"];

  it("is never changed from here", async () => {
    await reported("player", "mod", "mod");
    await reported("team", "t2", "mod");
    await reported("player", "mod2", "mod2");
    await reported("team", "t3", "mod2");
    const before = JSON.stringify([ds.all("users"), ds.all("teams")]);
    for (const id of ["player_mod", "team_t2", "player_mod2", "team_t3"]) {
      for (const act of ACTS) expect((await actOnReport(id, act)).error).toMatch(/moderator/);
    }
    expect(JSON.stringify([ds.all("users"), ds.all("teams")])).toBe(before);
    expect(account).not.toHaveBeenCalled();
    expect((await shown("team_t2")).can).toEqual([]);
    expect((await shown("team_t3")).can).toEqual(["fine"]);
  });

  it("goes by who made it now, not by what the report says", async () => {
    await reported("team", "t1", "maker");
    await ds.update("teams", "t1", { created_by: "mod2" });
    expect((await actOnReport("team_t1", "account")).error).toMatch(/moderator/);
    expect(account).not.toHaveBeenCalled();
  });

  it("is closed by another moderator, or by oneself when there is no other", async () => {
    await reported("team", "t2", "mod");
    expect((await actOnReport("team_t2", "fine")).error).toMatch(/another moderator/i);
    await ds.delete(MODERATORS, "mod2");
    expect((await shown("team_t2")).can).toEqual(["fine"]);
    expect((await actOnReport("team_t2", "fine")).error).toBeNull();
    expect((await reportOf("team_t2")).open_at).toBeNull();
  });
});

describe("what is asked of it", () => {
  it("is one of the four, of a report there is", async () => {
    await reported("team", "t1", "maker");
    for (const [id, act] of [["team_t1", "delete"], ["team_t1", "constructor"], ["team_nope", "fine"], ["a/b", "fine"], [7, "fine"]] as [string, string][]) {
      expect((await actOnReport(id, act)).data).toBeNull();
    }
    expect((await reportOf("team_t1")).done).toEqual([]);
    expect((await actOnReport("team_t1", "fine")).data).toMatchObject({ open: false, nameNow: "Rude XI", done: [{ what: "fine" }] });
    expect(await doc("teams", "t1")).toMatchObject({ name: "Rude XI" });
  });
});
