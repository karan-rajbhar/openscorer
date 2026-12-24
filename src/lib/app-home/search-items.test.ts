import { describe, expect, it } from "vitest";
import { clubItem, listPath, matchItem, playerItem, teamItem, tournamentItem, withOpened, type Item } from "../../../mobile/src/search/items";
import { forgetGone, forgetOpened, rememberOpened, renewOpened } from "../../../mobile/src/search/opened";
import { makeMatch } from "~/test/factories";

describe("what a search finds, as rows", () => {
  it("lead to their pages and say what tells two of a name apart", () => {
    expect(playerItem({ id: "p", full_name: "Asha Rao", username: "asha", avatar_url: null })).toMatchObject({ path: "/players/p", title: "Asha Rao", note: "@asha" });
    expect(playerItem({ id: "p", full_name: "Asha Rao", username: null, avatar_url: null }).note).toBeNull();
    expect(teamItem({ id: "t", name: "Riverside", short_name: "RIV", logo_url: "x.png" })).toMatchObject({ kind: "team", path: "/teams/t", short: "RIV", image: "x.png" });
    expect(clubItem({ id: "c", name: "Riverside CC", short_name: null, logo_url: null, location: "Hilltown" })).toMatchObject({ kind: "club", path: "/clubs/c", note: "Hilltown" });
  });

  it("say when a tournament is and how it stands", () => {
    const cup = { id: "k", name: "Summer Cup", status: "upcoming", start_date: "2020-07-04", end_date: "2020-07-05" };
    const on = (day: Date) => tournamentItem(cup, day);
    expect(on(new Date(2020, 6, 4, 9))).toMatchObject({ path: "/tournaments/k", note: "Ongoing, Sat 4 Jul 2020 to Sun 5 Jul 2020" });
    expect(on(new Date(2020, 6, 9)).note).toMatch(/^Ended, /);
    expect(tournamentItem({ ...cup, start_date: null, end_date: null }).note).toBe("Upcoming");
  });

  it("say when and where a match was", () => {
    expect(matchItem(makeMatch({ id: "m", status: "completed", scheduled_at: new Date(2020, 6, 4, 10).toISOString(), venue: " Oval " }))).toMatchObject({
      path: "/matches/m", title: "Royal Tigers v Coastal Kings", note: "Sat 4 Jul 2020, Oval",
    });
  });
});

describe("what was opened from the search", () => {
  const item = (n: number): Item => ({ kind: "team", path: `/teams/${n}`, title: `Team ${n}` });

  it("is kept with the last first, each once, six at most", () => {
    const seven = [1, 2, 3, 4, 5, 6, 7].reduce<Item[]>((before, n) => withOpened(before, item(n)), []);
    expect(seven.map((i) => i.title)).toEqual(["Team 7", "Team 6", "Team 5", "Team 4", "Team 3", "Team 2"]);
    expect(withOpened(seven, item(4)).map((i) => i.title)).toEqual(["Team 4", "Team 7", "Team 6", "Team 5", "Team 3", "Team 2"]);
  });

  // It said "Upcoming" while the tournament was played, as on the day it was opened.
  it("says when a tournament is, not how it stood that day", () => {
    const cup = { id: "k", name: "Summer Cup", status: "upcoming", start_date: "2020-07-04", end_date: "2020-07-05" };
    const [kept] = withOpened([], tournamentItem(cup, new Date(2020, 6, 1)));
    expect(kept!.note).toBe("Sat 4 Jul 2020 to Sun 5 Jul 2020");
    // Opened from there, it is kept once more.
    expect(withOpened([], kept!)[0]!.note).toBe("Sat 4 Jul 2020 to Sun 5 Jul 2020");
    expect(withOpened([], tournamentItem({ ...cup, start_date: null, end_date: null }))[0]!.note).toBe("");
  });

  it("loses what is found deleted, and nothing else", () => {
    [1, 11, 2].forEach((n) => rememberOpened(item(n)));
    forgetGone("1");
    const kept = JSON.parse(localStorage.getItem("openscorer-search-opened")!) as { state: { items: Item[] } };
    expect(kept.state.items.map((i) => i.title)).toEqual(["Team 2", "Team 11"]);
  });
});

describe("something opened from the search, whose page was read since", () => {
  const kept = () => (JSON.parse(localStorage.getItem("openscorer-search-opened")!) as { state: { items: Item[] } }).state.items;
  const asha = { id: "p", full_name: "Asha Roa", username: "asha", avatar_url: "old.jpg" };
  const cup = { id: "k", name: "Summer Cup", status: "upcoming", start_date: "2020-07-04", end_date: "2020-07-05" };

  // The old file is deleted: of one's own photo there were only the letters left, under the old name.
  it("has the new name and picture there, in its place", () => {
    forgetOpened();
    [playerItem(asha), teamItem({ id: "t", name: "Riverside", short_name: "RIV", logo_url: null }), tournamentItem(cup)].forEach(rememberOpened);
    renewOpened(playerItem({ ...asha, full_name: "Asha Rao", avatar_url: "new.jpg" }));
    renewOpened(tournamentItem({ ...cup, name: "Winter Cup" }));
    expect(kept().map((i) => [i.title, i.note ?? null, i.image ?? null])).toEqual([
      ["Winter Cup", "Sat 4 Jul 2020 to Sun 5 Jul 2020", null],
      ["Riverside", null, null],
      ["Asha Rao", "@asha", "new.jpg"],
    ]);
  });

  it("is not put there by its page alone, and nothing is written for what is the same", () => {
    forgetOpened();
    rememberOpened(playerItem(asha));
    localStorage.removeItem("openscorer-search-opened");
    renewOpened(playerItem(asha));
    renewOpened(playerItem({ ...asha, id: "q" }));
    expect(localStorage.getItem("openscorer-search-opened")).toBeNull();
  });
});

describe("the way to all of a kind", () => {
  it("takes the words along, whatever is in them", () => {
    expect(listPath("players", "o'neil & sons")).toBe("/players?q=o'neil%20%26%20sons");
  });
});
