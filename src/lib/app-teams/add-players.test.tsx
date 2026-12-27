// @vitest-environment node
import { createElement, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { begin, draw, ds, end, line, namesOf, phone, said, squadOf } from "./__fixtures__/squad-phone";
import { setBlock } from "~/lib/blocks/store";

const { TeamSheet } = (await import("../../../mobile/src/teams/team-sheet" as string)) as { TeamSheet: ComponentType<Record<string, unknown>> };

/** "Add players" of a team's page. Closed and opened again it is the same page. */
async function page() {
  const team = { id: "lions", name: "Lions", club_id: null };
  let open = true;
  let squad = await squadOf("lions");
  const p = await draw(() => createElement(TeamSheet, { open, view: { at: "add" }, d: { team, squad }, viewer: { manages: true }, onView: () => undefined, onClose: () => { open = false; } }));
  const show = async () => { squad = await squadOf("lions"); await p.redraw(); };
  return {
    ...p,
    /** The page is read again. */
    show,
    close: async () => { await p.tap("close"); await show(); },
    reopen: async () => { open = true; await show(); },
  };
}

beforeEach(() => begin(["Dev Patel", "Amit Jaiswal"]));
afterEach(end);

const ELEVEN = "*Playing XI:*\n1. Asha Rao (C)\n2. Bala Iyer\n3. Chand Mia\n4. Dev Patel\n5. Esha Nair\n6. Farid Ali\n7. Gopal Das\n8. Hari Om\n9. Ivo Penn\n10. Jai Sen\n11. Kiran Bose";

describe("a list of names pasted for a team", () => {
  it("fills the squad: who is on OpenScorer is asked about, and only then does anybody go in", async () => {
    const p = await page();
    expect(p.says("way-paste")).toContain("Paste a list of names");
    await p.tap("way-paste");
    expect(p.says("sheet")).toContain("Paste a list of names");
    await p.type("names", ELEVEN);
    expect(p.says("check-names")).toBe("Check 11 names");
    await p.tap("check-names", 1_000);
    expect(p.says("sheet")).toContain("Who comes in? 10 new · 1 to decide");
    expect(line.sent).toEqual([]);
    await p.tap("decide");
    await p.tap("Dev Patel");
    expect(p.says("add-list")).toBe("Add 11 players");
    await p.tap("add-list", 2_000);
    expect(line.sent.map((sent) => sent.split(" ")[0])).toEqual(["known", "names"]);
    expect(await namesOf("lions")).toHaveLength(11);
    expect(await namesOf("lions")).toContain("Dev Patel");
    expect(said).toEqual([{ kind: "success", text: "11 players added" }]);
    // Back at the search, with who is in it now.
    expect(p.says("sheet")).toContain("Add players");
    expect(p.says("sheet")).toContain("Added: Dev Patel, Asha Rao");
    await p.show();
    await p.tap("way-paste");
    expect(p.value("names")).toBe("");
  });

  it("is pasted again as it grows: who is in the team stays out of the question", async () => {
    await ds.insert("users", [{ id: "asha", full_name: "Asha Rao" }]);
    await ds.insert("team_players", [{ id: "tp", team_id: "lions", user_id: "asha" }]);
    const p = await page();
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nAsha\nBala Iyer");
    await p.tap("check-names", 1_000);
    expect(p.says("sheet")).toContain("Already in the team: Asha Rao");
    await p.tap("decide");
    expect(p.says("sheet")).toContain('Who is "Asha"?');
    expect(p.says("Asha Rao")).toContain("In the team");
    await p.tap("Asha Rao");
    await p.tap("add-list", 1_000);
    expect(await namesOf("lions")).toEqual(["Asha Rao", "Bala Iyer"]);
    // All of them, a third time.
    await p.show();
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nBala Iyer");
    await p.tap("check-names", 1_000);
    expect(p.says("sheet")).toContain("Everybody on this list is in the team.");
  });

  it("is still there when the page was left by mistake, and closed it stays as it was", async () => {
    const left = await page();
    await left.tap("way-paste");
    await left.type("names", "Asha Rao\nBala Iyer");
    left.leave();
    const p = await page();
    expect(p.says("way-paste")).toContain("2 names are waiting there");
    await p.tap("way-paste");
    await p.tap("check-names", 1_000);
    await p.close();
    await p.reopen();
    // Opened again it begins with the search.
    await p.tap("way-paste");
    expect(p.says("add-list")).toBe("Add 2 players");
    // Step by step by the phone's own Back.
    await p.tap("phone-back");
    expect(p.has("names")).toBe(true);
    await p.tap("phone-back");
    expect(p.has("search")).toBe(true);
  });
});

describe("a list that names the people one plays with", () => {
  const mine = (name: string, ...latest: string[]) => ({ id: name.toLowerCase(), name, username: null, teams: latest.length, latest });

  it("knows them at once where nobody can be looked up, and who else has the name when one is asked about", async () => {
    await ds.insert("users", [{ id: "other", full_name: "Dev Patell" }]);
    phone.mine = [mine("Dev Patel", "Elm Row W5", "Fir Lane W4"), mine("Amit Jaiswal", "Elm Row W5")];
    line.trouble = () => "lost";
    const p = await page();
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nAmit Jaiswal");
    await p.tap("check-names", 1_000);
    expect(said).toEqual([]);
    expect(p.says("sheet")).toContain("Who comes in? 2 on OpenScorer");
    expect(p.says("line-Dev Patel")).toBe("Dev Patel Plays for Elm Row W5, Fir Lane W4");

    // Whoever has the name too could not be looked up: said, and asked for again with the next tap.
    await p.tap("line-Dev Patel");
    expect(said).toEqual([{ kind: "error", text: "Could not reach the server. Try again." }]);
    await p.tap("phone-back");
    line.trouble = () => undefined;
    await p.tap("line-Dev Patel", 25);
    expect(p.says("sheet")).toContain('Who is "Dev Patel"?');
    expect(p.says("Dev Patel")).toContain("Plays for Elm Row W5, Fir Lane W4");
    // Nobody new is made of a name before it is known who has it.
    expect(p.off("as-new")).toBe(true);
    await p.pass(600);
    expect(p.off("as-new")).toBe(false);
    await p.tap("Dev Patell");
    await p.tap("add-list", 1_000);
    expect(line.sent).toEqual(["known other,amit jaiswal"]);
  });
});

describe("a list for a team on a weak line", () => {
  it("makes nobody twice when the server did it and its answer was lost", async () => {
    const p = await page();
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nBala Iyer");
    await p.tap("check-names", 1_000);
    line.trouble = () => "unheard";
    await p.tap("add-list", 1_000);
    expect(said.at(-1)!.kind).toBe("error");
    line.trouble = () => undefined;
    await p.tap("add-list", 1_000);
    expect(await namesOf("lions")).toEqual(["Asha Rao", "Bala Iyer"]);
    expect(await ds.query("users", [])).toHaveLength(4);
    expect(said.at(-1)).toEqual({ kind: "success", text: "2 players added" });
  });
});

/** People without an account, in the team of somebody who has blocked "me". */
async function ofOthers(...names: string[]) {
  const id = (name: string) => name.toLowerCase();
  await ds.insert("teams", [{ id: "theirs", name: "Panthers", created_by: "else", roster: [] }]);
  await ds.insert("users", names.map((full_name) => ({ id: id(full_name), full_name, is_placeholder: true })));
  await ds.insert("team_players", names.map((name) => ({ id: `theirs ${name}`, team_id: "theirs", user_id: id(name) })));
  await setBlock(ds, "else", "me", true);
}

describe("somebody who may not be added to the team", () => {
  /** A list with two of them, as far as "Add 3 players". */
  async function pasted() {
    await ofOthers("Ivo Penn", "Jai Sen");
    const p = await page();
    await p.tap("way-paste");
    await p.type("names", "Ivo Penn\nBala Iyer\nJai Sen");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("Ivo Penn");
    await p.tap("Jai Sen");
    return p;
  }
  const NOT_IN = /Not added: Ivo Penn, Jai Sen\. \S/;

  it("is named with the reason, and that stays for as long as the sheet is open", async () => {
    const p = await pasted();
    await p.tap("add-list", 1_000);
    expect(await namesOf("lions")).toEqual(["Bala Iyer"]);
    // Not by a toast: that is gone before anybody misses one of many.
    expect(said).toEqual([{ kind: "success", text: "1 player added" }]);
    expect(p.says("sheet")).toContain("Added: Bala Iyer");
    expect(p.says("sheet")).toMatch(NOT_IN);
    await p.type("search", "Chand Mia", 1_000);
    await p.tap("new-player", 1_000);
    expect(p.says("sheet")).toContain("Added: Bala Iyer, Chand Mia");
    expect(p.says("sheet")).toMatch(NOT_IN);
    await p.close();
    await p.reopen();
    expect(p.says("sheet")).not.toContain("Not added");
  });

  it.each([
    ["before the answer", 0, [{ kind: "error", text: expect.stringMatching(NOT_IN) }, { kind: "success", text: "1 player added" }]],
    ["while the others still came in", 150, [{ kind: "success", text: "1 player added" }]],
  ])("is named when it is opened again after it was pulled down %s", async (_when, after, toasts) => {
    const p = await pasted();
    await p.tap("add-list", after);
    await p.tap("close", 0);
    await p.show();
    await p.pass(1_000);
    expect(said).toEqual(toasts);
    await p.reopen();
    expect(p.says("sheet")).toMatch(NOT_IN);
    // Read by now.
    await p.close();
    await p.reopen();
    expect(p.says("sheet")).not.toContain("Not added");
  });

  it("is named in a toast to who has left the page", async () => {
    const p = await pasted();
    await p.tap("add-list", 0);
    p.leave();
    await p.pass(1_000);
    expect(said[0]).toEqual({ kind: "error", text: expect.stringMatching(NOT_IN) });
  });

  it("is named so too when they were ticked", async () => {
    await ofOthers("Ivo Penn");
    phone.mine = ["Ivo Penn", "Dev Patel"].map((name) => ({ id: name.toLowerCase(), name, username: null, teams: 3, latest: ["Sunday A"] }));
    const p = await page();
    await p.tap("Ivo Penn");
    await p.tap("Dev Patel");
    const { tops } = phone;
    await p.tap("add-ticked", 1_000);
    expect(p.says("sheet")).toContain("Added: Dev Patel");
    expect(p.says("sheet")).toMatch(/Not added: Ivo Penn\. \S/);
    expect(said).toEqual([]);
    // It stands at the top, and they were ticked further down. After that it moves nothing any more.
    expect(phone.tops).toBe(tops + 1);
    await p.type("search", "Chand Mia", 1_000);
    expect(phone.tops).toBe(tops + 1);
  });
});

describe("the key that pastes", () => {
  it("takes what was copied with one tap, beside what is typed, and once", async () => {
    const p = await page();
    await p.tap("way-paste");
    phone.clipboard = "Asha Rao\nBala Iyer\n";
    await p.tap("paste");
    expect(p.says("check-names")).toBe("Check 2 names");
    await p.tap("paste");
    expect(p.value("names")).toBe("Asha Rao\nBala Iyer\n");
    phone.clipboard = "Chand Mia";
    await p.tap("paste");
    expect(p.value("names")).toBe("Asha Rao\nBala Iyer\nChand Mia");
    // Android says "null" where a picture was copied.
    for (phone.clipboard of ["", "null"]) {
      said.length = 0;
      await p.tap("paste");
      expect(said).toEqual([{ kind: "plain", text: "Nothing to paste. Copy the names first" }]);
    }
    expect(p.says("check-names")).toBe("Check 3 names");
  });
});

describe("the keyboard", () => {
  it("is up at once where typing is all one can do, and not again over a squad just filled", async () => {
    const p = await page();
    expect(p.typing()).toBe(true);
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nBala Iyer");
    await p.tap("check-names", 1_000);
    await p.tap("add-list", 1_000);
    expect(p.says("sheet")).toContain("Added: Asha Rao, Bala Iyer");
    expect(p.typing()).toBe(false);
  });

  it("stays away from people to tick", async () => {
    phone.mine = [{ id: "dev patel", name: "Dev Patel", username: null, teams: 3, latest: ["Sunday A"] }];
    const p = await page();
    expect(p.says("sheet")).toContain("Dev Patel");
    expect(p.typing()).toBe(false);
  });
});
