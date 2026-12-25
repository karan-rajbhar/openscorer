// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  amountHint,
  amountsAlike,
  formatAmount,
  playersText,
  typedAmount,
} from "./format";
import {
  basePriceOf,
  bidLadder,
  bidRefusal,
  changedRules,
  cleanRules,
  defaultRules,
  floorPrice,
  holdRefusal,
  nextBidOf,
  quickBids,
  rivalsAfter,
  standingAfter,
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
    expect(() =>
      cleanRules(rules({ purse: 1_000, base_price: 2_000, min_squad: 1 })),
    ).toThrow(/squads: 1 player at 2,000/);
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

  it("says how much an amount can be to whoever sets a larger one", () => {
    const most = "The most is 1,00,00,00,000";
    expect(() => cleanRules(rules({ purse: 1_200_000_000 }))).toThrow(most);
    expect(() =>
      cleanRules(rules({ increments: [{ from: 0, step: 1_000_000_001 }] })),
    ).toThrow(most);
    expect(() =>
      cleanRules(
        rules({
          categories: [
            {
              id: "",
              name: "Gold",
              base_price: 10_000_000_000,
              max_per_team: null,
            },
          ],
        }),
      ),
    ).toThrow(most);
    expect(() => cleanRules(rules({ purse: 0 }))).toThrow(/above 0/);
    expect(cleanRules(rules({ purse: 1_000_000_000 })).purse).toBe(1e9);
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

  it("takes a category's name of 30 characters, and says so of a longer one", () => {
    const named = (length: number) =>
      cleanRules(
        rules({
          categories: [
            {
              id: "a",
              name: "x".repeat(length),
              base_price: 500,
              max_per_team: null,
            },
          ],
        }),
      );
    expect(named(30).categories[0]!.name).toHaveLength(30);
    expect(() => named(31)).toThrow("Keep a category's name to 30 characters");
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

  it("names the field each mistake is in", () => {
    const fieldOf = (raw: unknown): string | null => {
      try {
        cleanRules(raw);
      } catch (err) {
        return err instanceof AuctionError ? err.field : "not an AuctionError";
      }
      return null;
    };
    expect(fieldOf(rules({ purse: 2_000 }))).toBe("purse");
    expect(fieldOf(rules({ purse: 0 }))).toBe("purse");
    expect(fieldOf(rules({ base_price: Number.NaN }))).toBe("base_price");
    expect(fieldOf(rules({ min_squad: 0 }))).toBe("min_squad");
    expect(fieldOf(rules({ min_squad: 12, max_squad: 11 }))).toBe("max_squad");
    expect(
      fieldOf(
        rules({
          increments: [
            { from: 0, step: 100 },
            { from: 500, step: 0 },
          ],
        }),
      ),
    ).toBe("increments.1.step");
    expect(
      fieldOf(
        rules({
          increments: [
            { from: 0, step: 100 },
            { from: Number.NaN, step: 50 },
          ],
        }),
      ),
    ).toBe("increments.1.from");
    // The second of two steps from the same amount is the one to change.
    expect(
      fieldOf(
        rules({
          increments: [
            { from: 0, step: 100 },
            { from: 900, step: 200 },
            { from: 900, step: 300 },
          ],
        }),
      ),
    ).toBe("increments.2.from");
    expect(
      fieldOf(
        rules({
          categories: [
            { id: "a", name: "Gold", base_price: 500, max_per_team: null },
            { id: "b", name: "gold", base_price: 500, max_per_team: null },
          ],
        }),
      ),
    ).toBe("categories.1.name");
    expect(
      fieldOf(
        rules({
          categories: [
            { id: "a", name: "Gold", base_price: 0, max_per_team: null },
          ],
        }),
      ),
    ).toBe("categories.0.base_price");
    expect(
      fieldOf(
        rules({
          categories: [
            { id: "a", name: "Gold", base_price: 500, max_per_team: 0 },
          ],
        }),
      ),
    ).toBe("categories.0.max_per_team");
    expect(fieldOf(rules({ reoffer_percent: 5 }))).toBe("reoffer_percent");
    expect(fieldOf(rules({ owner_bidding: true, timer_seconds: 2 }))).toBe(
      "timer_seconds",
    );
    expect(fieldOf(null)).toBeNull();
  });

  it("does not take input that is no rules at all", () => {
    expect(() => cleanRules(null)).toThrow(AuctionError);
    expect(() => cleanRules("rules")).toThrow(AuctionError);
  });
});

describe("a base price above the purse", () => {
  const gold = { id: "g", name: "Gold", base_price: 9_000, max_per_team: null };
  const set = rules({ categories: [gold] });
  /** With a cheaper category the squads can be filled whatever the usual price is. */
  const usual = (base_price: number) =>
    rules({ base_price, categories: [{ ...gold, base_price: 200 }] });
  const wrong = (from: AuctionRules, change: object) => {
    try {
      changedRules(from, change);
    } catch (err) {
      const { field, message } = err as AuctionError;
      return [field, message.replace(/\u00a0/g, " ")];
    }
    return null;
  };
  const NO = "Nobody could bid: a team has 10,000 pts to spend";

  it("is refused where it is typed: nobody could ever bid", () => {
    expect(wrong(set, { category: { id: "g", base_price: 10_001 } })).toEqual([
      "categories.0.base_price",
      NO,
    ]);
    const silver = { id: "", name: "Silver", base_price: 20_000 };
    expect(wrong(set, { category: silver })).toEqual([
      "categories.1.base_price",
      NO,
    ]);
    expect(wrong(usual(200), { base_price: 10_001 })).toEqual([
      "base_price",
      NO,
    ]);
    // All of it on one player is a team's own affair.
    expect(wrong(set, { category: { id: "g", base_price: 10_000 } })).toBeNull();
  });

  it("is refused where the purse goes below it", () => {
    expect(wrong(set, { purse: 8_000 })).toEqual([
      "purse",
      "Nobody could bid for players in Gold: they start at 9,000 pts",
    ]);
    // The website's form sends both, whichever was changed.
    expect(wrong(usual(9_000), { purse: 8_000, base_price: 9_000 })).toEqual([
      "purse",
      "Nobody could bid for players in no category: they start at 9,000 pts",
    ]);
    expect(wrong(set, { purse: 9_000 })).toBeNull();
  });

  it("holds up no other change in an auction that has one already", () => {
    const old = rules({ categories: [{ ...gold, base_price: 20_000 }] });
    expect(wrong(old, { reoffer_percent: 40 })).toBeNull();
    expect(wrong(old, { category: { id: "g", name: "Icons" } })).toBeNull();
    expect(wrong(old, { purse: 15_000 })).toBeNull();
    expect(wrong(old, { category: { id: "g", base_price: 15_000 } })).toEqual([
      "categories.0.base_price",
      NO,
    ]);
  });
});

describe("the way a bid goes up, as a preview", () => {
  it("shows the first bids of each level and where the next begins", () => {
    const r = rules({
      increments: [
        { from: 0, step: 100 },
        { from: 1_000, step: 200 },
        { from: 3_000, step: 500 },
      ],
    });
    expect(bidLadder(r, 200)).toEqual([
      200,
      300,
      400,
      null,
      900,
      1_000,
      1_200,
      1_400,
      null,
      2_800,
      3_000,
      3_500,
      4_000,
      null,
    ]);
  });

  it("is a few bids and more for one step", () => {
    expect(
      bidLadder(rules({ increments: [{ from: 0, step: 100 }] }), 200),
    ).toEqual([200, 300, 400, null]);
  });

  it("starts in the level the base price is in", () => {
    // Base 1,500: already past 1,000, where bids add 250.
    expect(bidLadder(rules(), 1_500)).toEqual([1_500, 1_750, 2_000, null]);
  });

  it("stops at a bound however small the step", () => {
    const tiny = rules({
      increments: [
        { from: 0, step: 1 },
        { from: 1_000_000, step: 5 },
      ],
    });
    const ladder = bidLadder(tiny, 1);
    expect(ladder.slice(0, 4)).toEqual([1, 2, 3, null]);
    expect(ladder.length).toBeLessThan(12);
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

describe("what winning a player would leave", () => {
  it("counts the player and the price in", () => {
    // 6,000 left, 4 bought: a win at 1,000 leaves 5,000, 6 still needed,
    // 5 of them kept at 200 each.
    const after = standingAfter(
      rules(),
      team({ spent: 4_000, count: 4 }),
      1_000,
    );
    expect(after).toEqual({
      spent: 5_000,
      left: 5_000,
      count: 5,
      slots: 10,
      needed: 6,
      reserve: 1_000,
      max_bid: 4_000,
    });
  });

  it("is a full squad after the last place", () => {
    const after = standingAfter(
      rules(),
      team({ spent: 5_000, count: 14 }),
      200,
    );
    expect(after.slots).toBe(0);
    expect(after.max_bid).toBe(0);
  });
});

describe("who could answer a bid", () => {
  const r = rules({
    categories: [
      { id: "m", name: "Marquee", base_price: 1_000, max_per_team: 1 },
    ],
  });
  const totals = [
    team({ id: "t1" }),
    // The smallest squad filled: the whole 1,000 left is theirs to bid.
    team({ id: "t2", spent: 9_000, count: 11 }),
    team({ id: "t3", count: 15 }),
    team({ id: "t4", spent: 1_000, count: 2, cats: { m: 1 } }),
    team({ id: "t5", spent: 2_000, count: 5 }),
  ];

  it("lists the other teams that could go past it, the deepest first", () => {
    // A bid of 500 is answered at 600.
    expect(rivalsAfter(r, lot(), totals, ["t1"], 500)).toEqual([
      { id: "t4", max_bid: 7_400 },
      { id: "t5", max_bid: 7_000 },
      { id: "t2", max_bid: 1_000 },
    ]);
  });

  it("leaves out a team the category's limit stops", () => {
    expect(
      rivalsAfter(r, lot({ category_id: "m" }), totals, ["t1"], 500).map(
        (t) => t.id,
      ),
    ).toEqual(["t5", "t2"]);
  });

  it("is nobody once the answer is beyond every other team", () => {
    // 7,200 is answered at 7,450: more than any other team may bid.
    expect(rivalsAfter(r, lot(), totals, ["t1"], 7_200)).toEqual([]);
  });

  it("counts the team holding the bid, which may answer again", () => {
    const held = lot({ amount: 400, bids: 2, team_id: "t5" });
    expect(
      rivalsAfter(r, held, totals, ["t1"], 500).map((t) => t.id),
    ).toContain("t5");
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
  const money = { unit: "money" as const, currency: "₹" };
  const points = { unit: "points" as const, currency: "₹" };
  /** The space between a figure and its unit does not break. */
  const nb = (text: string) => text.replace(/ /g, "\u00a0");

  it("read as points or as money", () => {
    expect(formatAmount(25_000, points)).toBe("25,000 pts");
    expect(formatAmount(25_000, money)).toBe("₹25,000");
    expect(formatAmount(1_200, { unit: "money", currency: "$" })).toBe(
      "$1,200",
    );
  });

  it("say money in lakhs and crores, where the words are exact", () => {
    expect(formatAmount(100_000, money)).toBe(nb("₹1 L"));
    expect(formatAmount(2_000_000, money)).toBe(nb("₹20 L"));
    expect(formatAmount(2_050_000, money)).toBe(nb("₹20.5 L"));
    expect(formatAmount(2_001_000, money)).toBe(nb("₹20.01 L"));
    expect(formatAmount(10_000_000, money)).toBe(nb("₹1 Cr"));
    expect(formatAmount(97_500_000, money)).toBe(nb("₹9.75 Cr"));
    expect(formatAmount(1_000_000_000, money)).toBe(nb("₹100 Cr"));
    // Amounts whose hundredths a float would get wrong.
    expect(formatAmount(11_500_000, money)).toBe(nb("₹1.15 Cr"));
    expect(formatAmount(43_500_000, money)).toBe(nb("₹4.35 Cr"));
    expect(formatAmount(115_000, money)).toBe(nb("₹1.15 L"));
    expect(formatAmount(9_999_000, money)).toBe(nb("₹99.99 L"));
    expect(formatAmount(11_500_000, money, { compact: true })).toBe(
      nb("₹1.15 Cr"),
    );
    // Words would round these: the digits stay.
    expect(formatAmount(2_001_500, money)).toBe("₹20,01,500");
    expect(formatAmount(12_345_678, money)).toBe("₹1,23,45,678");
  });

  it("keep points in digits: lakhs of points would read as money", () => {
    expect(formatAmount(100_000, points)).toBe("1,00,000 pts");
    expect(formatAmount(150_000, points, { compact: true })).toBe(
      "1,50,000 pts",
    );
  });

  it("shorten for the big screen and tight rows, never rounding up", () => {
    expect(formatAmount(150_000, money, { compact: true })).toBe(nb("₹1.5 L"));
    expect(formatAmount(950, money, { compact: true })).toBe("₹950");
    // Below a lakh "K" would save nothing: the digits.
    expect(formatAmount(21_000, money, { compact: true })).toBe("₹21,000");
    expect(formatAmount(97_500_000, money, { compact: true })).toBe(
      nb("₹9.75 Cr"),
    );
    expect(formatAmount(12_399_999, money, { compact: true })).toBe(
      nb("₹1.23 Cr"),
    );
  });

  it("show a negative amount with its sign first", () => {
    expect(formatAmount(-150, money)).toBe("-₹150");
    expect(formatAmount(-2_000_000, money)).toBe(nb("-₹20 L"));
  });
});

describe("amounts under each other", () => {
  const money = { unit: "money", currency: "₹" } as const;
  const said = (...all: number[]) => all.map(amountsAlike(all, money));

  it("are in words when the words say every one of them whole", () => {
    expect(said(41_500_000, 8_150_000, 50_000)).toEqual([
      "₹4.15\u00a0Cr",
      "₹81.5\u00a0L",
      "₹50,000",
    ]);
  });

  it("are all in digits when the words would round one: two spellings do not compare", () => {
    expect(said(11_450_000, 8_150_000, 50_000)).toEqual([
      "₹1,14,50,000",
      "₹81,50,000",
      "₹50,000",
    ]);
  });

  it("stay points, which are never in words", () => {
    const points = { unit: "points", currency: "₹" } as const;
    expect([11_450_000, 1_200].map(amountsAlike([11_450_000], points))).toEqual(
      ["1,14,50,000 pts", "1,200 pts"],
    );
  });
});

describe("amounts typed into a field", () => {
  it("are whole numbers, with or without separators", () => {
    expect(typedAmount("1,200")).toBe(1_200);
    expect(typedAmount(" 1 00 000 ")).toBe(100_000);
    expect(typedAmount("0")).toBe(0);
    // Too large for a rule, but an amount: what is wrong with it can be said.
    expect(typedAmount("99999999999999")).toBe(99_999_999_999_999);
    expect(typedAmount("")).toBeNull();
    expect(typedAmount("12.5")).toBeNull();
    expect(typedAmount("-5")).toBeNull();
    expect(typedAmount("abc")).toBeNull();
  });

  it("may be said in lakhs, crores or thousands", () => {
    expect(typedAmount("20 L")).toBe(2_000_000);
    expect(typedAmount("20l")).toBe(2_000_000);
    expect(typedAmount("2 lakh")).toBe(200_000);
    expect(typedAmount("2.5 lakhs")).toBe(250_000);
    expect(typedAmount("1.5 cr")).toBe(15_000_000);
    expect(typedAmount("10 Crore")).toBe(100_000_000);
    expect(typedAmount("25k")).toBe(25_000);
    expect(typedAmount("0.5 L")).toBe(50_000);
    expect(typedAmount("1.2345678 cr")).toBe(12_345_678);
    // Not a whole amount, or no unit to make it one.
    expect(typedAmount("1.23456789 cr")).toBeNull();
    expect(typedAmount("1.5")).toBeNull();
    expect(typedAmount("cr")).toBeNull();
  });

  it("are said back in words under the field, from a lakh up", () => {
    const money = { unit: "money" as const, currency: "₹" };
    expect(amountHint("100000000", money)).toBe("₹10\u00a0Cr (₹10,00,00,000)");
    expect(amountHint("1.5 cr", money)).toBe("₹1.5\u00a0Cr (₹1,50,00,000)");
    expect(amountHint("12345678", money)).toBe(
      "About ₹1.23\u00a0Cr (₹1,23,45,678)",
    );
    expect(amountHint("25000", money)).toBeUndefined();
    expect(amountHint("", money)).toBeUndefined();
    // Points stay digits: said back only when typed in words.
    const points = { unit: "points" as const, currency: "₹" };
    expect(amountHint("150000", points)).toBeUndefined();
    expect(amountHint("1.5 L", points)).toBe("1,50,000 pts");
  });

  it("count players in words", () => {
    expect(playersText(1)).toBe("1 player");
    expect(playersText(0)).toBe("0 players");
    expect(playersText(12)).toBe("12 players");
  });
});

describe("quickBids", () => {
  const rules = {
    increments: [
      { from: 0, step: 100 },
      { from: 1_000, step: 250 },
    ],
  };

  it("offers the next bid, then one, two and four steps on", () => {
    expect(quickBids(rules, { amount: 300, base: 200 })).toEqual([
      400, 500, 600, 800,
    ]);
  });

  it("starts from the base price before the first bid", () => {
    expect(quickBids(rules, { amount: null, base: 200 })).toEqual([
      200, 300, 400, 600,
    ]);
  });

  it("takes the bigger step where the amounts reach it", () => {
    expect(quickBids(rules, { amount: 800, base: 200 })).toEqual([
      900, 1_000, 1_250, 1_750,
    ]);
  });
});
