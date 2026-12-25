// @vitest-environment node
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

vi.mock("server-only", () => ({}));
const { state, refreshed, account } = vi.hoisted(() => ({
  state: { ds: null as unknown, me: null as string | null, blocked: false, from: "203.0.113.7", storage: null as unknown },
  refreshed: vi.fn<(path: string, type?: string) => void>(),
  account: vi.fn<(uid: string, patch: object) => Promise<object>>(async () => ({})),
}));
vi.mock("next/cache", () => ({ revalidatePath: refreshed }));
vi.mock("~/lib/firebase/admin", () => ({ getAdminAuth: () => ({ updateUser: account }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": `${state.from}, 10.0.0.1` }) }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () => (state.me ? ({ id: state.me, email: null, phone: null, user_metadata: {} } as never) : null),
        isBlocked: async () => state.blocked,
        storage: state.storage as never,
      }),
  };
});

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { publicDownloadUrl } from "~/lib/firebase/storage";
import { BLOCKED_MESSAGE, DAILY_LIMITS, limitMessage } from "~/lib/firebase/rpc/allowance";
import { forgetWhoAsked } from "~/lib/reports/signed-out";
import { act } from "~/lib/reports/moderate";
import { MODERATORS, REPORTS, type ReportDoc } from "~/lib/reports/store";
import { memoryStorage } from "~/test/memory-storage";
import { serializableFirestore } from "~/test/serializable-firestore";
import { addToReport, sendReport } from "./actions";

let ds: MemoryDataSource;
let its: ReturnType<typeof memoryStorage>;
let logged: MockInstance<typeof console.warn>;
const reportOf = async (id: string) => (await ds.getById(REPORTS, id)) as unknown as ReportDoc | null;

beforeEach(() => {
  forgetWhoAsked();
  logged = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  its = memoryStorage();
  Object.assign(state, { me: "asha", blocked: false, from: "203.0.113.7", storage: its.storage });
  refreshed.mockReset();
  account.mockClear();
  ds = new MemoryDataSource({
    users: [
      { id: "asha", full_name: "Asha Menon" },
      { id: "maker", full_name: "Kiran Rao" },
      { id: "guest", full_name: "Guest Player", is_placeholder: true },
    ],
    teams: [{ id: "t1", name: "Harbour XI", created_by: "maker" }],
    clubs: [{ id: "c1", name: "Harbour Club", owner_id: "maker" }],
    tournaments: [{ id: "cup", name: "Harbour Cup", created_by: "asha" }],
    matches: [{ id: "m1", title: "Harbour XI vs Lakeside", created_by: "maker" }],
  });
  state.ds = ds;
});

describe("sending a report", () => {
  it("takes each kind, and says who made it, to block them too", async () => {
    const kiran = { id: "maker", name: "Kiran Rao" };
    expect((await sendReport("team", "t1", "rude")).data).toMatchObject({ maker: kiran });
    expect((await sendReport("club", "c1", "picture")).data).toMatchObject({ maker: kiran });
    expect((await sendReport("match", "m1", "not_real")).data).toMatchObject({ maker: kiran });
    expect((await sendReport("player", "guest", "about_me")).data).toMatchObject({ maker: { id: "guest", name: "Guest Player" } });
    // Their own: nobody to block.
    expect((await sendReport("tournament", "cup", "other")).data).toMatchObject({ maker: null });
    expect(await reportOf("player_guest")).toMatchObject({ name: "Guest Player", maker_id: "guest", reporters: ["asha"] });
    expect(await reportOf("match_m1")).toMatchObject({ name: "Harbour XI vs Lakeside", maker_id: "maker" });
  });

  it("refuses what is no thing, no reason or no id, and keeps nothing", async () => {
    const reads = ds.billedReads;
    for (const [kind, id, why] of [
      ["season", "t1", "rude"],
      ["team", "t1", "because"],
      ["team", "t1", "toString"],
      ["team", "../users/asha", "rude"],
      ["team", "", "rude"],
      ["team", { id: "t1" }, "rude"],
      ["constructor", "t1", "rude"],
    ] as [string, string, string][]) {
      expect(await sendReport(kind, id, why)).toEqual({ data: null, error: "That did not work. Please try again." });
    }
    expect(ds.billedReads).toBe(reads);
    expect(await sendReport("team", "made-up", "rude")).toEqual({ data: null, error: "That is no longer here." });
    expect(ds.all(REPORTS)).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("is not about somebody who deleted their account, who is nobody to block either", async () => {
    await ds.insert("users", [{ id: "gone", full_name: "Former player", is_former: true }]);
    await ds.update("teams", "t1", { created_by: "gone" });
    expect((await sendReport("player", "gone", "rude")).error).toBe("That is no longer here.");
    expect((await sendReport("team", "t1", "rude")).data).toMatchObject({ maker: null });
    expect(ds.all(REPORTS).map((r) => r.id)).toEqual(["team_t1"]);
  });

  it("is one report when the same person sends it twice, and one line in the log", async () => {
    await sendReport("team", "t1", "rude");
    expect((await sendReport("team", "t1", "other")).error).toBeNull();
    expect(await reportOf("team_t1")).toMatchObject({ times: 1 });
    expect(logged).toHaveBeenCalledTimes(1);
    state.me = "guest";
    await sendReport("team", "t1", "rude");
    expect(await reportOf("team_t1")).toMatchObject({ times: 2 });
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it("logs a line to set an alert on, with nothing that was typed and no name", async () => {
    const { data } = await sendReport("team", "t1", "rude");
    await addToReport("team", "t1", data!.key!, "Their phone number is in it");
    const [line] = logged.mock.calls.map(([text]) => JSON.parse(String(text)) as Record<string, string>);
    expect(line).toMatchObject({ severity: "WARNING", kind: "team", id: "t1", why: "rude", times: 1 });
    expect(line!.message).toMatch(/^\[report\] /);
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/phone|Harbour|Asha|Kiran|asha/);
  });

  it("keeps one line of text, as text, cut at 300 letters", async () => {
    const { data } = await sendReport("team", "t1", "other");
    expect((await addToReport("team", "t1", data!.key!, "   ")).error).toBeNull();
    expect((await reportOf("team_t1"))!.said[0]!.text).toBeNull();
    expect((await addToReport("team", "t1", data!.key!, { not: "text" } as never)).error).not.toBeNull();
    expect((await addToReport("team", "t1", "no-such-key", "x")).error).not.toBeNull();
    expect((await addToReport("team", "../t1", data!.key!, "x")).error).not.toBeNull();
    const typed = `<b>Two\n\nlines</b> ${"🏏".repeat(400)}`;
    expect(await addToReport("team", "t1", data!.key!, typed)).toEqual({ error: null });
    const { text } = (await reportOf("team_t1"))!.said[0]!;
    expect(text!.startsWith("<b>Two lines</b> 🏏")).toBe(true);
    expect([...text!]).toHaveLength(300);
    // The answer was lost, and it is sent again.
    expect(await addToReport("team", "t1", data!.key!, typed)).toEqual({ error: null });
  });

  it("stops an account at its daily limit, and a blocked one at once", async () => {
    for (let i = 0; i < DAILY_LIMITS.report; i += 1) {
      await ds.insert("teams", [{ id: `x${i}`, name: "X", created_by: "maker" }]);
      expect((await sendReport("team", `x${i}`, "not_real")).error).toBeNull();
    }
    expect((await sendReport("team", "t1", "rude")).error).toBe(limitMessage("report"));
    state.blocked = true;
    expect((await sendReport("team", "t1", "rude")).error).toBe(BLOCKED_MESSAGE);
    expect(await reportOf("team_t1")).toBeNull();
  });
});

describe("a picture reported as naked or sexual", () => {
  const LOGO = "team-logos/t1/logo-1.png";
  let link: string;
  const logo = async () => (await ds.getById("teams", "t1"))!.logo_url as string | null;
  const kept = async () => (await reportOf("team_t1"))!.kept ?? [];
  /** Somebody looks at it, and finds nothing wrong. */
  const fine = async () => {
    const { createServerClient } = await import("~/lib/firebase/server");
    const looked = (await kept()).map(({ path, key }) => publicDownloadUrl(path!, key));
    return act(await createServerClient(), ds, "mod", "team_t1", "fine", looked);
  };

  beforeEach(async () => {
    link = its.put(LOGO);
    await ds.update("teams", "t1", { logo_url: link });
    await ds.insert(MODERATORS, [{ id: "mod" }]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it.each(["sexual", "child"] as const)("goes off at once, and its report stays open (%s)", async (why) => {
    expect((await sendReport("team", "t1", why)).error).toBeNull();
    expect(await logo()).toBeNull();
    expect(its.opens(link)).toBe(false);
    expect([...its.files.keys()]).toEqual([`kept/${LOGO}`]);
    expect(await reportOf("team_t1")).toMatchObject({ open_at: expect.any(String), closed_at: null, done: [], kept: [{ field: "logo_url", path: `kept/${LOGO}`, hidden: true }] });
    // The pages that the server keeps, as after what a moderator does.
    expect(refreshed.mock.calls).toEqual([["/", "layout"]]);
  });

  it("goes off every page: of a player and of a club too, and out of the squads", async () => {
    await ds.insert("team_players", [{ id: "p1", team_id: "t1", user_id: "maker" }]);
    await ds.update("users", "maker", { avatar_url: its.put("user-avatars/maker/1.jpg"), avatar_source: "upload" });
    await ds.update("clubs", "c1", { logo_url: its.put("club-assets/c1/logo-1.png"), banner_url: its.put("club-assets/c1/banner-1.png") });
    await sendReport("player", "maker", "sexual");
    await sendReport("club", "c1", "sexual");
    expect(await ds.getById("users", "maker")).toMatchObject({ avatar_url: null, avatar_source: "none" });
    expect(account).toHaveBeenCalledWith("maker", { photoURL: null });
    expect((await ds.getById("teams", "t1"))!.roster).toMatchObject([{ user: { id: "maker", avatar_url: null } }]);
    expect(await ds.getById("clubs", "c1")).toMatchObject({ logo_url: null, banner_url: null });
    expect((await reportOf("club_c1"))!.kept).toMatchObject([{ field: "logo_url" }, { field: "banner_url" }]);
  });

  it("stays for any other reason, and where there is none nothing happens", async () => {
    for (const why of ["rude", "picture", "pretends", "about_me", "not_real", "other"]) {
      state.me = why;
      await sendReport("team", "t1", why);
    }
    expect(await logo()).toBe(link);
    for (const [kind, id] of [["tournament", "cup"], ["match", "m1"], ["player", "guest"]]) {
      expect((await sendReport(kind!, id!, "child")).error).toBeNull();
      expect((await reportOf(`${kind}_${id}`))!.kept).toBeUndefined();
    }
    expect(refreshed).not.toHaveBeenCalled();
  });

  it("is reported all the same when it could not go, and the next report tries again", async () => {
    its.fails = true;
    const { data } = await sendReport("team", "t1", "sexual");
    await addToReport("team", "t1", data!.key!, "Their phone number is in it");
    expect(await reportOf("team_t1")).toMatchObject({ times: 1, open_at: expect.any(String) });
    expect(await logo()).toBe(link);
    expect(console.error).toHaveBeenCalled();
    expect(JSON.stringify([vi.mocked(console.error).mock.calls.map(String), logged.mock.calls])).not.toMatch(/phone|Harbour|Asha|Kiran|asha/);
    its.fails = false;
    // They still see it, and report it again.
    await sendReport("team", "t1", "sexual");
    expect(await logo()).toBeNull();
    expect(await kept()).toHaveLength(1);
  });

  it("is still one report when it is sent twice, as after its answer got lost", async () => {
    await sendReport("team", "t1", "sexual");
    expect((await sendReport("team", "t1", "sexual")).error).toBeNull();
    expect(await reportOf("team_t1")).toMatchObject({ times: 1 });
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("goes on from wherever the last one stopped", async () => {
    // The file has gone, and the page could not be told.
    const update = vi.spyOn(ds, "update").mockRejectedValueOnce(new Error("unavailable"));
    await sendReport("team", "t1", "sexual");
    expect([await logo(), its.opens(link)]).toEqual([link, false]);
    update.mockRestore();
    state.me = "guest";
    await sendReport("team", "t1", "sexual");
    expect(await logo()).toBeNull();
    expect(await kept()).toHaveLength(1);
  });

  it("goes once when two report it at the same moment", async () => {
    Object.assign(ds, { firestore: serializableFirestore(ds) });
    const both = ["asha", "guest"].map((me) => {
      state.me = me;
      return sendReport("team", "t1", "sexual");
    });
    expect((await Promise.all(both)).map(({ error }) => error)).toEqual([null, null]);
    expect(await logo()).toBeNull();
    expect(await kept()).toHaveLength(1);
    expect(its.files.get(`kept/${LOGO}`)).toBe((await kept())[0]!.key);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("is left alone once somebody found nothing wrong with it, but not another one since", async () => {
    await sendReport("team", "t1", "sexual");
    await fine();
    const back = await logo();
    expect(its.opens(back!)).toBe(true);
    state.me = "guest";
    await sendReport("team", "t1", "child");
    expect(await logo()).toBe(back);
    expect((await reportOf("team_t1"))!.open_at).not.toBeNull();
    await fine();
    await ds.update("teams", "t1", { logo_url: its.put("team-logos/t1/logo-2.png") });
    // Whoever reported the first one too.
    state.me = "asha";
    await sendReport("team", "t1", "sexual");
    expect(await logo()).toBeNull();
    expect(await reportOf("team_t1")).toMatchObject({ times: 3, open_at: expect.any(String), kept: [{ path: "kept/team-logos/t1/logo-2.png" }] });
  });

  it("goes for who is not signed in too, but only so many a day", async () => {
    state.me = null;
    const day = new Date().toISOString().slice(0, 10);
    const used = async () => ((await ds.getById("account_usage", "signed-out"))!.counts as Record<string, number>).hidden_signed_out;
    await ds.insert("account_usage", [{ id: "signed-out", day, counts: { hidden_signed_out: DAILY_LIMITS.hidden_signed_out - 1 } }]);
    // Where there is nothing to hide, nothing is counted.
    await sendReport("match", "m1", "sexual");
    expect(await used()).toBe(19);
    await sendReport("team", "t1", "sexual");
    expect(await logo()).toBeNull();
    expect(await used()).toBe(20);

    link = its.put("team-logos/t1/logo-2.png");
    await ds.update("teams", "t1", { logo_url: link });
    expect((await sendReport("team", "t1", "sexual")).error).toBeNull();
    expect(await logo()).toBe(link);
    expect(await reportOf("team_t1")).toMatchObject({ times: 2 });
    expect(console.error).not.toHaveBeenCalled();
    // Whoever has an account is not one of them.
    state.me = "asha";
    await sendReport("team", "t1", "sexual");
    expect(await logo()).toBeNull();
  });
});

describe("somebody who is not signed in", () => {
  beforeEach(() => {
    state.me = null;
  });

  it("can report too, and nothing is kept that says who they are", async () => {
    const { data, error } = await sendReport("player", "maker", "pretends");
    expect(error).toBeNull();
    // They have no list to block anybody in.
    expect(data!.maker).toBeNull();
    expect(await addToReport("player", "maker", data!.key!, "That is me")).toEqual({ error: null });
    const doc = await reportOf("player_maker");
    expect(doc).toMatchObject({ reporters: [], times: 1, said: [{ by: null, text: "That is me" }] });
    expect(JSON.stringify([doc, ds.all("account_usage"), logged.mock.calls])).not.toContain("203.0.113");
  });

  it("is stopped after a few in a minute, before anything is read", async () => {
    let sent = 0;
    while (!(await sendReport("team", "t1", "rude")).error) sent += 1;
    expect(sent).toBe(10);
    const reads = ds.billedReads;
    expect((await sendReport("team", "t1", "rude")).error).toBe("Too many reports just now. Wait a minute and try again.");
    expect((await addToReport("team", "t1", "key", "x")).error).toMatch(/^Too many/);
    expect(ds.billedReads).toBe(reads);
    // Somebody else, somewhere else, still can; whoever writes a new address each time soon cannot.
    let others = 0;
    for (let i = 0; i < 60; i += 1) {
      state.from = `198.51.100.${i}`;
      if (!(await sendReport("team", "t1", "rude")).error) others += 1;
    }
    expect(others).toBeGreaterThan(10);
    expect(others).toBeLessThan(40);
  });

  it("is asked to sign in once a day's worth has come in from all of them", async () => {
    const day = new Date().toISOString().slice(0, 10);
    await ds.insert("account_usage", [
      { id: "signed-out", day, counts: { report_signed_out: DAILY_LIMITS.report_signed_out } },
    ]);
    expect((await sendReport("team", "t1", "rude")).error).toBe("Too many reports came in today. Sign in to send yours.");
    state.me = "asha";
    expect((await sendReport("team", "t1", "rude")).error).toBeNull();
  });
});
