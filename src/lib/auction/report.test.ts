// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  auctionBoardPath,
  auctionReportFileName,
  auctionReportPath,
  buildAuctionReport,
  hasPlacements,
  planSheets,
} from "./report";
import { defaultRules } from "./rules";
import type {
  AuctionData,
  AuctionDoc,
  AuctionRules,
  PoolPlayer,
  ResultsDoc,
  Sale,
  SaleKind,
  Trade,
} from "./types";

const rules: AuctionRules = {
  ...defaultRules(),
  purse: 10_000,
  base_price: 200,
  min_squad: 2,
  max_squad: 6,
  categories: [
    { id: "m", name: "Marquee", base_price: 500, max_per_team: null },
  ],
};

const at = "2026-12-16T10:00:00.000Z";

function auctionDoc(over: Partial<AuctionDoc> = {}): AuctionDoc {
  return {
    id: "t1",
    tournament_id: "t1",
    name: "Winter Cup",
    status: "finished",
    rules,
    teams: [
      {
        id: "a",
        name: "Lions",
        short_name: "LIO",
        logo_url: null,
        primary_color: null,
        owners: [],
      },
      {
        id: "b",
        name: "Tigers",
        short_name: null,
        logo_url: null,
        primary_color: null,
        owners: [],
      },
    ],
    registration_open: false,
    squads_synced_at: null,
    run: 1,
    created_by: "u1",
    created_at: at,
    updated_at: at,
    version: 1,
    ...over,
  };
}

function player(
  id: string,
  name: string,
  over: Partial<PoolPlayer> = {},
): PoolPlayer {
  return {
    id,
    name,
    username: null,
    avatar_url: null,
    role: null,
    batting_hand: null,
    bowling_style: null,
    category_id: null,
    base_price: null,
    stats: null,
    ...over,
  };
}

function sale(
  player_id: string,
  name: string,
  team_id: string,
  price: number,
  kind: SaleKind = "bid",
  category_id: string | null = null,
): Sale {
  return {
    player_id,
    name,
    team_id,
    price,
    lot: kind === "bid" ? 1 : null,
    kind,
    category_id,
    at,
  };
}

function trade(over: Partial<Trade>): Trade {
  return {
    id: "tr1",
    a: { team_id: "a", player_ids: [] },
    b: { team_id: "b", player_ids: [] },
    a_pays_b: 0,
    note: null,
    by: "u1",
    at,
    ...over,
  };
}

function resultsDoc(over: Partial<ResultsDoc> = {}): ResultsDoc {
  return {
    id: "t1",
    sales: [],
    unsold: [],
    trades: [],
    adjustments: {},
    version: 1,
    updated_at: at,
    ...over,
  };
}

const pool = {
  id: "t1",
  version: 1,
  updated_at: at,
  players: [
    player("p1", "Zoya", { role: "all_rounder", category_id: "m" }),
    player("p2", "Asha", { role: "batter" }),
    player("p3", "Meera"),
    player("p4", "Bala", { role: "wicket_keeper" }),
    player("p5", "Dev"),
    player("p6", "Chitra"),
  ],
};

function dataOf(results: ResultsDoc | null, over: Partial<AuctionDoc> = {}) {
  return {
    auction: auctionDoc(over),
    pool,
    results,
    live: null,
  } satisfies AuctionData;
}

const full = dataOf(
  resultsDoc({
    sales: [
      sale("p1", "Zoya", "a", 1_200, "bid", "m"),
      sale("p2", "Asha", "a", 400, "pre"),
      sale("p3", "Meera", "b", 900, "direct"),
      sale("p4", "Bala", "b", 300),
    ],
    unsold: [
      { player_id: "p5", name: "Dev", lot: 4, rounds: 2, at },
      { player_id: "p6", name: "Chitra", lot: 5, rounds: 1, at },
    ],
  }),
);

describe("buildAuctionReport", () => {
  it("has nothing to report without an auction or anyone placed", () => {
    expect(
      buildAuctionReport({
        auction: null,
        pool: null,
        results: null,
        live: null,
      }),
    ).toBeNull();
    expect(buildAuctionReport(dataOf(null))).toBeNull();
    expect(buildAuctionReport(dataOf(resultsDoc()))).toBeNull();
    // Players passed, nobody placed: still nothing to send.
    expect(
      buildAuctionReport(
        dataOf(
          resultsDoc({
            unsold: [{ player_id: "p5", name: "Dev", lot: 1, rounds: 1, at }],
          }),
        ),
      ),
    ).toBeNull();
    expect(hasPlacements(dataOf(resultsDoc()))).toBe(false);
    expect(hasPlacements(full)).toBe(true);
    expect(hasPlacements({ auction: null, results: full.results })).toBe(false);
  });

  it("lists each team's players dearest first, with role, category and how they joined", () => {
    const report = buildAuctionReport(full)!;
    expect(report.teams.map((t) => t.team.name)).toEqual(["Lions", "Tigers"]);
    expect(report.teams[0]!.rows).toEqual([
      {
        id: "p1",
        name: "Zoya",
        role: "All-rounder",
        category: "Marquee",
        kind: "bid",
        joined: "Bid",
        price: 1_200,
      },
      {
        id: "p2",
        name: "Asha",
        role: "Batter",
        category: null,
        kind: "pre",
        joined: "Placed before the auction",
        price: 400,
      },
    ]);
    expect(report.teams[1]!.rows.map((r) => [r.name, r.joined])).toEqual([
      ["Meera", "Placed by the organiser"],
      ["Bala", "Bid"],
    ]);
    expect(report.has_roles).toBe(true);
    expect(report.has_categories).toBe(true);
  });

  it("totals each team and the auction", () => {
    const report = buildAuctionReport(full)!;
    expect(report.teams[0]).toMatchObject({
      count: 2,
      spent: 1_600,
      left: 8_400,
      paid_in_trades: 0,
    });
    expect(report.teams[1]).toMatchObject({
      count: 2,
      spent: 1_200,
      left: 8_800,
    });
    expect(report.sold).toBe(4);
    expect(report.total_spent).toBe(2_800);
    expect(report.purse).toBe(10_000);
    expect(report.style).toEqual({ unit: "points", currency: "₹" });
    expect(report.top_buys).toEqual([
      { id: "p1", name: "Zoya", team: "Lions", price: 1_200 },
      { id: "p3", name: "Meera", team: "Tigers", price: 900 },
      { id: "p2", name: "Asha", team: "Lions", price: 400 },
      { id: "p4", name: "Bala", team: "Tigers", price: 300 },
    ]);
  });

  it("lists the unsold players A to Z with how often they came up", () => {
    const report = buildAuctionReport(full)!;
    expect(report.unsold).toEqual([
      { id: "p6", name: "Chitra", rounds: 1 },
      { id: "p5", name: "Dev", rounds: 2 },
    ]);
  });

  it("has as many biggest buys as there are teams, five at least", () => {
    const teams = Array.from({ length: 7 }, (_, i) => ({
      ...auctionDoc().teams[0]!,
      id: `t${i}`,
      name: `Team ${i}`,
    }));
    const sales = Array.from({ length: 9 }, (_, i) =>
      sale(`p${i}`, `Player ${i}`, `t${i % 7}`, 100 * (i + 1)),
    );
    const buys = buildAuctionReport(
      dataOf(resultsDoc({ sales }), { teams }),
    )!.top_buys;
    expect(buys.map((b) => b.price)).toEqual([
      900, 800, 700, 600, 500, 400, 300,
    ]);
    const two = buildAuctionReport(
      dataOf(
        resultsDoc({ sales: sales.map((s) => ({ ...s, team_id: "a" })) }),
      ),
    )!;
    expect(two.top_buys).toHaveLength(5);
  });

  it("counts who is still to come: nobody sold, passed or left the block yet", () => {
    expect(buildAuctionReport(full)!.waiting).toBe(0);
    const running = dataOf(
      resultsDoc({
        sales: [sale("p1", "Zoya", "a", 1_200)],
        unsold: [{ player_id: "p5", name: "Dev", lot: 4, rounds: 1, at }],
      }),
      { status: "live" },
    );
    expect(buildAuctionReport(running)!.waiting).toBe(4);
    const live = { lot: { player_id: "p2", name: "Asha" } } as never;
    expect(buildAuctionReport({ ...running, live })!.waiting).toBe(4);
  });

  it("says who moved between which teams in a trade, and who paid", () => {
    // After the trade: Asha is a Tiger, Bala a Lion, and Lions paid 250.
    const report = buildAuctionReport(
      dataOf(
        resultsDoc({
          sales: [
            sale("p1", "Zoya", "a", 1_200),
            sale("p2", "Asha", "b", 400),
            sale("p4", "Bala", "a", 300),
          ],
          adjustments: { a: 250, b: -250 },
          trades: [
            trade({
              a: { team_id: "a", player_ids: ["p2"] },
              b: { team_id: "b", player_ids: ["p4"] },
              a_pays_b: 250,
              note: "Agreed by both captains",
            }),
          ],
        }),
      ),
    )!;
    expect(report.trades).toEqual([
      {
        id: "tr1",
        at,
        note: "Agreed by both captains",
        lines: [
          { kind: "player", name: "Asha", from: "Lions", to: "Tigers" },
          { kind: "player", name: "Bala", from: "Tigers", to: "Lions" },
          { kind: "payment", amount: 250, from: "Lions", to: "Tigers" },
        ],
      },
    ]);
    // The payment is inside what each team spent.
    expect(report.teams[0]).toMatchObject({
      spent: 1_750,
      left: 8_250,
      paid_in_trades: 250,
    });
    expect(report.teams[1]).toMatchObject({
      spent: 150,
      paid_in_trades: -250,
    });
    expect(report.total_spent).toBe(1_900);
  });

  it("turns a payment the other way round, and names what it still can", () => {
    const report = buildAuctionReport(
      dataOf(
        resultsDoc({
          sales: [sale("p1", "Zoya", "a", 1_200)],
          // Dev was traded, then released and passed; "gone" left the pool.
          unsold: [{ player_id: "px", name: "Old Dev", lot: 9, rounds: 1, at }],
          trades: [
            trade({
              id: "tr2",
              a: { team_id: "a", player_ids: ["px", "gone"] },
              b: { team_id: "removed", player_ids: [] },
              a_pays_b: -100,
            }),
            trade({ id: "tr3", a_pays_b: 0 }),
          ],
        }),
      ),
    )!;
    expect(report.trades[0]!.lines).toEqual([
      {
        kind: "player",
        name: "Old Dev",
        from: "Lions",
        to: "A team no longer in the auction",
      },
      {
        kind: "player",
        name: "A player no longer listed",
        from: "Lions",
        to: "A team no longer in the auction",
      },
      {
        kind: "payment",
        amount: 100,
        from: "A team no longer in the auction",
        to: "Lions",
      },
    ]);
    expect(report.trades[1]!.lines).toEqual([]);
  });

  it("goes by the tournament's name today, else the auction's own", () => {
    expect(buildAuctionReport(full, " Winter Cup 2026 ")!.name).toBe(
      "Winter Cup 2026",
    );
    expect(buildAuctionReport(full)!.name).toBe("Winter Cup");
    expect(buildAuctionReport(full, "  ")!.name).toBe("Winter Cup");
  });

  it("shows money as money, and no columns nobody fills", () => {
    const report = buildAuctionReport({
      ...dataOf(resultsDoc({ sales: [sale("p3", "Meera", "a", 500)] }), {
        status: "live",
        rules: { ...rules, unit: "money", currency: "$", categories: [] },
      }),
      pool: null,
    })!;
    expect(report.style).toEqual({ unit: "money", currency: "$" });
    expect(report.status).toBe("live");
    expect(report.has_roles).toBe(false);
    expect(report.has_categories).toBe(false);
    // A team with nobody yet is still a team of the auction.
    expect(report.teams[1]).toMatchObject({ rows: [], count: 0, spent: 0 });
  });
});

describe("planSheets", () => {
  const limits = { sheet: 1_000, gap: 20, perPage: 3 };

  it("plans nothing for no blocks", () => {
    expect(planSheets([], limits)).toEqual([]);
  });

  it("fills each sheet with the blocks that fit, in order", () => {
    // 490 + 20 + 490 = 1,000: two to a sheet, exactly.
    expect(planSheets([490, 490, 490, 490, 200], limits)).toEqual([
      [[0, 1], [2, 3], [4]],
    ]);
    // A pixel more and the second block starts the next sheet.
    expect(planSheets([491, 490, 490], limits)).toEqual([[[0], [1, 2]]]);
  });

  it("gives a block taller than a sheet one to itself", () => {
    expect(planSheets([300, 1_400, 300, 300], limits)).toEqual([
      [[0], [1], [2, 3]],
    ]);
  });

  it("starts a new page after a few sheets", () => {
    const pages = planSheets(Array(10).fill(600), limits);
    expect(pages.map((p) => p.length)).toEqual([3, 3, 3, 1]);
    expect(pages.flat(2)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("never loses or reorders a block, nor overfills a sheet or a page", () => {
    for (let n = 0; n <= 60; n++) {
      const heights = Array.from(
        { length: n },
        (_, i) => 80 + ((i * 137) % 700),
      );
      const pages = planSheets(heights, limits);
      expect(pages.flat(2)).toEqual(heights.map((_, i) => i));
      for (const page of pages) {
        expect(page.length).toBeGreaterThan(0);
        expect(page.length).toBeLessThanOrEqual(limits.perPage);
        for (const sheet of page) {
          const used =
            sheet.reduce((sum, i) => sum + heights[i]!, 0) +
            (sheet.length - 1) * limits.gap;
          expect(used).toBeLessThanOrEqual(limits.sheet);
        }
      }
    }
  });
});

describe("names and paths", () => {
  it("names the PDF after the tournament and the day", () => {
    expect(
      auctionReportFileName(
        'Winter Cup: "Season 2"',
        new Date("2026-12-16T10:00:00Z"),
      ),
    ).toBe("Winter Cup Season 2 – auction results 2026-12-16.pdf");
    expect(auctionReportFileName(" / ", new Date("2026-12-16T10:00:00Z"))).toBe(
      "Auction – auction results 2026-12-16.pdf",
    );
  });

  it("puts the report under the board", () => {
    expect(auctionBoardPath("t1")).toBe("/tournaments/t1/auction");
    expect(auctionReportPath("t1")).toBe("/tournaments/t1/auction/report.pdf");
  });
});
