// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readBlocks, setBlock } from "~/lib/blocks/store";
import { BLOCKED_NOTE, NOBODY_BLOCKED } from "~/lib/blocks/words";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { addLine, addReport, reportId } from "~/lib/reports/store";
import { NAME_REMOVED, YOUR_OWN, reportNumber } from "~/lib/reports/words";
import { fresh, heard, open, state } from "./__fixtures__/phone";

let ds: MemoryDataSource;

describe("the reports, in the app", () => {
  beforeEach(async () => {
    ds = new MemoryDataSource({
      moderators: [{ id: "mod" }, { id: "mod2" }],
      users: [{ id: "mod", full_name: "Mira Das" }, { id: "asha", full_name: "Asha Menon" }, { id: "maker", full_name: "Ravi Sen" }],
      teams: [{ id: "t1", name: "Rude XI", created_by: "maker" }, { id: "t2", name: "Mira's team", created_by: "mod" }],
    });
    fresh(ds, "mod");
    const send = async (id: string, name: string, maker: string, minute: string) =>
      addReport(ds, { kind: "team", id, name, maker, by: "asha", why: "rude" }, new Date(`2026-12-24T10:${minute}:00Z`));
    const { key } = await send("t1", "Rude XI", "maker", "03");
    await addLine(ds, reportId("team", "t1"), key!, "They swear in the name");
    await send("t2", "Mira's team", "mod", "02");
  });

  it.each([["asha"], [null]])("are a page that does not exist to anybody else (%s)", async (me) => {
    state.me = me;
    const page = await open("reports");
    expect(page.text()).toContain("This page does not exist");
    expect(page.text()).toContain("Not found");
    expect(page.text()).not.toMatch(/report|Rude/i);
    const row = await open("row");
    expect(row.text()).toBe("");
  });

  it("show what it is, why, and what was typed, and lead there", async () => {
    const page = await open("reports");
    for (const words of ["Rude XI", "Team made by Ravi Sen, reported once", "Something rude or hateful", "They swear in the name", YOUR_OWN]) expect(page.text()).toContain(words);
    expect(page.text()).not.toContain("Asha");
    await page.tap("Rude XI");
    expect(heard.went).toEqual(["/teams/t1"]);
    // The one that waits longest is first.
    expect(page.taps()).toEqual(["Mira's team", "Rude XI", "Take the name off", "Block the account", "Nothing wrong with it"]);
  });

  it("ask before anything is done, do it once, and stay in their place", async () => {
    const page = await open("reports");
    await page.tap("Take the name off");
    expect(page.text()).toContain("Take the name off?");
    await page.tap("Not now");
    expect((await ds.getById("teams", "t1"))!.name).toBe("Rude XI");
    await page.tap("Take the name off");
    await page.twice("yes");
    expect((await ds.getById("teams", "t1"))!.name).toBe(NAME_REMOVED);
    expect(heard.toasts).toEqual(["Name taken off"]);
    expect(page.has("sheet")).toBe(false);
    expect(page.text()).toMatch(/Name taken off by Mira Das/);
    expect(page.taps()).toEqual(["Mira's team", NAME_REMOVED, "Block the account"]);
  });

  it("say why something could not be done, and what is there now", async () => {
    const page = await open("reports");
    await ds.update("teams", "t1", { created_by: "mod2" });
    await page.tap("Take the name off");
    await page.tap("yes");
    expect(heard.toasts).toEqual([expect.stringMatching(/another moderator/)]);
    expect(page.taps()).toEqual(["Mira's team", "Rude XI", "Nothing wrong with it"]);
  });

  it("have a row that leads there and says how many wait, once its tab is opened", async () => {
    state.opened = false;
    const before = await open("row");
    expect(before.text()).toBe("");
    before.close();
    state.opened = true;
    const row = await open("row");
    expect(row.text()).toContain("2 to look at");
    await row.tap("Reports");
    expect(heard.went).toEqual(["/reports"]);
  });

  it("say so when they could not be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(ds, "query").mockRejectedValueOnce(new Error("unavailable"));
    const page = await open("reports");
    expect(page.text()).toContain("Could not load the reports");
    await page.tap("Try again");
    expect(page.text()).toContain("Rude XI");
  });
});

describe("a picture that is hidden until a moderator has looked, in the app", () => {
  const logo = async () => (await ds.getById("teams", "t1"))!.logo_url as string | null;
  const reported = async (why: string) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    ds = new MemoryDataSource({
      moderators: [{ id: "mod" }],
      users: [{ id: "mod", full_name: "Mira Das" }, { id: "asha", full_name: "Asha Menon" }, { id: "maker", full_name: "Ravi Sen" }],
      teams: [{ id: "t1", name: "Rude XI", created_by: "maker" }],
    });
    fresh(ds, "asha");
    await ds.update("teams", "t1", { logo_url: state.files.put("team-logos/t1/logo-1.png") });
    const { sendReport } = await import("~/app/reports/actions");
    expect((await sendReport("team", "t1", why)).error).toBeNull();
    state.me = "mod";
    return open("reports");
  };

  it("is covered, shown after a tap, and put back when nothing is wrong with it", async () => {
    const page = await reported("sexual");
    expect(page.text()).toMatch(/Hidden since [^.]*\. It stays hidden until you decide\./);
    expect(page.text()).not.toContain("1930");
    expect(page.pictures()).toEqual([]);
    await page.tap("Show the picture");
    // Neither our picture service nor the phone keeps a copy.
    const [picture] = page.pictures();
    expect(state.files.opens(picture!.link)).toBe(true);
    expect(picture!.kept).toBe("none");
    await page.tap("Cover the picture");
    expect(page.pictures()).toEqual([]);
    await page.tap("Nothing wrong with it");
    expect(page.text()).toContain("The picture is back on every page, and the report is closed.");
    await page.twice("yes");
    expect(heard.toasts).toEqual(["Picture put back"]);
    expect(page.text()).toMatch(/Picture put back by Mira Das/);
    expect(state.files.opens((await logo())!)).toBe(true);
  });

  it("stays off when somebody decides so, and can be put back from what was dealt with", async () => {
    const page = await reported("sexual");
    await page.tap("Leave the picture off");
    await page.tap("yes");
    expect(page.text()).toMatch(/Picture taken off by Mira Das/);
    page.close();
    const later = await open("reports");
    expect(later.text()).toContain("Nothing to look at");
    expect(later.taps()).toEqual(["Rude XI", "Show the picture", "Put the picture back"]);
    await later.tap("Put the picture back");
    expect(later.text()).toContain("Put the picture back?");
    await later.tap("yes");
    expect(state.files.opens((await logo())!)).toBe(true);
    expect(later.text()).toMatch(/Picture put back by Mira Das/);
  });

  it("says about a child whom to tell, and the number that whoever sent it was given", async () => {
    const page = await reported("child");
    expect(page.text()).toContain("Report it at cybercrime.gov.in or call 1930. Do not save or send the picture.");
    expect(page.text()).toContain(reportNumber("/teams/t1"));
    await page.follow("cybercrime.gov.in");
    await page.follow("1930");
    expect(heard.went).toEqual(["https://cybercrime.gov.in", "tel:1930"]);
  });
});

describe("people you blocked, in the app", () => {
  beforeEach(async () => {
    ds = new MemoryDataSource({ users: [{ id: "me", full_name: "Mira Das" }, { id: "x", full_name: "Asha Menon" }, { id: "y", full_name: "Noel Dias" }] });
    fresh(ds, "me");
    await setBlock(ds, "me", "x", true);
    await setBlock(ds, "me", "y", true);
  });

  it("are a list, the last one first, each to unblock after a question", async () => {
    const page = await open("blocked");
    expect(page.text()).toContain(BLOCKED_NOTE);
    expect(page.taps()).toEqual(["Noel Dias", "Asha Menon"]);
    await page.tap("Asha Menon");
    expect(page.text()).toContain("Unblock Asha Menon?");
    await page.tap("Not now");
    expect(await readBlocks(ds, "me")).toEqual(["x", "y"]);
    await page.tap("Asha Menon");
    await page.twice("unblock");
    expect(await readBlocks(ds, "me")).toEqual(["y"]);
    expect(heard.toasts).toEqual(["Asha Menon is no longer blocked"]);
    expect(page.taps()).toEqual(["Noel Dias"]);
    await page.tap("Noel Dias");
    await page.tap("unblock");
    expect(page.text()).toContain(NOBODY_BLOCKED);
  });

  it("bring this phone up to what was blocked on another", async () => {
    localStorage.setItem("openscorer-blocks", JSON.stringify({ uid: "me", ids: [], at: Date.now() }));
    await open("blocked");
    expect(JSON.parse(localStorage.getItem("openscorer-blocks")!)).toMatchObject({ ids: ["x", "y"] });
  });

  it("ask who is not signed in to do that", async () => {
    state.me = null;
    const page = await open("blocked");
    expect(page.text()).not.toContain("Asha");
    await page.tap("Sign in");
    expect(heard.went).toEqual(["/sign-in?known=1"]);
  });
});
