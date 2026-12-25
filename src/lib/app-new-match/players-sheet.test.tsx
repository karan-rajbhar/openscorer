// @vitest-environment node
import { createElement, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SetupTeam } from "~/app/matches/create/match-setup";
import { begin, draw, end, line, namesOf, said } from "../app-teams/__fixtures__/squad-phone";

const { PlayersSheet } = (await import("../../../mobile/src/new-match/players-sheet" as string)) as { PlayersSheet: ComponentType<Record<string, unknown>> };
const { withAdded } = (await import("../../../mobile/src/new-match/who-can-join" as string)) as { withAdded: (team: SetupTeam, added?: { id: string; name: string }[]) => SetupTeam };

/** The players of both sides of a new match, a sheet for one of them at a time. */
async function page({ may = true } = {}) {
  const added: Record<string, { id: string; name: string }[]> = {};
  const team = (id: string, name: string) => withAdded({ id, name, player_count: 0, player_ids: [], players: [] }, added[id]);
  let side: 1 | 2 = 1;
  let open = false;
  const p = await draw(() => createElement(PlayersSheet, {
    open, side, onClose: () => { open = false; },
    m: { uid: "me", online: true, teams: [], sides: { 1: team("lions", "Lions"), 2: team("tigers", "Tigers") }, mayAddTo: () => may, joined: (id: string, people: { id: string; name: string }[]) => { added[id] = [...(added[id] ?? []), ...people]; } },
  }));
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
    await p.redraw();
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
    await p.redraw();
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
