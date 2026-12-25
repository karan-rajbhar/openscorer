// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { addedSaid, AT_ONCE, fullSaid, groupsOf, headSaid, heldBack, inOf, inSaid, isIn, keepSaid, lineSaid, listSaid, mayOf, mergeSaid, outSaid, partSaid, pastedOf, placeWhy, playersOf, playersSaid, priceSaid, shownOf, toSend, twiceSaid, type Pasted } from "../../../mobile/src/auction/setup/players-words";
import { auctionData, lot, player, sale, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import { summarise } from "~/lib/auction/summary";
import type { FoundPlayer } from "~/lib/player-search";

vi.mock("server-only", () => ({}));

const MARQUEE = { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 };
const JUNIORS = { id: "j", name: "Juniors", base_price: 100, max_per_team: null };

/** Lions ("ta") and Tigers ("tb"); Asha, Bala, Chetan and Dev in the auction. */
const at = (options: FixtureOptions = {}) => {
  const { auction, pool, results, live } = auctionData({ status: "setup", ...options });
  return { auction: auction!, pool, results, live, status: live?.status ?? auction!.status, sum: summarise(auction!, pool, results, live) };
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

  it("says that another category ends the Undo that would bring them up again", () => {
    const passed = (player_id: string): FixtureOptions => ({ status: "live", unsold: ["p3", "p4"], last: { seq: 1, player_id, name: "", outcome: "unsold", team_id: null, price: null, at: "" }, undo: 1 });
    expect(may(passed("p4")).undo).toBe("With another category, Undo no longer brings them up again.");
    expect(may(passed("p3")).undo).toBeNull();
    expect(may({ ...passed("p4"), undo: null }).undo).toBeNull();
    // In a team they keep their category: nothing to say.
    expect(may({ ...passed("p4"), unsold: [], sales: inTeam }).undo).toBeNull();
  });

  it("nothing changes once it is over, except who a new player turns out to be", () => {
    const made = [player("p9", "Ola Reed", { added_new: true })];
    expect(may({ status: "finished", more: made }, "p9")).toMatchObject({ price: false, place: false, out: false, merge: true, first: null });
    expect(may({ status: "finished" })).toMatchObject({ price: false, place: false, out: false, merge: false, first: "The auction is over, so nothing changes here any more." });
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

  it("names who was left out, those with one reason together", () => {
    const team = "Plays for a team you do not run";
    expect(outSaid([{ name: "Asha Rao", reason: team }, { name: "Ola Reed", reason: "No longer there" }, { name: "Dev Patel", reason: team }])).toEqual([
      "Not added: Asha Rao, Dev Patel. Plays for a team you do not run",
      "Not added: Ola Reed. No longer there",
    ]);
  });

  it("says how far it came when a part of them failed", () => {
    expect(partSaid(100, 150, 50)).toBe("100 of 150 are in. Go on with the rest.");
    expect(partSaid(150, 150, 0)).toBe("150 players added");
    expect([playersSaid(1), playersSaid(16)]).toEqual(["1 player", "16 players"]);
  });

  it("is no more than an auction holds, which is said before the tap", async () => {
    const { MAX_POOL } = await import("~/lib/auction/store");
    expect(fullSaid(MAX_POOL - 10, 10)).toBeNull();
    expect(fullSaid(MAX_POOL - 10, 12)).toBe(`An auction holds up to ${MAX_POOL} players: 2 too many.`);
  });
});

const known = (id: string, name: string, over: Partial<FoundPlayer> = {}): FoundPlayer => ({ id, name, ...over });
const here = [known("p1", "Asha Rao"), known("p2", "Amit Jaiswal")];
/** Each name with whom a search of OpenScorer finds for it. */
const pasted = (found: Record<string, FoundPlayer[]>) => pastedOf(Object.keys(found), here, (name) => found[name]!);

describe("a pasted name", () => {
  const as = (found: Record<string, FoundPlayer[]>) => pasted(found).map((line) => (typeof line.as === "string" ? line.as : line.as.id));
  const likes = (name: string, found: FoundPlayer[] = []) => pasted({ [name]: found })[0]!.like.map((p) => p.name);

  it("may be somebody in the auction or of the club by the first name alone, a stranger only by the whole of it", () => {
    expect(likes("Amit")).toEqual(["Amit Jaiswal"]);
    expect(likes("Ravi", [known("u1", "Ravi Kumar"), known("u2", "Ravi Menon", { clubMember: true })])).toEqual(["Ravi Menon"]);
    expect(likes("Sandip Patil", [known("u1", "Sandeep Patil"), known("u2", "Sandip Patel")])).toEqual(["Sandeep Patil"]);
    // Found again on OpenScorer, they are still one.
    expect(likes("Amit", [known("p2", "Amit Jaiswal", { clubMember: true })])).toEqual(["Amit Jaiswal"]);
  });

  it("is new where nobody is like it, and asked about where somebody is", () => {
    expect(as({ "Dev Patel": [], "Ravi Kumar": [known("u1", "Ravi Kumar")], Amit: [] })).toEqual(["new", "ask", "ask"]);
    expect(pasted({ "Sandeep Patil": [], "Sandip Patil": [] })).toEqual([
      { name: "Sandeep Patil", like: [], why: null, as: "new" },
      { name: "Sandip Patil", like: [], why: "Sandeep Patil is in your list too.", as: "ask" },
    ]);
  });

  it("is whoever is in the auction by that very name: a list grows, and is pasted again", () => {
    const [line, other] = pasted({ "asha rao": [known("u7", "Asha Rao")], "Dev Patel": [] });
    expect(line!.as).toMatchObject({ id: "p1" });
    expect([isIn(line!, inOf(here)), isIn(other!, inOf(here))]).toEqual([true, false]);
    // Another organiser has put them in meanwhile.
    expect(isIn(other!, inOf([...here, known("p9", "Dev Patel")]))).toBe(true);
    // Somebody else of the same name, as the organiser has said.
    expect(isIn({ name: "Asha Rao", like: here, why: null, as: "new" }, inOf(here))).toBe(false);
    expect(isIn({ name: "Ola Reed", like: [], why: null, as: "new", went: true }, inOf(here))).toBe(true);
  });

  it("is the club's member of that very name without a question, unless there are two", () => {
    const member = known("u2", "Ravi Kumar", { clubMember: true });
    const stranger = known("u1", "Ravi Kumar");
    expect(as({ "ravi kumar": [stranger, member] })).toEqual(["u2"]);
    expect(as({ "Ravi Kumar": [member, { ...member, id: "u3" }] })).toEqual(["ask"]);
    expect(as({ Ravi: [member] })).toEqual(["ask"]);
  });
});

describe("a pasted list", () => {
  it("is sent the way the server takes it: known ones, new ones together, and by itself who is somebody else", () => {
    const ravi = known("u1", "Ravi Kumar");
    expect(toSend([
      { name: "Ravi K", like: [ravi], why: null, as: ravi },
      { name: "Dev Patel", like: [], why: null, as: "new" },
      { name: "Ravi Kumar", like: [ravi], why: null, as: "new" },
      { name: "Sandip Patil", like: [], why: "Sandeep Patil is in your list too.", as: "new" },
      { name: "Ola Reed", like: [], why: null, as: "out" },
      { name: "Amit", like: [ravi], why: null, as: "ask" },
    ])).toEqual({ known: [{ name: "Ravi K", player: ravi }], fresh: ["Dev Patel"], apart: ["Ravi Kumar", "Sandip Patil"] });
  });

  it("is one player, by whichever of two names in the list", () => {
    const ravi = known("u1", "Ravi Kumar");
    expect(toSend([{ name: "Ravi", like: [ravi], why: null, as: ravi }, { name: "Ravi K", like: [ravi], why: null, as: ravi }]).known).toEqual([{ name: "Ravi", player: ravi }]);
  });

  it("is asked about where the server knows somebody like it, and is in where an answer was lost", () => {
    expect(heldBack([
      { name: "Dev Patel", reason: "Dev Patel is already in the pool" },
      { name: "Sandip Patil", reason: "Sandeep Patil is already in the pool" },
      { name: "Ola Reed", reason: "Ola Reed is already on OpenScorer: add them by search, or this name on its own if it is someone else" },
    ])).toEqual([{ name: "Sandip Patil", why: "Sandeep Patil is already in the auction." }, { name: "Ola Reed", why: "Ola Reed is already on OpenScorer." }]);
  });

  it("keeps what the organiser said of it when the list is changed", () => {
    const [before] = pasted({ Amit: [] });
    const [amit, dev] = keepSaid(pasted({ Amit: [], "Dev Patel": [] }), [{ ...before!, as: "new", said: true, went: true }]);
    expect(amit).toMatchObject({ name: "Amit", as: "new", said: true, went: true });
    expect(dev!.as).toBe("new");
    // Found by the phone and not said by anybody: looked at anew.
    expect(keepSaid(pasted({ Amit: [] }), [{ ...before!, as: "new" }])[0]!.as).toBe("ask");
  });

  it("says of the list what becomes of it", () => {
    const ravi = known("u1", "Ravi Kumar");
    const line = (as: Pasted["as"], like: FoundPlayer[] = []): Pasted => ({ name: "Ravi K", like, why: null, as });
    expect(listSaid([line("new"), line("new"), line(ravi), line("ask")])).toBe("2 new · 1 on OpenScorer · 1 to decide");
    expect(listSaid([line("out")])).toBe("1 left out");
    expect(lineSaid(line("new"))).toBe("New on OpenScorer");
    expect(lineSaid(line({ ...ravi, matches: 12 }))).toBe('"Ravi K" in your list · 12 matches');
    expect(lineSaid({ ...line({ ...ravi, matches: 12 }), name: "ravi kumar" })).toBe("12 matches");
    expect(lineSaid(line("ask", [ravi]))).toBe("Is this Ravi Kumar?");
    expect(lineSaid(line("ask", [ravi, ravi]))).toBe("May be one of 2 players");
    expect(lineSaid({ ...line("ask"), why: "Ravi Kumar is in your list too." })).toBe("Ravi Kumar is in your list too.");
    expect(lineSaid(line("out"))).toBe("Left out");
    expect(inSaid(["Asha Rao", "Bala Iyer"])).toBe("Already in the auction: Asha Rao, Bala Iyer");
    expect(inSaid(Array.from({ length: 12 }, (_, i) => `A${i}`))).toBe("Already in the auction: A0, A1, A2, A3, A4, A5, A6, A7 and 4 more");
    expect(inSaid(["Asha Rao"], "the team")).toBe("Already in the team: Asha Rao");
    // Called the auction there too, as it always was.
    expect(inSaid(["Asha Rao"], "the pool")).toBe("Already in the auction: Asha Rao");
    expect(twiceSaid(["Ravi"])).toBe("Twice in your list, and added once: Ravi. If they are two people, add the other one by name.");
  });

  it("goes in parts the server takes", async () => {
    const { MAX_ADD } = await import("~/lib/auction/store");
    const { MAX_NEW_AT_ONCE, MAX_PLAYER_NAME } = await import("~/lib/auction/new-names");
    expect(AT_ONCE.known).toBe(MAX_ADD);
    expect(AT_ONCE.fresh).toBeLessThanOrEqual(MAX_NEW_AT_ONCE);
    // A sentence is no name. Cut as the server cuts it, it is still found in the auction afterwards.
    expect(pastedOf(["x".repeat(80)], [], () => [])[0]!.name).toHaveLength(MAX_PLAYER_NAME);
  });

  it("is not compared with everybody: two hundred names and a full auction are looked at in a moment", () => {
    const full = Array.from({ length: 400 }, (_, i) => known(`p${i}`, `Player${String.fromCharCode(97 + (i % 26))}${i} Rao`));
    const compared = vi.spyOn(String.prototype, "normalize");
    pastedOf(Array.from({ length: 200 }, (_, i) => `Somebody${i} Iyer`), full, () => []);
    const times = compared.mock.calls.length;
    compared.mockRestore();
    // Each name by itself once or a few times, not each with each (80,000).
    expect(times).toBeLessThan(4_000);
  });
});
