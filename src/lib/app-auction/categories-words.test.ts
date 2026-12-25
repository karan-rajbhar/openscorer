import { describe, expect, it } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionRules, PoolPlayer } from "~/lib/auction/types";
import { categoryPath, categorySays, checkCategory, choices, formOf, inItSaid, leftSaid, putSaid, stuckOf, withoutSaid, type Form } from "../../../mobile/src/auction/setup/categories-words";

const captains = { id: "a", name: "Captains", base_price: 5_000, max_per_team: 2 };
const juniors = { id: "b", name: "Juniors", base_price: 200, max_per_team: null };
const RULES: AuctionRules = { ...defaultRules(), purse: 10_000, base_price: 200, min_squad: 3, max_squad: 5, categories: [captains, juniors] };
/** An amount and its unit stay on one line. */
const plain = (text: string | null) => text?.replace(/\u00a0/g, " ");
const player = (id: string, name: string, over: Partial<PoolPlayer> = {}): PoolPlayer => ({ id, name, username: null, avatar_url: null, role: null, batting_hand: null, bowling_style: null, category_id: null, base_price: null, stats: null, ...over });

describe("a category in a row", () => {
  it("says where bidding starts, the most for a team and who is in it", () => {
    expect(plain(categorySays(captains, RULES, 6))).toBe("from 5,000 pts · at most 2 a team · 6 players");
    expect(plain(categorySays(juniors, RULES, 1))).toBe("from 200 pts · 1 player");
    expect(plain(categorySays(juniors, RULES, 0))).toBe("from 200 pts · nobody in it yet");
    expect(plain(categorySays(captains, RULES))).toBe("from 5,000 pts · at most 2 a team");
  });

  it("has a page of its own, and one to choose its players", () => {
    expect(categoryPath("t1", "a")).toBe("/tournaments/t1/auction/category?category=a");
    expect(categoryPath("t1", "a", "category-players")).toBe("/tournaments/t1/auction/category-players?category=a");
  });
});

describe("a category as it is typed", () => {
  const typed = (of: Partial<Form>, id: string | null = null) => checkCategory(RULES, id, { ...formOf(null, RULES), ...of });

  it("begins with the usual base price and no limit", () => {
    expect(formOf(null, RULES)).toEqual({ name: "", base_price: "200", max_per_team: "" });
    expect(formOf(captains, RULES)).toEqual({ name: "Captains", base_price: "5000", max_per_team: "2" });
  });

  it("goes out whole, and as the one that is there where it is changed", () => {
    expect(typed({ name: "Keepers", max_per_team: "1" })).toEqual({ change: { category: { id: "", name: "Keepers", base_price: 200, max_per_team: 1 } }, there: false, wrong: null });
    expect(typed({ name: "Under 19" }, "b").change).toEqual({ category: { id: "b", name: "Under 19", base_price: 200, max_per_team: null } });
  });

  it("says a mistake at its field, in the words of the check that the server runs", () => {
    expect(typed({}).wrong).toEqual({ field: "name", message: "Give each category a name" });
    expect(typed({ name: "captains" }).wrong).toEqual({ field: "name", message: "Use each category name once" });
    // The other one of that name comes later in the list: it is still this field.
    expect(typed({ name: "Juniors" }, "a").wrong?.field).toBe("name");
    expect(typed({ name: "Keepers", base_price: "" }).wrong?.field).toBe("base_price");
    const dear = typed({ name: "Keepers", base_price: "10001" }).wrong;
    expect([dear?.field, plain(dear?.message ?? null)]).toEqual(["base_price", "Nobody could bid: a team has 10,000 pts to spend"]);
    // Never sent as "none": that would lift the limit.
    // A number too large is a whole one too: that would be no answer.
    for (const max_per_team of ["0", "50"]) expect(typed({ name: "Keepers", max_per_team }).wrong).toEqual({ field: "max_per_team", message: "A category's limit is between 1 and 40 players" });
    expect(typed({ name: "Keepers", max_per_team: "x" }).wrong?.field).toBe("max_per_team");
  });

  it("is there already where all of it is the same: that is no mistake, and nothing to send", () => {
    const same = { name: "Captains ", base_price: "5,000", max_per_team: "2" };
    expect(typed(same)).toMatchObject({ there: true, wrong: null });
    expect(typed(same, "a")).toMatchObject({ there: true, wrong: null });
    expect(typed(same, "b")).toMatchObject({ there: false, wrong: { field: "name" } });
    expect(typed({ ...same, base_price: "4,000" })).toMatchObject({ there: false, wrong: { field: "name" } });
    // What is no number is not "none".
    expect(typed({ name: "Juniors", max_per_team: "x" }, "b")).toMatchObject({ there: false, wrong: { field: "max_per_team" } });
  });

  it("that is gone by now cannot be changed", () => {
    expect(typed({ name: "Keepers" }, "gone").wrong).toEqual({ field: null, message: "This category has been removed" });
  });
});

describe("the players to choose from", () => {
  const players = [player("p1", "Asha", { category_id: "a" }), player("p2", "Bala"), player("p3", "Chitra", { category_id: "b" }), player("p4", "Dev"), player("p5", "Esha", { role: "batter" }), player("p6", "Farid", { category_id: "gone" })];
  const stuck = new Map([["p4", "In Lions"]]);
  const heads = (typed = "") => choices(RULES, players, "a", stuck, typed).map((g) => [g.title, g.free, g.players.map((p) => `${p.name}${p.note && `: ${p.note}`}`)]);

  it("come first where they are in no category, then out of another one, then who cannot move and why", () => {
    expect(heads()).toEqual([
      ["In no category", true, ["Bala", "Esha: Batter", "Farid"]],
      ["In another category", true, ["Chitra: In Juniors now"]],
      ["These stay where they are", false, ["Asha: In it already", "Dev: In Lions"]],
    ]);
  });

  it("are found by a part of their name, also who cannot move", () => {
    expect(heads("ch")).toEqual([["In another category", true, ["Chitra: In Juniors now"]]]);
    expect(heads("DEV")).toEqual([["These stay where they are", false, ["Dev: In Lions"]]]);
    expect(heads("nobody")).toEqual([]);
  });

  it("cannot move once they are in a team, nor while they are up", () => {
    const now = { sum: { teams: [{ team: { name: "Lions" }, players: [{ id: "p4" }] }] }, live: { lot: { player_id: "p2" } } } as unknown as Parameters<typeof stuckOf>[0];
    expect([...stuckOf(now)]).toEqual([["p4", "In Lions"], ["p2", "On the block"]]);
  });
});

describe("a player in a category", () => {
  it("is told with a price of their own, as that one counts", () => {
    expect(inItSaid(RULES, player("p1", "Asha", { category_id: "a", role: "batter" }))).toBe("Batter");
    expect(plain(inItSaid(RULES, player("p1", "Asha", { category_id: "a", base_price: 900 })))).toBe("Starts at 900 pts, a price of their own");
    // First: it is about the key beside it.
    expect(inItSaid(RULES, player("p1", "Asha", { category_id: "a", role: "batter" }), true)).toBe("If you take them out, Undo no longer brings them back · Batter");
  });
});

describe("what is done", () => {
  it("is said on the key, and who stayed where they were", () => {
    expect(putSaid(5, "Captains")).toBe("Put 5 players in Captains");
    expect(putSaid(1, "Captains")).toBe("Put 1 player in Captains");
    expect(leftSaid([{ name: "Dev", reason: "Already in a team" }, { name: "Bala", reason: "On the block" }])).toBe("Not moved: Dev (already in a team), Bala (on the block)");
  });

  it("is said before a category is deleted, with what becomes of its players", () => {
    expect(withoutSaid(0, RULES)).toBe("Nobody is in it.");
    expect(plain(withoutSaid(1, RULES))).toBe("Its player goes to no category, and their bidding starts at the usual 200 pts unless they have a price of their own.");
    expect(plain(withoutSaid(6, RULES))).toBe("Its 6 players go to no category, and their bidding starts at the usual 200 pts unless they have a price of their own.");
  });
});
