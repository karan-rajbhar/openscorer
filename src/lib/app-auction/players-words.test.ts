// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { addedSaid, AT_ONCE, groupsOf, headSaid, likeOf, mayOf, mergeSaid, pastedOf, placeWhy, playersOf, priceSaid, shownOf, toSend } from "../../../mobile/src/auction/setup/players-words";
import { auctionData, lot, player, sale, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import { summarise } from "~/lib/auction/summary";
import type { FoundPlayer } from "~/lib/player-search";

vi.mock("server-only", () => ({}));

const MARQUEE = { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 };
const JUNIORS = { id: "j", name: "Juniors", base_price: 100, max_per_team: null };

/** Lions ("ta") and Tigers ("tb"); Asha, Bala, Chetan and Dev in the auction. */
const at = (options: FixtureOptions = {}) => {
  const { auction, pool, results, live } = auctionData({ status: "setup", ...options });
  return { auction: auction!, pool, results, status: live?.status ?? auction!.status, sum: summarise(auction!, pool, results, live) };
};
const plain = (text: string | null) => text?.replace(/\u00a0/g, " ") ?? null;
const inTeam = [sale("p4", "Dev Patel", "ta", 500)];

describe("the list of players", () => {
  it("says before the start how many are needed, then how far it is", () => {
    expect(headSaid(at())).toEqual({ said: "4 players: enough for every team's smallest squad", short: false });
    expect(headSaid(at({ rules: { min_squad: 3 } }))).toEqual({ said: "4 players: 6 fill every team's smallest squad", short: true });
    expect(headSaid(at({ status: "live", sales: inTeam, unsold: ["p2"] })).said).toBe("1 taken · 2 to come · 1 unsold");
  });

  it("is everybody from A to Z, with where they stand", () => {
    const more = [player("p5", "Abel Roy", { category_id: "m" }), player("p6", "Ola Reed", { base_price: 700 })];
    const lines = playersOf(at({ status: "live", rules: { categories: [MARQUEE] }, more, lot: lot(), sales: [...inTeam, sale("p3", "Chetan Shah", "tb", 0)], unsold: ["p2"] }));
    expect(lines.map((l) => [l.player.name, l.end])).toEqual([["Abel Roy", "900"], ["Asha Rao", null], ["Bala Iyer", "100"], ["Chetan Shah", null], ["Dev Patel", "500"], ["Ola Reed", "700"]]);
    expect(lines.map((l) => l.note)).toEqual([
      "Marquee · No matches on OpenScorer yet",
      "Up now · All-rounder · 12 matches · 340 runs · 9 wickets",
      "Unsold so far · No matches on OpenScorer yet",
      "With Tigers · No matches on OpenScorer yet",
      "With Lions · No matches on OpenScorer yet",
      "No matches on OpenScorer yet",
    ]);
  });

  it("offers no price for who does not come back", () => {
    const [, bala] = playersOf(at({ status: "live", rules: { reoffer_unsold: false }, unsold: ["p2"] }));
    expect([bala!.note, bala!.end]).toEqual(["Unsold · No matches on OpenScorer yet", null]);
  });

  it("can be narrowed to a category, to those in none and to the unsold, where there are any", () => {
    const labels = (options: FixtureOptions) => groupsOf(at(options)).map((g) => g.label);
    expect(labels({})).toEqual([]);
    const more = [player("p5", "Abel Roy", { category_id: "m" })];
    // Nobody is in Juniors.
    expect(labels({ rules: { categories: [MARQUEE, JUNIORS] }, more })).toEqual(["All 5", "Marquee 1", "No category 4"]);
    expect(labels({ status: "live", unsold: ["p2", "p3"] })).toEqual(["All 4", "Unsold 2"]);
    // All of them are in the one group there is: nothing to choose.
    expect(labels({ rules: { categories: [MARQUEE] } })).toEqual([]);
  });

  it("is searched by name, and by what stands under it", () => {
    const of = at({ rules: { categories: [MARQUEE] }, more: [player("p5", "Abel Roy", { category_id: "m" })], sales: inTeam });
    const [all, marquee] = groupsOf(of);
    const names = (group: typeof all, query: string) => shownOf(playersOf(of), group, query).map((l) => l.player.name);
    expect(names(all, " ba ")).toEqual(["Bala Iyer"]);
    expect(names(undefined, "lions")).toEqual(["Dev Patel"]);
    expect(names(marquee, "")).toEqual(["Abel Roy"]);
    expect(names(marquee, "bala")).toEqual([]);
  });
});

describe("what can be done with a player", () => {
  const may = (options: FixtureOptions, id = "p4") => {
    const of = at(options);
    return mayOf(of, of.pool!.players.find((p) => p.id === id)!);
  };

  it("before the start: into a team, and out of it before they leave the auction", () => {
    expect(may({})).toMatchObject({ team: null, category: null, price: true, place: true, unplace: false, out: true, first: null });
    const placed = may({ sales: inTeam });
    expect(placed).toMatchObject({ team: { id: "ta", name: "Lions", price: 500 }, place: false, unplace: true, out: false });
    expect(placed.category).toBe("In a team, so the category stays");
    expect(placed.first).toBe("To leave the auction they come out of Lions first.");
  });

  it("while it runs: who has not come up can still leave, the others not", () => {
    expect(may({ status: "live" })).toMatchObject({ place: false, unplace: false, category: null, price: true, out: true, first: null });
    expect(may({ status: "live", lot: lot() }, "p1")).toMatchObject({ category: "Up now, so the category stays", out: false, merge: false, first: "They are up now. Sell or pass them first." });
    expect(may({ status: "live", unsold: ["p4"] })).toMatchObject({ category: null, price: true, out: false, first: "They came up already, so they stay in the list." });
    const sold = may({ status: "paused", sales: inTeam });
    expect(sold).toMatchObject({ unplace: false, out: false });
    expect(sold.first).toContain("Put a player back");
  });

  it("nothing changes once it is over, except who a new player turns out to be", () => {
    const made = [player("p9", "Ola Reed", { added_new: true })];
    expect(may({ status: "finished", more: made }, "p9")).toMatchObject({ price: false, place: false, out: false, merge: true, first: "The auction is over, so nothing changes here any more." });
    expect(may({ more: made }, "p9").merge).toBe(true);
    expect(may({}).merge).toBe(false);
  });

  it("says where their base price comes from", () => {
    const { auction: { rules } } = at({ rules: { categories: [MARQUEE] } });
    const said = (over: Parameters<typeof player>[2]) => plain(priceSaid(rules, player("p", "Asha Rao", over)));
    expect(said({})).toBe("200 pts, the usual one");
    expect(said({ category_id: "m" })).toBe("900 pts, as all in Marquee");
    expect(said({ category_id: "m", base_price: 1_500 })).toBe("1,500 pts, their own");
  });

  it("refuses a team before the start by the count the server goes by", () => {
    const of = at({ rules: { categories: [MARQUEE] }, sales: [{ ...sale("p1", "Asha Rao", "ta", 9_000), category_id: "m" }] });
    const why = (team: string, category_id: string | null, price: number | null) => placeWhy(of, team, { category_id }, price);
    expect([why("ta", null, 0), why("ta", null, 1_000), why("tb", "m", 9_800)]).toEqual([null, null, null]);
    expect([why("ta", null, 1_001), why("ta", "m", 0), why("tb", null, 9_900), why("gone", null, 0)]).toEqual(["purse_exceeded", "category_full", "reserve_needed", "unknown_team"]);
    expect([null, 0.5, -1, 2_000_000_000].map((price) => why("tb", null, price))).toEqual(Array(4).fill("bad_amount"));
    expect(placeWhy({ ...of, results: null }, "ta", { category_id: "m" }, 0)).toBeNull();
  });

  it("names what becomes of one who was here already", () => {
    expect(mergeSaid("Ola Read", "Ola Reed", false)).toBe("Ola Reed takes the place of Ola Read in the auction: category, price and team stay. The page made for Ola Read goes. This cannot be undone.");
    expect(mergeSaid("Ola Read", "Ola Reed", true)).toBe("Both are in the auction. Ola Reed stays, and Ola Read goes with the page made for them. This cannot be undone.");
  });
});

describe("what went in", () => {
  it("is named, the last first", () => {
    expect(addedSaid(["Asha Rao"])).toBe("Added: Asha Rao");
    expect(addedSaid(["Asha Rao", "Dev Patel"])).toBe("Added 2: Dev Patel, Asha Rao");
    expect(addedSaid(["A1", "B2", "C3", "D4", "E5"])).toBe("Added 5: E5, D4, C3 and 2 more");
  });
});

describe("a pasted name", () => {
  const known = (id: string, name: string, over: Partial<FoundPlayer> = {}): FoundPlayer => ({ id, name, ...over });
  const here = [known("p1", "Asha Rao"), known("p2", "Amit Jaiswal")];
  const names = (like: FoundPlayer[]) => like.map((p) => p.name);

  it("may be somebody in the auction or of the club by the first name alone, a stranger only by the whole of it", () => {
    expect(names(likeOf("Amit", here, []))).toEqual(["Amit Jaiswal"]);
    expect(names(likeOf("Ravi", here, [known("u1", "Ravi Kumar"), known("u2", "Ravi Menon", { clubMember: true })]))).toEqual(["Ravi Menon"]);
    expect(names(likeOf("Sandip Patil", here, [known("u1", "Sandeep Patil"), known("u2", "Sandip Patel")]))).toEqual(["Sandeep Patil"]);
    // Found again on OpenScorer, they are still one.
    expect(likeOf("Asha Rao", here, [known("p1", "Asha Rao", { matches: 12 })])).toHaveLength(1);
  });

  const as = (list: Record<string, FoundPlayer[]>) => pastedOf(Object.keys(list), (name) => list[name]!).map((line) => (typeof line.as === "string" ? line.as : line.as.id));

  it("is new where nobody is like it, and asked about where somebody is", () => {
    expect(as({ "Dev Patel": [], "Ravi Kumar": [known("u1", "Ravi Kumar")] })).toEqual(["new", "ask"]);
    // Sounds like the one above.
    expect(pastedOf(["Sandeep Patil", "Sandip Patil"], () => [])).toEqual([
      { name: "Sandeep Patil", like: [], twice: null, as: "new" },
      { name: "Sandip Patil", like: [], twice: "Sandeep Patil", as: "ask" },
    ]);
  });

  it("is the club's member of that very name without a question, unless there are two", () => {
    const member = known("u2", "Ravi Kumar", { clubMember: true });
    const stranger = known("u1", "Ravi Kumar");
    expect(as({ "ravi kumar": [stranger, member] })).toEqual(["u2"]);
    expect(as({ "Ravi Kumar": [member, { ...member, id: "u3" }] })).toEqual(["ask"]);
    expect(as({ Ravi: [member] })).toEqual(["ask"]);
  });

  it("is sent the way the server takes it: known ones, new ones together, and by itself who is somebody else", () => {
    const ravi = known("u1", "Ravi Kumar");
    expect(toSend([
      { name: "Ravi K", like: [ravi], twice: null, as: ravi },
      { name: "Dev Patel", like: [], twice: null, as: "new" },
      { name: "Ravi Kumar", like: [ravi], twice: null, as: "new" },
      { name: "Sandip Patil", like: [], twice: "Sandeep Patil", as: "new" },
      { name: "Ola Reed", like: [], twice: null, as: "out" },
      { name: "Amit", like: [ravi], twice: null, as: "ask" },
    ])).toEqual({ known: [{ name: "Ravi K", player: ravi }], fresh: ["Dev Patel"], apart: ["Ravi Kumar", "Sandip Patil"] });
  });

  it("goes in parts the server takes", async () => {
    const { MAX_ADD, MAX_NEW_AT_ONCE, MAX_PLAYER_NAME } = await import("~/lib/auction/store");
    expect(AT_ONCE.known).toBe(MAX_ADD);
    expect(AT_ONCE.fresh).toBeLessThanOrEqual(MAX_NEW_AT_ONCE);
    // A sentence is no name. Cut as the server cuts it, it is still found in the auction afterwards.
    expect(pastedOf(["x".repeat(80)], () => [])[0]!.name).toHaveLength(MAX_PLAYER_NAME);
  });
});
