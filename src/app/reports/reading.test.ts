// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const { state, account, revoke } = vi.hoisted(() => ({
  state: { ds: null as unknown, me: null as string | null, storage: null as unknown },
  account: vi.fn<(uid: string, patch: object) => Promise<unknown>>(),
  revoke: vi.fn<(uid: string) => Promise<void>>(),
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
        storage: state.storage as never,
      }),
  };
});

import { AUCTION_LIVE, AUCTION_LOTS, AUCTION_POOL, AUCTION_RESULTS, AUCTIONS, type ResultsDoc } from "~/lib/auction/types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { UID, WHO, wholeAccount } from "~/lib/firebase/rpc/__fixtures__/whole-account";
import type { ShownReport } from "~/lib/reports/moderate";
import { MODERATORS, REPORTS, addReport, keepPictures, type ReportDoc } from "~/lib/reports/store";
import type { ReportAct, ReportKind, ReportReason } from "~/lib/reports/words";
import { memoryStorage } from "~/test/memory-storage";
import { actOnReport, readReports, reportsWaiting, sendReport } from "./actions";

let ds: MemoryDataSource;
let its: ReturnType<typeof memoryStorage>;
const doc = async (table: string, id: string) => (await ds.getById(table, id))!;
const reportOf = async (id: string) => (await doc(REPORTS, id)) as unknown as ReportDoc;

async function reported(kind: ReportKind, id: string, maker: string | null, by: string | null = "asha", at = "2026-12-24T09:00:00Z", why: ReportReason = "rude") {
  await addReport(ds, { kind, id, name: `${id} then`, maker, by, why }, new Date(at));
}
const shown = async (id: string) => {
  const { data } = await readReports();
  return [...data!.open, ...data!.closed].find((r) => r.id === id)!;
};
const links = ({ covered }: ShownReport) => covered.map(({ link }) => link);

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  revoke.mockReset().mockResolvedValue(undefined);
  account.mockReset().mockResolvedValue({});
  its = memoryStorage();
  Object.assign(state, { me: "mod", storage: its.storage });
  ds = new MemoryDataSource({
    [MODERATORS]: [{ id: "mod" }, { id: "mod2" }],
    users: [
      { id: "asha", full_name: "Asha Menon" },
      { id: "mod", full_name: "Mira Das" },
      { id: "mod2", full_name: "Noel Dias" },
      { id: "maker", full_name: "Rude Name", username: "rude_name", location: "Rude Town", avatar_url: its.put("user-avatars/maker/1.jpg"), avatar_source: "upload" },
      { id: "guest", full_name: "Guest Player", username: "guest_player", is_placeholder: true, avatar_url: null },
    ],
    usernames: [{ id: "rude_name", user_id: "maker" }],
    teams: [
      { id: "t1", name: "Rude XI", short_name: "RUDE", description: "Rude words", created_by: "maker", logo_url: its.put("team-logos/t1/logo-1.png") },
      { id: "t2", name: "Mira's team", created_by: "mod", logo_url: null },
      { id: "t3", name: "Noel's team", created_by: "mod2", logo_url: null },
    ],
    clubs: [{ id: "c1", name: "Rude Club", description: "x", website_url: "https://x.example", owner_id: "maker", logo_url: its.put("club-assets/c1/logo-1.png"), banner_url: its.put("club-assets/other/banner-1.png") }],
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
      picture: (await doc("teams", "t1")).logo_url,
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

describe("how soon", () => {
  const after = (hours: number, since = "2026-12-24T09:00:00Z") => new Date(Date.parse(since) + hours * 60 * 60 * 1000).toISOString();
  const matches = async (...ids: string[]) => ds.insert("matches", ids.map((id) => ({ id, title: id, created_by: "maker" })));

  it.each([
    ["sexual", 2], ["child", 2], ["pretends", 2],
    ["rude", 36], ["about_me", 36], ["picture", 36],
    ["not_real", 168], ["other", 168],
  ] as const)("a report has to be dealt with goes by why (%s: %d hours)", async (why, hours) => {
    await reported("match", "m1", "maker", "asha", "2026-12-24T09:00:00Z", why);
    expect(await shown("match_m1")).toMatchObject({ hidden: null, due: after(hours) });
  });

  it("goes by the first report that nobody has answered", async () => {
    await reported("match", "m1", "maker", "asha", "2026-12-24T09:00:00Z", "rude");
    await reported("match", "m1", "maker", "mod2", "2026-12-24T20:00:00Z", "rude");
    await reported("match", "m1", "maker", null, "2026-12-24T21:00:00Z", "other");
    expect((await shown("match_m1")).due).toBe(after(36));
    await reported("match", "m1", "maker", "maker", "2026-12-24T22:00:00Z", "pretends");
    expect((await shown("match_m1")).due).toBe(after(2, "2026-12-24T22:00:00Z"));
    expect((await actOnReport("match_m1", "fine")).data!.due).toBeNull();
    await reported("match", "m1", "maker", null, "2099-01-01T09:00:00Z", "rude");
    expect((await shown("match_m1")).due).toBe(after(36, "2099-01-01T09:00:00Z"));
  });

  it("is nothing for a picture that is hidden, but for what else is said", async () => {
    await reported("team", "t1", "maker", "asha", "2026-12-24T09:00:00Z", "picture");
    state.me = "mod2";
    await sendReport("team", "t1", "sexual");
    state.me = "mod";
    expect(await shown("team_t1")).toMatchObject({ hidden: expect.any(String), due: null });
    await reported("team", "t1", "maker", null, "2026-12-24T09:00:00Z", "pretends");
    expect((await shown("team_t1")).due).toBe(after(2));
    // Nor for what is gone.
    await reported("match", "gone", "maker");
    expect((await shown("match_gone")).due).toBeNull();
  });

  it("is that of the picture that everybody can see, once there is another", async () => {
    await reported("team", "t1", "maker", "asha", "2026-12-24T09:00:00Z", "sexual");
    await keepPictures(ds, "team_t1", [{ field: "logo_url", path: "kept/x", url: null }], true, new Date("2026-12-24T09:00:01Z"));
    // They have put this one up since. Nobody has said anything about it.
    expect(await shown("team_t1")).toMatchObject({ hidden: expect.any(String), due: null, covered: [{ up: false }, { up: true }] });
    // Now somebody has, and it could not go: storage did not answer, or it was one too many that day.
    await reported("team", "t1", "maker", null, "2026-12-24T12:00:00Z", "child");
    expect(await shown("team_t1")).toMatchObject({ hidden: expect.any(String), due: after(2, "2026-12-24T12:00:00Z") });
    await ds.update("teams", "t1", { logo_url: null });
    expect((await shown("team_t1")).due).toBeNull();
  });

  it("is the order of the list: the most urgent first", async () => {
    await matches("week", "day", "late", "now");
    await reported("match", "week", "maker", "asha", "2026-12-24T09:00:00Z", "other");
    await reported("match", "day", "maker", "asha", "2026-12-24T09:00:00Z", "rude");
    await reported("match", "now", "maker", "asha", "2026-12-24T12:00:00Z", "pretends");
    await reported("match", "late", "maker", "asha", "2026-12-20T09:00:00Z", "other");
    await reported("team", "t1", "maker", "asha", "2026-12-24T11:00:00Z", "sexual");
    await keepPictures(ds, "team_t1", [{ field: "logo_url", path: "kept/x", url: null }], true, new Date("2026-12-24T11:00:00Z"));
    await ds.update("teams", "t1", { logo_url: null });
    // One that is hidden can wait: but not for a week, as somebody may miss it.
    expect((await readReports()).data!.open.map((r) => r.id)).toEqual(["match_now", "match_day", "team_t1", "match_late", "match_week"]);
  });
});

describe("an app from before there were these two reasons", () => {
  it("finds one it knows, no picture that it would show at once, and nothing new to do", async () => {
    await reported("team", "t1", "maker", "asha", "2026-12-24T09:00:00Z", "child");
    await reported("team", "t1", "maker", null, "2026-12-24T09:30:00Z", "rude");
    const report = await shown("team_t1");
    expect(report.said).toMatchObject([{ why: "rude", reason: "rude" }, { why: "picture", reason: "child" }]);
    // Not hidden: it was up when somebody looked at it before. Still not for everybody's eyes.
    expect(report).toMatchObject({ hidden: null, picture: null, covered: [{ link: (await doc("teams", "t1")).logo_url, up: true }] });
    expect(["picture", "name", "account", "fine"]).toEqual(expect.arrayContaining(report.can));
    // It does not say which pictures it has shown: this one it has not.
    expect((await actOnReport("team_t1", "fine")).error).toBeNull();
    expect((await reportOf("team_t1")).fine).toEqual([]);
  });

  it("does not put back what it has not shown, nor forget what was found fine", async () => {
    state.me = "asha";
    await sendReport("team", "t1", "sexual");
    state.me = "mod";
    // It would say that nothing is changed.
    expect((await actOnReport("team_t1", "fine")).error).toMatch(/update the app/i);
    expect(await reportOf("team_t1")).toMatchObject({ open_at: expect.any(String), done: [] });
    expect((await doc("teams", "t1")).logo_url).toBeNull();
    expect((await actOnReport("team_t1", "fine", links(await shown("team_t1")))).error).toBeNull();
    const { fine } = await reportOf("team_t1");
    expect(fine).toEqual([(await doc("teams", "t1")).logo_url]);
    await reported("team", "t1", "maker", "mod2", "2099-01-01T00:00:00Z");
    expect((await actOnReport("team_t1", "fine")).error).toBeNull();
    expect((await reportOf("team_t1")).fine).toEqual(fine);
    // It goes on offering that on a report it has just closed.
    await actOnReport("team_t1", "picture");
    expect((await actOnReport("team_t1", "fine")).error).toMatch(/update the app/i);
    expect((await doc("teams", "t1")).logo_url).toBeNull();
  });
});

describe("taking the picture off", () => {
  it("clears it and moves the file where nobody can open it, and never one from another folder", async () => {
    const before = [(await doc("users", "maker")).avatar_url, (await doc("teams", "t1")).logo_url, (await doc("clubs", "c1")).logo_url] as string[];
    const others = (await doc("clubs", "c1")).banner_url;
    expect(before.map(its.opens)).toEqual([true, true, true]);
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
    expect(before.map(its.opens)).toEqual([false, false, false]);
    expect([...its.files.keys()].sort()).toEqual(["club-assets/other/banner-1.png", "kept/club-assets/c1/logo-1.png", "kept/team-logos/t1/logo-1.png", "kept/user-avatars/maker/1.jpg"]);
    // Where each is now, which field it was in, since when and until when.
    const { kept, kept_until } = await reportOf("club_c1");
    expect(kept).toMatchObject([
      { field: "logo_url", path: "kept/club-assets/c1/logo-1.png", url: null, hidden: false },
      { field: "banner_url", path: null, url: others, hidden: false },
    ]);
    expect(its.files.get(kept![0]!.path!)).toBe(kept![0]!.key);
    expect(Date.parse(kept_until!) - Date.parse(kept![0]!.at)).toBe(180 * 24 * 60 * 60 * 1000);
  });

  it("answers how the report stands now, with what else can be done", async () => {
    await reported("team", "t1", "maker");
    const { data } = await actOnReport("team_t1", "picture");
    expect(data).toMatchObject({ open: false, picture: null, done: [{ what: "picture", by: "Mira Das" }], can: ["name", "account", "fine"], back: true });
    expect((await reportsWaiting()).data).toBe(0);
    expect((await reportOf("team_t1")).done).toMatchObject([{ what: "picture", by: "mod" }]);
  });

  it("stays open when the file could not be moved: it can still be seen", async () => {
    its.fails = true;
    await reported("team", "t1", "maker");
    expect((await actOnReport("team_t1", "picture")).error).toMatch(/try again/i);
    expect((await reportOf("team_t1")).open_at).not.toBeNull();
    expect((await doc("teams", "t1")).logo_url).not.toBeNull();
    its.fails = false;
    expect((await actOnReport("team_t1", "picture")).error).toBeNull();
    expect((await reportOf("team_t1")).kept).toHaveLength(1);
    expect((await doc("teams", "t1")).logo_url).toBeNull();
  });

  it("leaves alone what they put up at that very moment", async () => {
    await reported("team", "t1", "maker");
    const { move } = its.storage;
    its.storage.move = async (...args) => {
      const link = await move(...args);
      await ds.update("teams", "t1", { logo_url: its.put("team-logos/t1/logo-2.png") });
      return link;
    };
    await actOnReport("team_t1", "picture");
    expect(its.opens((await doc("teams", "t1")).logo_url as string)).toBe(true);
  });
});

describe("a picture that is hidden", () => {
  const hidden = async (kind: ReportKind, id: string, why: ReportReason = "sexual") => {
    state.me = "asha";
    expect((await sendReport(kind, id, why)).error).toBeNull();
    state.me = "mod";
    return shown(`${kind}_${id}`);
  };

  it("is shown to who decides, and says since when", async () => {
    const report = await hidden("team", "t1");
    const { at, key } = (await reportOf("team_t1")).kept![0]!;
    expect(report).toMatchObject({ open: true, hidden: at, due: null, back: true, can: ["picture", "name", "account", "fine"] });
    // Never by itself, and not by an app that does not know to cover it.
    expect(report.picture).toBeNull();
    expect(report.covered).toEqual([{ link: expect.stringContaining(key), up: false }]);
    expect(its.opens(links(report)[0]!)).toBe(true);
  });

  it("is put back where it was when nothing is wrong with it", async () => {
    for (const [kind, id, table, field] of [["player", "maker", "users", "avatar_url"], ["team", "t1", "teams", "logo_url"], ["club", "c1", "clubs", "logo_url"]] as const) {
      const banner = (await doc("clubs", "c1")).banner_url;
      const looked = links(await hidden(kind, id));
      expect((await doc(table, id))[field]).toBeNull();
      const { data } = await actOnReport(`${kind}_${id}`, "fine", looked);
      expect(data).toMatchObject({ open: false, hidden: null, back: false, done: [{ what: "fine", back: true, by: "Mira Das" }] });
      const link = (await doc(table, id))[field] as string;
      expect(its.opens(link)).toBe(true);
      // The link for who reads the reports opens nothing any more.
      expect(its.opens(looked[0]!)).toBe(false);
      expect((await doc("clubs", "c1")).banner_url).toBe(banner);
      expect((await reportOf(`${kind}_${id}`)).kept).toEqual([]);
    }
    expect([...its.files.keys()].sort()).toEqual(["club-assets/c1/logo-1.png", "club-assets/other/banner-1.png", "team-logos/t1/logo-1.png", "user-avatars/maker/1.jpg"]);
    const { avatar_url, avatar_source } = await doc("users", "maker");
    expect(avatar_source).toBe("upload");
    expect(account).toHaveBeenLastCalledWith("maker", { photoURL: avatar_url });
  });

  it("is put back by its address when it is Google's, which goes on as before", async () => {
    const google = "https://lh3.googleusercontent.com/a/x=s96-c";
    await ds.update("users", "maker", { avatar_url: google, avatar_source: null });
    expect(links(await hidden("player", "maker"))).toEqual([google]);
    expect(await doc("users", "maker")).toMatchObject({ avatar_url: null, avatar_source: "none" });
    await actOnReport("player_maker", "fine", [google]);
    expect(await doc("users", "maker")).toMatchObject({ avatar_url: google, avatar_source: null });
  });

  it("can be decided too where it stopped half way, and is seen first", async () => {
    const logo = async () => (await doc("teams", "t1")).logo_url as string;
    const first = await logo();
    its.fails = true;
    const up = await hidden("team", "t1");
    its.fails = false;
    // Everybody still sees it: that has a time.
    expect(up).toMatchObject({ hidden: null, due: expect.any(String), covered: [{ up: false }, { link: first, up: true }] });
    expect((await actOnReport("team_t1", "fine", links(up))).data).toMatchObject({ open: false, back: false, can: ["picture", "name", "account"] });
    expect(await reportOf("team_t1")).toMatchObject({ kept: [], fine: expect.arrayContaining([first]) });
    expect(its.opens(await logo())).toBe(true);

    // The file has gone, and the page could not be told.
    await ds.update(REPORTS, "team_t1", { fine: [] });
    const update = vi.spyOn(ds, "update").mockRejectedValueOnce(new Error("unavailable"));
    const gone = await hidden("team", "t1");
    update.mockRestore();
    expect(links(gone).map(its.opens)).toEqual([true, false]);
    expect((await actOnReport("team_t1", "fine", links(gone))).data).toMatchObject({ open: false, back: false });
    expect(its.opens(await logo())).toBe(true);
    expect([...its.files.keys()]).toContain("team-logos/t1/logo-1.png");
  });

  it("still has its hours while one of a club's two could not go", async () => {
    const banner = its.put("club-assets/c1/banner-1.png");
    await ds.update("clubs", "c1", { banner_url: banner });
    const { move } = its.storage;
    vi.spyOn(its.storage, "move").mockImplementationOnce(move).mockRejectedValueOnce(new Error("unavailable"));
    const report = await hidden("club", "c1");
    expect(await doc("clubs", "c1")).toMatchObject({ logo_url: null, banner_url: banner });
    expect(links(report)).toContain(banner);
    expect(report).toMatchObject({ hidden: expect.any(String), due: expect.any(String) });
    // The next report takes it along.
    expect(await hidden("club", "c1")).toMatchObject({ due: null });
    expect((await doc("clubs", "c1")).banner_url).toBeNull();
  });

  it("is shown once where it stopped half way and is Google's", async () => {
    const google = "https://lh3.googleusercontent.com/a/x=s96-c";
    await ds.update("users", "maker", { avatar_url: google, avatar_source: null });
    const update = vi.spyOn(ds, "update").mockRejectedValueOnce(new Error("unavailable"));
    const report = await hidden("player", "maker");
    update.mockRestore();
    expect(report.covered).toEqual([{ link: google, up: true }]);
    expect((await actOnReport("player_maker", "fine", links(report))).data).toMatchObject({ open: false, back: false });
    expect(await doc("users", "maker")).toMatchObject({ avatar_url: google, avatar_source: null });
  });

  const andAnother = async () => {
    await hidden("team", "t1");
    const another = its.put("team-logos/t1/logo-2.png");
    await ds.update("teams", "t1", { logo_url: another });
    return { another, report: await shown("team_t1") };
  };

  it("stays off when they have put up another one since", async () => {
    const { another, report } = await andAnother();
    expect(report).toMatchObject({ hidden: expect.any(String), back: false, covered: [{ up: false }, { link: another, up: true }] });
    expect((await actOnReport("team_t1", "fine", links(report))).data).toMatchObject({ open: false, back: false, covered: [{ link: another, up: true }], done: [{ what: "fine" }] });
    expect((await reportOf("team_t1")).done[0]!.back).toBeUndefined();
    expect((await doc("teams", "t1")).logo_url).toBe(another);
    expect((await reportOf("team_t1")).kept).toHaveLength(1);
  });

  it("is not decided by who has not seen that other one, reported when no more could go that day", async () => {
    const { another, report } = await andAnother();
    await reported("team", "t1", "maker", null, "2099-01-01T00:00:00Z", "child");
    expect((await actOnReport("team_t1", "fine", [links(report)[0]!])).error).toMatch(/look at it again/i);
    expect(await reportOf("team_t1")).toMatchObject({ closed_at: null, done: [] });
    expect((await actOnReport("team_t1", "fine", links(await shown("team_t1")))).error).toBeNull();
    expect((await reportOf("team_t1")).fine).toEqual([another]);
  });

  it("leaves none on its pages once the picture is taken off, whichever it is by now", async () => {
    await andAnother();
    expect((await actOnReport("team_t1", "picture")).data).toMatchObject({ open: false, hidden: null, can: ["name", "account", "fine"] });
    expect((await doc("teams", "t1")).logo_url).toBeNull();
    expect((await reportOf("team_t1")).kept).toMatchObject([{ hidden: false }, { hidden: false }]);
  });

  it("is not put back by who has not seen it", async () => {
    const looked = links(await hidden("team", "t1"));
    // They put up a worse one, which is hidden too, while the first is being looked at.
    await ds.update("teams", "t1", { logo_url: its.put("team-logos/t1/logo-2.png") });
    await hidden("team", "t1");
    expect((await actOnReport("team_t1", "fine", looked)).error).toMatch(/look at it again/i);
    expect((await doc("teams", "t1")).logo_url).toBeNull();
    expect((await actOnReport("team_t1", "fine", links(await shown("team_t1")))).error).toBeNull();
    expect((await doc("teams", "t1")).logo_url).toContain("logo-2.png");
  });

  it("stays off, and in its place, when somebody decides so", async () => {
    await hidden("team", "t1");
    const files = [...its.files];
    expect((await actOnReport("team_t1", "picture")).data).toMatchObject({ open: false, hidden: null, back: true, can: ["name", "account", "fine"] });
    expect([...its.files]).toEqual(files);
    expect((await reportOf("team_t1")).kept).toMatchObject([{ hidden: false }]);
  });

  it("is hidden on one's own page as well, which another moderator decides", async () => {
    await ds.update("teams", "t2", { logo_url: its.put("team-logos/t2/logo-1.png") });
    const report = await hidden("team", "t2");
    expect(report.can).toEqual([]);
    expect((await actOnReport("team_t2", "fine", links(report))).error).toMatch(/another moderator/i);
    state.me = "mod2";
    expect((await actOnReport("team_t2", "fine", links(report))).data).toMatchObject({ done: [{ back: true }] });
  });
});

describe("a picture that was taken off, once its report is closed", () => {
  const off = async () => {
    await reported("team", "t1", "maker");
    return (await actOnReport("team_t1", "picture")).data!;
  };

  it("can be put back, while it is kept and nothing else is there", async () => {
    await off();
    const closed = (await readReports()).data!.closed[0]!;
    // Nothing else can be done about it until it is reported again.
    expect(closed).toMatchObject({ id: "team_t1", back: true, can: ["fine"] });
    expect(its.opens(links(closed)[0]!)).toBe(true);
    expect((await actOnReport("team_t1", "fine", links(closed))).data).toMatchObject({ open: false, back: false, can: ["picture", "name", "account"] });
    expect(its.opens((await doc("teams", "t1")).logo_url as string)).toBe(true);
    // There is nothing to say about it any more.
    expect((await actOnReport("team_t1", "fine")).error).toMatch(/look at it again/i);
  });

  it("is not offered once they have put up another", async () => {
    await off();
    await ds.update("teams", "t1", { logo_url: its.put("team-logos/t1/logo-2.png") });
    expect(await shown("team_t1")).toMatchObject({ back: false, covered: [], can: [] });
  });

  it("stays off when nothing is wrong with what is reported next", async () => {
    await off();
    await reported("team", "t1", "maker", "mod2", "2099-01-01T00:00:00Z");
    expect(await shown("team_t1")).toMatchObject({ open: true, hidden: null, back: false, covered: [] });
    await actOnReport("team_t1", "fine");
    expect((await doc("teams", "t1")).logo_url).toBeNull();
    expect((await shown("team_t1")).back).toBe(true);
  });

  it("is deleted once somebody opens the list after 180 days, and nobody waits for that", async () => {
    await off();
    await keepPictures(ds, "team_t1", [{ field: "logo_url", path: "kept/team-logos/t1/old.png", url: null }], false, new Date("2026-01-01T00:00:00Z"));
    await ds.update(REPORTS, "team_t1", { kept: (await reportOf("team_t1")).kept!.reverse(), kept_until: "2026-06-30T00:00:00.000Z" });
    its.put("kept/team-logos/t1/old.png");
    its.fails = true;
    expect((await readReports()).error).toBeNull();
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    its.fails = false;
    await readReports();
    await vi.waitFor(async () => expect((await reportOf("team_t1")).kept).toMatchObject([{ path: "kept/team-logos/t1/logo-1.png" }]));
    expect(its.files.has("kept/team-logos/t1/old.png")).toBe(false);
    expect(its.files.has("kept/team-logos/t1/logo-1.png")).toBe(true);
  });

  it("of an account that is gone is nothing that can be looked at", async () => {
    await ds.insert(REPORTS, [{ id: "player_left", kind: "player", target_id: "left", kept: [], kept_until: "2099-01-01T00:00:00Z" }]);
    expect((await readReports()).data).toEqual({ open: [], closed: [] });
    expect((await actOnReport("player_left", "fine")).error).toBe("That is no longer here.");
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
