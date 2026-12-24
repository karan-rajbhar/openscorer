// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readBlocks, setBlock } from "~/lib/blocks/store";
import { BLOCKED_NOTE, NOBODY_BLOCKED } from "~/lib/blocks/words";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { addLine, addReport, reportId } from "~/lib/reports/store";
import { NAME_REMOVED, YOUR_OWN } from "~/lib/reports/words";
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
    expect(page.taps()).toEqual(["Rude XI", "Take the name off", "Block the account", "Nothing wrong with it", "Mira's team"]);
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
    expect(page.taps()).toEqual([NAME_REMOVED, "Block the account", "Mira's team"]);
  });

  it("say why something could not be done, and what is there now", async () => {
    const page = await open("reports");
    await ds.update("teams", "t1", { created_by: "mod2" });
    await page.tap("Take the name off");
    await page.tap("yes");
    expect(heard.toasts).toEqual([expect.stringMatching(/another moderator/)]);
    expect(page.taps()).toEqual(["Rude XI", "Nothing wrong with it", "Mira's team"]);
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
