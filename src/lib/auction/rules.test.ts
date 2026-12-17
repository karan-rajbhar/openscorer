// @vitest-environment node
import { describe, expect, it } from "vitest";
import { formatAmount, playersText, typedAmount } from "./format";
import {
  basePriceOf,
  bidRefusal,
  cleanRules,
  defaultRules,
  floorPrice,
  holdRefusal,
  nextBidOf,
  standingOf,
  stepAt,
  teamTotals,
} from "./rules";
import {
  AuctionError,
  type AuctionRules,
  type LiveLot,
  type LiveTeam,
  type Sale,
} from "./types";

function rules(over: Partial<AuctionRules> = {}): AuctionRules {
  return {
    ...defaultRules(),
    purse: 10_000,
    base_price: 200,
    increments: [
      { from: 0, step: 100 },
      { from: 1_000, step: 250 },
    ],
    min_squad: 11,
    max_squad: 15,
    ...over,
  };
}

function team(over: Partial<LiveTeam> = {}): LiveTeam {
  return { id: "t1", spent: 0, count: 0, cats: {}, ...over };
}

function lot(over: Partial<LiveLot> = {}): LiveLot {
  return {
    seq: 1,
    player_id: "p1",
    name: "Asha",
    category_id: null,
    base: 200,
    reoffer: false,
    bids: 0,
    amount: null,
    team_id: null,
    deadline: null,
    opened_at: "2026-12-16T10:00:00.000Z",
    recent: [],
    ...over,
  };
}

function sale(over: Partial<Sale>): Sale {
  return {
    player_id: "p",
    name: "P",
    team_id: "t1",
    price: 100,
    lot: 1,
    kind: "bid",
    category_id: null,
    at: "2026-12-16T10:00:00.000Z",
    ...over,
  };
}

describe("default rules", () => {
  it("are valid as they stand", () => {
    expect(cleanRules(defaultRules())).toEqual(defaultRules());
  });

  it("show points until the organiser picks money", () => {
    expect(defaultRules().unit).toBe("points");
  });
});

describe("cleanRules", () => {
  it("keeps the slabs in order and starts them at zero", () => {
    const clean = cleanRules(
      rules({
        increments: [
          { from: 1_000, step: 250 },
          { from: 0, step: 100 },
        ],
      }),
    );
    expect(clean.increments).toEqual([
      { from: 0, step: 100 },
      { from: 1_000, step: 250 },
    ]);
    expect(() =>
      cleanRules(rules({ increments: [{ from: 500, step: 100 }] })),
    ).toThrow(AuctionError);
  });

  it("refuses a squad the purse cannot fill at base price", () => {
    // 11 players at 200 each is 2,200.
    expect(() => cleanRules(rules({ purse: 2_000 }))).toThrow(/purse/i);
    expect(cleanRules(rules({ purse: 2_200 })).purse).toBe(2_200);
  });

  it("refuses a largest squad below the smallest", () => {
    expect(() => cleanRules(rules({ min_squad: 12, max_squad: 11 }))).toThrow(
      AuctionError,
    );
  });

  it("refuses amounts that are not whole and positive", () => {
    expect(() => cleanRules(rules({ base_price: 0 }))).toThrow(AuctionError);
    expect(() => cleanRules(rules({ purse: 1000.5 }))).toThrow(AuctionError);
    expect(() =>
      cleanRules(rules({ increments: [{ from: 0, step: 0 }] })),
    ).toThrow(AuctionError);
  });

  it("names categories once each and gives each an id", () => {
    const clean = cleanRules(
      rules({
        categories: [
          { id: "", name: "  Marquee ", base_price: 1_000, max_per_team: 2 },
          { id: "b", name: "Standard", base_price: 200, max_per_team: null },
        ],
      }),
    );
    expect(clean.categories.map((c) => c.name)).toEqual([
      "Marquee",
      "Standard",
    ]);
    expect(clean.categories[0]!.id).not.toBe("");
    expect(clean.categories[1]!.id).toBe("b");
    expect(() =>
      cleanRules(
        rules({
          categories: [
            { id: "a", name: "Gold", base_price: 500, max_per_team: null },
            { id: "b", name: "gold", base_price: 500, max_per_team: null },
          ],
        }),
      ),
    ).toThrow(/once/i);
  });

  it("keeps money's sign short and falls back to the rupee", () => {
    expect(cleanRules(rules({ unit: "money", currency: " $ " })).currency).toBe(
      "$",
    );
    expect(cleanRules(rules({ unit: "money", currency: "" })).currency).toBe(
      "₹",
    );
  });

  it("drops the clock when owners do not bid from their phones", () => {
    const clean = cleanRules(
      rules({ owner_bidding: false, timer_seconds: 20, auto_close: true }),
    );
    expect(clean.timer_seconds).toBeNull();
    expect(clean.auto_close).toBe(false);
  });

  it("does not take input that is no rules at all", () => {
    expect(() => cleanRules(null)).toThrow(AuctionError);
    expect(() => cleanRules("rules")).toThrow(AuctionError);
  });
});

describe("increments", () => {
  it("take the step of the slab the bid stands in", () => {
    const r = rules();
    expect(stepAt(r, 0)).toBe(100);
    expect(stepAt(r, 900)).toBe(100);
    expect(stepAt(r, 1_000)).toBe(250);
    expect(stepAt(r, 5_000)).toBe(250);
  });

  it("open at the base price, then rise by the step", () => {
    const r = rules();
    expect(nextBidOf(r, lot())).toBe(200);
    expect(nextBidOf(r, lot({ amount: 200, bids: 1 }))).toBe(300);
    expect(nextBidOf(r, lot({ amount: 1_000, bids: 5 }))).toBe(1_250);
  });
});

describe("base price", () => {
  const r = rules({
    categories: [
      { id: "m", name: "Marquee", base_price: 1_000, max_per_team: 2 },
      { id: "s", name: "Standard", base_price: 300, max_per_team: null },
    ],
  });

  it("is the player's own, else the category's, else the rules'", () => {
    expect(basePriceOf(r, { base_price: 750, category_id: "m" })).toBe(750);
    expect(basePriceOf(r, { base_price: null, category_id: "m" })).toBe(1_000);
    expect(basePriceOf(r, { base_price: null, category_id: null })).toBe(200);
    // A category since removed from the rules.
    expect(basePriceOf(r, { base_price: null, category_id: "gone" })).toBe(200);
  });

  it("comes down for an unsold player brought back", () => {
    const half = { ...r, reoffer_percent: 50 };
    expect(
      basePriceOf(half, { base_price: null, category_id: "m" }, true),
    ).toBe(500);
    expect(basePriceOf(half, { base_price: 1, category_id: null }, true)).toBe(
      1,
    );
  });

  it("has a floor: the cheapest a player can start at", () => {
    expect(floorPrice(r)).toBe(200);
    expect(floorPrice(rules({ base_price: 500 }))).toBe(500);
  });
});

describe("team totals", () => {
  it("are counted from the sales and the trades' adjustments", () => {
    const totals = teamTotals(
      {
        sales: [
          sale({ player_id: "a", team_id: "t1", price: 900, category_id: "m" }),
          sale({ player_id: "b", team_id: "t1", price: 300, category_id: "m" }),
          sale({ player_id: "c", team_id: "t2", price: 200 }),
        ],
        adjustments: { t1: 150, t2: -150 },
      },
      ["t1", "t2", "t3"],
    );
    expect(totals).toEqual([
      { id: "t1", spent: 1_350, count: 2, cats: { m: 2 } },
      { id: "t2", spent: 50, count: 1, cats: {} },
      { id: "t3", spent: 0, count: 0, cats: {} },
    ]);
  });
});

describe("standing and the most a team may bid", () => {
  it("keeps enough to fill the smallest squad at the floor price", () => {
    // 6,000 left, 4 bought, 7 more needed: 6 others at 200 stay in hand.
    const s = standingOf(rules(), team({ spent: 4_000, count: 4 }));
    expect(s).toEqual({
      spent: 4_000,
      left: 6_000,
      count: 4,
      slots: 11,
      needed: 7,
      reserve: 1_200,
      max_bid: 4_800,
    });
  });

  it("is the whole purse once the smallest squad is filled", () => {
    const s = standingOf(rules(), team({ spent: 9_000, count: 11 }));
    expect(s.reserve).toBe(0);
    expect(s.max_bid).toBe(1_000);
  });

  it("is nothing for a full squad", () => {
    const s = standingOf(rules(), team({ spent: 5_000, count: 15 }));
    expect(s.slots).toBe(0);
    expect(s.max_bid).toBe(0);
  });

  it("never goes below zero", () => {
    const s = standingOf(rules(), team({ spent: 9_900, count: 2 }));
    expect(s.max_bid).toBe(0);
  });
});

describe("holding a player", () => {
  const r = rules({
    categories: [
      { id: "m", name: "Marquee", base_price: 1_000, max_per_team: 2 },
    ],
  });

  it("is refused past the purse, the reserve, the squad or the category", () => {
    expect(holdRefusal(r, team(), null, 500)).toBeNull();
    expect(holdRefusal(r, team({ spent: 9_800, count: 11 }), null, 300)).toBe(
      "purse_exceeded",
    );
    expect(holdRefusal(r, team({ spent: 4_000, count: 4 }), null, 4_900)).toBe(
      "reserve_needed",
    );
    expect(holdRefusal(r, team({ count: 15 }), null, 200)).toBe("squad_full");
    expect(holdRefusal(r, team({ count: 2, cats: { m: 2 } }), "m", 1_000)).toBe(
      "category_full",
    );
    expect(
      holdRefusal(r, team({ count: 2, cats: { m: 1 } }), "m", 1_000),
    ).toBeNull();
  });
});

describe("a bid", () => {
  const r = rules();

  it("opens at the base price and must then beat the standing bid", () => {
    expect(bidRefusal(r, lot(), team(), 200)).toBeNull();
    expect(bidRefusal(r, lot(), team(), 150)).toBe("bid_too_low");
    const standing = lot({ amount: 500, bids: 3, team_id: "t2" });
    expect(bidRefusal(r, standing, team(), 600)).toBeNull();
    expect(bidRefusal(r, standing, team(), 550)).toBe("bid_too_low");
    // A jump past the next step is allowed.
    expect(bidRefusal(r, standing, team(), 2_000)).toBeNull();
  });

  it("is refused from the team already holding the bid", () => {
    const standing = lot({ amount: 500, bids: 3, team_id: "t1" });
    expect(bidRefusal(r, standing, team(), 600)).toBe("already_leading");
  });

  it("is refused when the team cannot hold the player at that price", () => {
    const poor = team({ spent: 4_000, count: 4 });
    expect(bidRefusal(r, lot(), poor, 4_800)).toBeNull();
    expect(bidRefusal(r, lot(), poor, 4_900)).toBe("reserve_needed");
  });

  it("must be a whole, positive amount", () => {
    expect(bidRefusal(r, lot(), team(), 200.5)).toBe("bad_amount");
    expect(bidRefusal(r, lot(), team(), Number.NaN)).toBe("bad_amount");
  });
});

describe("amounts", () => {
  it("read as points or as money", () => {
    const points = { unit: "points" as const, currency: "₹" };
    const money = { unit: "money" as const, currency: "₹" };
    expect(formatAmount(100_000, points)).toBe("1,00,000 pts");
    expect(formatAmount(100_000, money)).toBe("₹1,00,000");
    expect(formatAmount(1_200, { unit: "money", currency: "$" })).toBe(
      "$1,200",
    );
  });

  it("shorten for the big screen", () => {
    const money = { unit: "money" as const, currency: "₹" };
    expect(formatAmount(150_000, money, { compact: true })).toBe("₹1.5L");
    expect(formatAmount(950, money, { compact: true })).toBe("₹950");
    expect(
      formatAmount(
        12_000,
        { unit: "points", currency: "₹" },
        { compact: true },
      ),
    ).toBe("12K pts");
  });

  it("show a negative amount with its sign first", () => {
    expect(formatAmount(-150, { unit: "money", currency: "₹" })).toBe("-₹150");
  });
});

describe("amounts typed into a field", () => {
  it("are whole numbers, with or without separators", () => {
    expect(typedAmount("1,200")).toBe(1_200);
    expect(typedAmount(" 1 00 000 ")).toBe(100_000);
    expect(typedAmount("0")).toBe(0);
    expect(typedAmount("")).toBeNull();
    expect(typedAmount("12.5")).toBeNull();
    expect(typedAmount("-5")).toBeNull();
    expect(typedAmount("abc")).toBeNull();
  });

  it("count players in words", () => {
    expect(playersText(1)).toBe("1 player");
    expect(playersText(0)).toBe("0 players");
    expect(playersText(12)).toBe("12 players");
  });
});
