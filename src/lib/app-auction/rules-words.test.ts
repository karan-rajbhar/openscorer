import { describe, expect, it } from "vitest";
import { changedRules, defaultRules } from "~/lib/auction/rules";
import type { AuctionRules, AuctionTeam, LiveDoc } from "~/lib/auction/types";
import { againSaid, amountSaid, changeOf, check, draftOf, inTurn, ladderSaid, moved, ORDERS, ownersMissing, RULE_TITLE, ruleSays, whyNotNow, type Draft, type Rule } from "../../../mobile/src/auction/setup/rules-words";

const category = (id: string, name: string, base_price = 200) => ({ id, name, base_price, max_per_team: null });
const RULES: AuctionRules = { ...defaultRules(), purse: 10_000, base_price: 200, increments: [{ from: 0, step: 100 }], min_squad: 3, max_squad: 5 };
/** An amount and its unit stay on one line. */
const plain = (text: string | null | undefined) => text?.replace(/\u00a0/g, " ");
const says = (rule: Rule, over: Partial<AuctionRules> = {}) => plain(ruleSays(rule, { ...RULES, ...over }));

describe("a rule in its row", () => {
  it("shows what it is now", () => {
    expect(says("purse")).toBe("10,000 pts");
    expect(says("base_price", { unit: "money" })).toBe("₹200");
    expect(says("unit")).toBe("Points");
    expect(says("unit", { unit: "money", currency: "$" })).toBe("Money, in $");
    expect(says("squads")).toBe("3 to 5 players");
    expect(says("squads", { min_squad: 5 })).toBe("5 players");
    expect(says("squads", { min_squad: 1, max_squad: 1 })).toBe("1 player");
    expect(says("increments")).toBe("100 pts");
    expect(says("increments", { increments: [{ from: 0, step: 100 }, { from: 1_000, step: 250 }] })).toBe("100 pts below 1,000 pts, and 250 pts from 1,000 pts");
    expect(says("order")).toBe("You choose");
    expect(says("order", { order: "random" })).toBe("Drawn by lot");
    expect(says("order", { order: "category", categories: [category("a", "Captains"), category("b", "Under 19")] })).toBe("Category by category: Captains, then Under 19");
    expect(says("order", { order: "category" })).toBe("Category by category, but there are none yet");
    expect(says("reoffer_percent")).toBe("50 percent: 100 pts instead of 200 pts");
    expect(says("reoffer_percent", { reoffer_percent: 100 })).toBe("100 percent: the same price again");
    expect(says("timer_seconds")).toBe("None");
    expect(says("timer_seconds", { timer_seconds: 15 })).toBe("15 seconds");
  });

  it("breaks no line between a figure and its unit", () => {
    const rules = { ...RULES, increments: [{ from: 0, step: 100 }, { from: 1_000, step: 250 }] };
    for (const rule of Object.keys(RULE_TITLE) as Rule[]) expect(ruleSays(rule, rules)).not.toMatch(/\d pts/);
  });
});

describe("what a save sends", () => {
  const sent = (rule: Rule, typed: Partial<Draft> = {}, rules = RULES) => changeOf(rule, { ...draftOf(rules), ...typed });

  it("is its own rule alone: another organiser's change to the others stays", () => {
    expect(sent("purse", { purse: "25,000", base_price: "7" })).toEqual({ purse: 25_000 });
    expect(sent("base_price", { base_price: "500" })).toEqual({ base_price: 500 });
    expect(sent("unit", { unit: "money", currency: "$" })).toEqual({ unit: "money", currency: "$" });
    expect(sent("unit", { unit: "points" })).toEqual({ unit: "points" });
    expect(sent("squads", { min_squad: 4 })).toEqual({ min_squad: 4, max_squad: 5 });
    expect(sent("increments", { levels: [{ from: "0", step: "50" }, { from: "1000", step: "100" }] })).toEqual({ increments: [{ from: 0, step: 50 }, { from: 1_000, step: 100 }] });
    expect(sent("reoffer_percent", { reoffer_percent: "75" })).toEqual({ reoffer_percent: 75 });
    expect(sent("timer_seconds", { timer_seconds: "20" })).toEqual({ timer_seconds: 20 });
    expect(sent("timer_seconds")).toEqual({ timer_seconds: null });
    const rules = { ...RULES, categories: [category("a", "Captains"), category("b", "Under 19")] };
    // The order alone, not the categories as this phone knew them.
    expect(sent("order", { order: "category", turns: ["b", "a"] }, rules)).toEqual({ order: "category", category_order: ["b", "a"] });
  });

  it("leaves everything as it is where nothing was touched", () => {
    const rules = { ...RULES, unit: "money" as const, owner_bidding: true, timer_seconds: 15, categories: [category("a", "Captains")] };
    for (const rule of Object.keys(RULE_TITLE) as Rule[]) expect(changedRules(rules, sent(rule, {}, rules))).toEqual(rules);
  });
});

describe("a mistake", () => {
  const wrong = (rule: Rule, typed: Partial<Draft>, rules = RULES) => check(rules, rule, { ...draftOf(rules), ...typed }).wrong;

  it("is said at its field, in the words of the check that the server runs", () => {
    expect(wrong("purse", { purse: "" })).toEqual({ field: "purse", message: "The purse is a whole amount above 0" });
    expect(wrong("base_price", { base_price: "0" })).toEqual({ field: "base_price", message: "The base price is a whole amount above 0" });
    // "Above 0" would be no answer, whatever the number of digits: a field takes fourteen.
    for (const purse of ["1200000000", "10000000000", "99999999999999"]) expect(wrong("purse", { purse })).toEqual({ field: "purse", message: "The most is 1,00,00,00,000" });
    expect(wrong("reoffer_percent", { reoffer_percent: "5" })?.field).toBe("reoffer_percent");
    // Without owners who bid there is no clock, and so no mistake in one.
    expect(wrong("timer_seconds", { timer_seconds: "400" }, { ...RULES, owner_bidding: true })).toEqual({ field: "timer_seconds", message: "The clock runs between 5 and 300 seconds" });
    expect(wrong("increments", { levels: [{ from: "0", step: "" }] })?.field).toBe("increments.0.step");
  });

  it("in the order of the levels is one too, where the server would only sort them", () => {
    const levels = ["0", "5000", "3000"].map((from) => ({ from, step: "100" }));
    expect(wrong("increments", { levels })?.field).toBe("increments.2.from");
  });

  it("is a purse below what a category starts at, and is said at the purse", () => {
    const { field, message } = wrong("purse", { purse: "4000" }, { ...RULES, categories: [category("a", "Captains", 5_000)] })!;
    expect([field, plain(message)]).toEqual(["purse", "Nobody could bid for players in Captains: they start at 5,000 pts"]);
  });

  it("can lie in another rule than the one that was changed", () => {
    expect(wrong("squads", { min_squad: 5 }, { ...RULES, purse: 900 })?.field).toBe("purse");
    expect(wrong("base_price", { base_price: "9000" })?.message).toMatch(/cannot fill their squads/);
  });
});

describe("the order of the categories", () => {
  const all = [category("a", "Captains"), category("b", "Juniors"), category("c", "Keepers")];

  it("is moved a place at a time", () => {
    expect(moved(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
  });

  it("takes in what other organisers did meanwhile: a new one is last, one that is gone is gone", () => {
    expect(inTurn(all, ["c", "x", "a"]).map((c) => c.id)).toEqual(["c", "a", "b"]);
  });
});

describe("the amounts in words", () => {
  it("say a typed one back, so that a nought too many shows", () => {
    expect(plain(amountSaid("100000", RULES))).toBe("1,00,000 pts");
    expect(plain(amountSaid("2000000", { unit: "money", currency: "₹" }))).toBe("₹20 L (₹20,00,000)");
    expect(amountSaid("", RULES)).toBeUndefined();
  });

  it("show the first bids one gets", () => {
    expect(ladderSaid([{ from: "0", step: "100" }], RULES)).toBe("200 → 300 → 400 → …");
    expect(ladderSaid([{ from: "0", step: "" }], RULES)).toBeNull();
  });

  it("show what the second time is", () => {
    expect(plain(againSaid(RULES))).toBe("A player who starts at 200 pts starts again at 100 pts.");
  });
});

describe("what has to be done first", () => {
  const live = (lot: unknown) => ({ lot }) as LiveDoc;

  it("is said while somebody is up, and once it is over", () => {
    expect(whyNotNow({ status: "setup", live: null }, "rules")).toBeNull();
    expect(whyNotNow({ status: "live", live: live(null) }, "rules")).toBeNull();
    expect(whyNotNow({ status: "live", live: live({ seq: 1 }) }, "rules")).toBe("Sell or pass the player on the block, then change the rules");
    expect(whyNotNow({ status: "finished", live: live(null) }, "categories")).toBe("The auction is over. Open it again to change its categories");
  });
});

describe("the owners", () => {
  const team = (owners: number) => ({ owners: Array.from({ length: owners }, (_, i) => ({ id: `o${i}`, name: null })) }) as AuctionTeam;

  it("are asked for while a team has none", () => {
    expect(ownersMissing([team(1), team(0), team(2)])).toBe("2 of 3 teams have an owner signed in");
    expect(ownersMissing([team(1), team(1)])).toBeNull();
    expect(ownersMissing([])).toBe("There are no teams yet");
  });
});

it("nothing here speaks of the website, or makes a pause with a dash", () => {
  const all = [...Object.values(RULE_TITLE), ...ORDERS.flat()].join(" ");
  expect(all).not.toMatch(/website|site| - |–|—/i);
});
