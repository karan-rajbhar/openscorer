// @vitest-environment node
import { useState, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SetupTeam } from "~/app/matches/create/match-setup";
import { setBlock } from "~/lib/blocks/store";
import { begin, draw, ds, end, line, namesOf, phone, said } from "../app-teams/__fixtures__/squad-phone";

const { PlayersSheet } = (await import("../../../mobile/src/new-match/players-sheet" as string)) as { PlayersSheet: ComponentType<Record<string, unknown>> };
const { withAdded } = (await import("../../../mobile/src/new-match/who-can-join" as string)) as { withAdded: (team: SetupTeam, added?: { id: string; name: string }[]) => SetupTeam };

/** The players of both sides of a new match, a sheet for one of them at a time. */
function Match({ open, side, may, onClose }: { open: boolean; side: 1 | 2; may: boolean; onClose: () => void }) {
  const [added, setAdded] = useState<Record<string, { id: string; name: string }[]>>({});
  const team = (id: string, name: string) => withAdded({ id, name, player_count: 0, player_ids: [], players: [] }, added[id]);
  const joined = (id: string, people: { id: string; name: string }[]) => setAdded((all) => ({ ...all, [id]: [...(all[id] ?? []), ...people] }));
  return <PlayersSheet open={open} side={side} onClose={onClose} m={{ uid: "me", online: true, teams: [], sides: { 1: team("lions", "Lions"), 2: team("tigers", "Tigers") }, mayAddTo: () => may, joined }} />;
}
async function page({ may = true } = {}) {
  let side: 1 | 2 = 1;
  let open = false;
  const p = await draw(() => <Match open={open} side={side} may={may} onClose={() => { open = false; }} />);
  return {
    ...p,
    open: async (n: 1 | 2) => { side = n; open = true; await p.redraw(); },
    close: async () => { await p.tap("close"); await p.redraw(); },
  };
}

beforeEach(() => begin(["Dev Patel"]));
afterEach(end);

describe("a list of names pasted for a side of a new match", () => {
  it("fills it, and the match counts them at once", async () => {
    const p = await page();
    await p.open(1);
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nBala Iyer\nDev Patel");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("Dev Patel");
    await p.tap("add-list", 1_000);
    expect(await namesOf("lions")).toEqual(["Asha Rao", "Bala Iyer", "Dev Patel"]);
    expect(said).toEqual([{ kind: "success", text: "3 players added" }]);
    expect(p.says("sheet")).toContain("Lions 3 players. Others can join while you score.");
    expect(p.says("sheet")).toContain("Dev Patel, Asha Rao, Bala Iyer");
    expect(p.has("search")).toBe(true);
  });

  it("is kept for each side by itself, and goes into the one it was pasted for", async () => {
    const p = await page();
    await p.open(1);
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nBala Iyer");
    await p.close();
    await p.open(2);
    // Opened like any other sheet: it is there before it is up.
    expect(p.fades()).toBe(false);
    expect(p.says("sheet")).toContain("Tigers");
    expect(p.says("way-paste")).toContain("From WhatsApp or a note");
    await p.tap("way-paste");
    await p.type("names", "Chand Mia");
    await p.tap("check-names", 1_000);
    await p.tap("add-list", 1_000);
    expect(await namesOf("tigers")).toEqual(["Chand Mia"]);
    await p.close();
    await p.open(1);
    expect(p.says("way-paste")).toContain("2 names are waiting there");
    await p.tap("way-paste");
    expect(p.value("names")).toBe("Asha Rao\nBala Iyer");
    expect(await namesOf("lions")).toEqual([]);
  });

  it("goes in once when no answer came, and it is sent again", async () => {
    const p = await page();
    await p.open(1);
    await p.tap("way-paste");
    await p.type("names", "Asha Rao\nBala Iyer");
    await p.tap("check-names", 1_000);
    line.trouble = () => "unheard";
    await p.tap("add-list", 1_000);
    line.trouble = () => undefined;
    await p.tap("add-list", 1_000);
    expect(p.says("sheet")).toContain("Lions 2 players.");
    expect(await namesOf("lions")).toEqual(["Asha Rao", "Bala Iyer"]);
  });

  it("is only for who may add players to that side", async () => {
    const p = await page({ may: false });
    await p.open(1);
    expect(p.says("sheet")).toContain("Lions");
    expect(p.has("way-paste")).toBe(false);
  });
});

it("names who could not be added, and why, for as long as the sheet is open", async () => {
  // Whoever leads the two players' team has blocked this scorer.
  await ds.insert("teams", [{ id: "theirs", name: "Panthers", created_by: "else", roster: [] }]);
  await ds.insert("users", ["ivo", "jai"].map((id) => ({ id, full_name: id === "ivo" ? "Ivo Penn" : "Jai Sen", is_placeholder: true })));
  await ds.insert("team_players", ["ivo", "jai"].map((id) => ({ id: `theirs ${id}`, team_id: "theirs", user_id: id })));
  await setBlock(ds, "else", "me", true);
  phone.mine = [{ id: "jai", name: "Jai Sen", username: null, teams: 3, latest: ["Sunday A"] }];
  const p = await page();
  await p.open(1);
  await p.tap("way-paste");
  await p.type("names", "Ivo Penn\nBala Iyer");
  await p.tap("check-names", 1_000);
  await p.tap("decide");
  await p.tap("Ivo Penn");
  await p.tap("add-list", 1_000);
  // Not by a toast: that is gone before anybody misses one of many.
  expect(said).toEqual([{ kind: "success", text: "1 player added" }]);
  expect(p.says("sheet")).toMatch(/Lions 1 player\. .* Bala Iyer *Not added: Ivo Penn\. This player cannot be added\./);
  // Ticked, it is the same.
  await p.tap("tick-Jai Sen");
  await p.tap("add-ticked", 1_000);
  expect(p.says("sheet")).toMatch(/Not added: Ivo Penn, Jai Sen\. \S/);
  expect(said).toHaveLength(1);
  await p.close();
  await p.open(2);
  expect(p.says("sheet")).not.toContain("Not added");
  await p.close();
  await p.open(1);
  expect(p.says("sheet")).not.toContain("Not added");
});

it("takes whom a pasted name means from the people one plays with, and asks where they are on the other side already", async () => {
  phone.mine = [{ id: "dev patel", name: "Dev Patel", username: null, teams: 2, latest: ["Elm Row W5", "Fir Lane W4"] }];
  const p = await page();
  const check = async () => {
    await p.tap("way-paste");
    await p.type("names", "Dev Patel");
    await p.tap("check-names", 1_000);
  };
  await p.open(1);
  await check();
  expect(p.says("line-Dev Patel")).toBe("Dev Patel Plays for Elm Row W5, Fir Lane W4");
  await p.tap("add-list", 1_000);
  expect(await namesOf("lions")).toEqual(["Dev Patel"]);
  await p.close();
  // Nobody plays for both: this one may be somebody else.
  await p.open(2);
  await check();
  expect(p.says("line-Dev Patel")).toContain("Is this Dev Patel? Decide");
});

it("has the keyboard up for a side without anybody, unless there are people to tick", async () => {
  const p = await page();
  await p.open(1);
  expect(p.typing()).toBe(true);
  await p.tap("way-paste");
  await p.type("names", "Asha Rao");
  await p.tap("check-names", 1_000);
  await p.tap("add-list", 1_000);
  // Who is in it is there to read.
  expect(p.typing()).toBe(false);
  await p.close();
  phone.mine = [{ id: "dev patel", name: "Dev Patel", username: null, teams: 3, latest: ["Sunday A"] }];
  await p.open(2);
  expect(p.has("tick-Dev Patel")).toBe(true);
  expect(p.typing()).toBe(false);
});
