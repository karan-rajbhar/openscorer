// @vitest-environment node
import { describe, expect, it } from "vitest";
import { demoAuction } from "~/app/overlay/auction/[auctionId]/demo-data";
import { summarise } from "~/lib/auction/summary";
import type {
  AuctionData,
  AuctionDoc,
  LiveDoc,
  LiveLast,
} from "~/lib/auction/types";
import { AUCTION_LOOK, PACKAGE_MANIFEST } from "../packages/manifest";
import {
  backdropOf,
  clipRows,
  clockText,
  cueKeyOf,
  delayMsOf,
  fitFontPx,
  fitRows,
  isFreshCue,
  lotViewOf,
  packageKindOf,
  photosToCome,
  progressLine,
  PURSES,
  pursesLayout,
  sheetFontPx,
  safeZoneOf,
  soldLine,
  SQUADS,
  squadsLayout,
  STAGE,
  stageViewOf,
  statSheetOf,
  stripColumns,
  teamStripRows,
} from "./view-model";

const NOW = Date.parse("2026-12-16T10:00:00.000Z");

/** The demo auction in `state`, with every document there. */
function auctionIn(state: Parameters<typeof demoAuction>[0]) {
  const data = demoAuction(state, NOW);
  return {
    ...data,
    auction: data.auction!,
    live: data.live!,
    results: data.results!,
  };
}

const withLive = (
  data: AuctionData,
  live: Partial<LiveDoc>,
): Pick<AuctionData, "auction" | "live"> => ({
  auction: data.auction,
  live: { ...data.live!, ...live },
});

describe("stageViewOf", () => {
  const bidding = demoAuction("bidding", NOW);
  const between = demoAuction("purses", NOW);

  it("holds before the auction starts", () => {
    expect(stageViewOf({ auction: null, live: null }, false)).toBe("holding");
    expect(stageViewOf({ auction: bidding.auction, live: null }, false)).toBe(
      "holding",
    );
    expect(stageViewOf(demoAuction("waiting", NOW), false)).toBe("holding");
    const setup: AuctionDoc = { ...bidding.auction!, status: "setup" };
    expect(stageViewOf({ auction: setup, live: bidding.live }, true)).toBe(
      "holding",
    );
  });

  it("follows the auction on auto", () => {
    expect(stageViewOf(bidding, false)).toBe("lot");
    expect(stageViewOf(between, false)).toBe("purses");
    expect(stageViewOf(demoAuction("paused", NOW), false)).toBe("lot");
    expect(stageViewOf(demoAuction("squads", NOW), false)).toBe("squads");
  });

  it("shows the view the auctioneer forced", () => {
    expect(stageViewOf(withLive(bidding, { screen: "purses" }), false)).toBe(
      "purses",
    );
    expect(stageViewOf(withLive(bidding, { screen: "squads" }), false)).toBe(
      "squads",
    );
    // With nobody on the block the lot view still stands (it says so).
    expect(stageViewOf(withLive(between, { screen: "lot" }), false)).toBe(
      "lot",
    );
  });

  it("gives the screen to an outcome while it plays, whatever the view", () => {
    expect(stageViewOf(between, true)).toBe("sold");
    for (const screen of ["lot", "purses", "squads"] as const) {
      expect(stageViewOf(withLive(bidding, { screen }), true)).toBe("sold");
    }
  });
});

describe("the outcome graphic's timing", () => {
  const last: LiveLast = {
    seq: 4,
    player_id: "p9",
    name: "Dev Nair",
    outcome: "sold",
    team_id: "t1",
    price: 4_000,
    at: new Date(NOW).toISOString(),
  };

  it("tells one outcome from the next, and from the same player sold again", () => {
    expect(cueKeyOf(last)).toBe(cueKeyOf({ ...last }));
    expect(cueKeyOf(last)).not.toBe(cueKeyOf({ ...last, player_id: "p10" }));
    expect(cueKeyOf(last)).not.toBe(
      cueKeyOf({ ...last, at: new Date(NOW + 60_000).toISOString() }),
    );
  });

  it("replays one found on load only within ten seconds, by server time", () => {
    expect(isFreshCue(last, NOW)).toBe(true);
    expect(isFreshCue(last, NOW + 10_000)).toBe(true);
    expect(isFreshCue(last, NOW + 10_001)).toBe(false);
    expect(isFreshCue({ at: "" }, NOW)).toBe(false);
  });

  it("words a sale in the auction's unit", () => {
    const money = auctionIn("sold").auction.rules;
    const points = demoAuction("sold", NOW, "points").auction!.rules;
    expect(soldLine(last, "Riverside Rangers", money)).toBe(
      "Sold to Riverside Rangers for ₹4,000",
    );
    expect(soldLine(last, "Riverside Rangers", points)).toBe(
      "Sold to Riverside Rangers for 4,000 pts",
    );
    expect(soldLine({ price: null }, "Riverside Rangers", money)).toBe(
      "Sold to Riverside Rangers",
    );
  });
});

describe("teamStripRows", () => {
  const { auction, live, results } = auctionIn("bidding");
  const rows = teamStripRows(auction, live, results);
  const row = (code: string) => rows.find((r) => r.code === code)!;

  it("lists every team with its players and purse left, short", () => {
    expect(rows.map((r) => r.code)).toEqual(
      auction.teams.map((t) => t.short_name),
    );
    expect(row("RR")).toMatchObject({
      count: 7,
      max: 15,
      left: "₹32,000",
      state: "open",
      note: null,
    });
  });

  it("marks the team holding the bid", () => {
    // 21,000 left, holding at 19,000.
    expect(row("QLK")).toMatchObject({
      state: "leading",
      left: "₹21,000",
      note: "Holds the bid",
    });
    expect(rows.filter((r) => r.state === "leading")).toHaveLength(1);
  });

  it("greys a team that cannot make the next bid, and says why", () => {
    expect(row("MRM")).toMatchObject({ state: "out", note: "Squad full" });
    expect(row("CSC")).toMatchObject({ state: "out", note: "Not enough left" });
    // Has the money, but needs it for the players it must still buy.
    expect(row("LL")).toMatchObject({
      state: "out",
      note: "Must keep the rest for its squad",
    });
  });

  it("greys only full squads while nobody is on the block", () => {
    const between = auctionIn("purses");
    const idle = teamStripRows(between.auction, between.live, between.results);
    expect(idle.filter((r) => r.state === "out").map((r) => r.code)).toEqual([
      "MRM",
    ]);
    expect(idle.some((r) => r.state === "leading")).toBe(false);
  });

  it("counts from the results when the live document names no teams", () => {
    const counted = teamStripRows(auction, { teams: [], lot: null }, results);
    expect(counted.map((r) => r.count)).toEqual(rows.map((r) => r.count));
    const empty = teamStripRows(auction, null, null);
    expect(empty.every((r) => r.count === 0 && r.left === "₹1\u00a0L")).toBe(
      true,
    );
  });

  it("shows the purse in points when the auction counts in points", () => {
    const points = demoAuction("bidding", NOW, "points");
    const first = teamStripRows(
      points.auction!,
      points.live,
      points.results,
    )[0]!;
    expect(first.left).toBe("32,000 pts");
  });
});

describe("statSheetOf", () => {
  const full = {
    matches: 16,
    runs: 224,
    wickets: 11,
    strike_rate: 131.25,
    economy: 7.4,
    innings: 14,
    not_outs: 2,
    highest: 72,
    highest_not_out: true,
    average: 18.67,
    fours: 30,
    sixes: 12,
    fifties: 2,
    hundreds: 0,
    bowling_innings: 12,
    overs: 38.2,
    best: "3/18",
    bowling_average: 21.5,
    five_fors: 0,
    catches: 5,
    stumpings: 0,
    run_outs: 1,
  };

  it("lays out batting, bowling and fielding, each figure under its own", () => {
    const sheet = statSheetOf({ stats: full }, 7);
    expect(sheet.map((g) => g.title)).toEqual([
      "Batting",
      "Bowling",
      "Fielding",
    ]);
    expect(sheet[0]!.rows).toEqual([
      ["Innings", "14"],
      ["Runs", "224"],
      ["Highest", "72*"],
      ["Average", "18.67"],
      ["Strike rate", "131.25"],
      ["4s / 6s", "30/12"],
      ["50s / 100s", "2/0"],
    ]);
    expect(sheet[1]!.rows).toEqual([
      ["Innings", "12"],
      ["Overs", "38.2"],
      ["Wickets", "11"],
      ["Best", "3/18"],
      ["Economy", "7.4"],
      ["Average", "21.5"],
    ]);
    expect(sheet[2]!.rows).toEqual([
      ["Catches", "5"],
      ["Stumpings", "0"],
      ["Run outs", "1"],
    ]);
  });

  it("keeps to the rows there is room for", () => {
    const sheet = statSheetOf({ stats: full }, 4);
    expect(sheet.every((g) => g.rows.length <= 4)).toBe(true);
    expect(sheet[0]!.rows.map(([l]) => l)).toEqual([
      "Innings",
      "Runs",
      "Highest",
      "Average",
    ]);
  });

  it("says a discipline the player has not taken part in", () => {
    const batter = statSheetOf(
      {
        stats: {
          ...full,
          wickets: 0,
          economy: null,
          bowling_innings: 0,
          overs: 0,
          best: null,
          bowling_average: null,
        },
      },
      6,
    );
    expect(batter[1]).toEqual({
      title: "Bowling",
      rows: [],
      empty: "Has not bowled",
    });
  });

  it("is nothing before a first match", () => {
    expect(statSheetOf({ stats: null }, 6)).toEqual([]);
  });
});

describe("lotViewOf", () => {
  it("words the player, the standing bid and the last bids", () => {
    const { auction, pool, live } = auctionIn("bidding");
    const lot = lotViewOf(auction, pool, live)!;
    expect(lot).toMatchObject({
      name: live.lot!.name,
      category: "Marquee",
      base: "₹10,000",
      bid: "₹19,000",
      next: "₹20,000",
      reoffer: false,
    });
    expect(lot.leader?.short_name).toBe("QLK");
    expect(lot.role).toBe("All-rounder");
    expect(lot.detail).toMatch(/-hand bat · /);
    expect(lot.stats).toMatch(/^\d+ matches · /);
    // Their whole card, by discipline.
    expect(lot.sheet.map((g) => g.title)).toEqual([
      "Batting",
      "Bowling",
      "Fielding",
    ]);
    expect(lot.matches).toBeGreaterThan(0);
    // The team holding the bid, if the player were sold to it now.
    expect(lot.ifSold).toBe("₹2,000 left · 10 of 15 players");
    expect(lot.timer).toBe(30);
    // Newest first, no more than the panel has room for.
    expect(lot.recent.map((b) => `${b.team} ${b.amount}`)).toEqual([
      "QLK ₹19,000",
      "RR ₹18,000",
      "HH ₹17,000",
      "RR ₹16,000",
    ]);
    expect(new Set(lot.recent.map((b) => b.key)).size).toBe(4);
  });

  it("names a team in full where another has its short name", () => {
    const { auction, pool, live } = auctionIn("bidding");
    const [last] = lotViewOf(auction, pool, live)!.recent;
    const bidder = auction.teams.find((t) => t.short_name === last!.team)!;
    const other = auction.teams.find((t) => t.id !== bidder.id)!;
    const twins = {
      ...auction,
      teams: auction.teams.map((t) =>
        t.id === other.id ? { ...t, short_name: bidder.short_name } : t,
      ),
    };
    expect(lotViewOf(twins, pool, live)!.recent[0]!.team).toBe(bidder.name);
  });

  it("starts at the base price before the first bid", () => {
    const { auction, pool, live } = auctionIn("nobid");
    expect(lotViewOf(auction, pool, live)).toMatchObject({
      bid: null,
      leader: null,
      ifSold: null,
      next: "₹10,000",
      recent: [],
      deadline: null,
    });
  });

  it("still names a player the pool no longer lists", () => {
    const { auction, live } = auctionIn("bidding");
    const lot = lotViewOf(auction, { players: [] }, live)!;
    expect(lot.name).toBe(live.lot!.name);
    expect(lot.player).toBeNull();
    expect(lot.role).toBeNull();
    expect(lot.stats).toBe("No matches on OpenScorer yet");
    expect(lot.sheet).toEqual([]);
    expect(lot.matches).toBeNull();
  });

  it("is nothing with nobody on the block", () => {
    const { auction, pool, live } = auctionIn("purses");
    expect(lotViewOf(auction, pool, live)).toBeNull();
    expect(lotViewOf(auction, pool, null)).toBeNull();
  });

  it("writes the clock as minutes and seconds", () => {
    expect(clockText(27)).toBe("0:27");
    expect(clockText(125)).toBe("2:05");
    expect(clockText(0)).toBe("0:00");
    expect(clockText(-3)).toBe("0:00");
  });
});

describe("photosToCome", () => {
  it("is everyone who may still come up, soonest first, never the sold", () => {
    const data = auctionIn("bidding");
    const [first, second, third, fourth, ...rest] = data.pool!.players;
    const photo = (p: typeof first, category_id: string | null = null) => ({
      ...p!,
      category_id,
      avatar_url: `https://x/${p!.id}.jpg`,
    });
    const url = (p: typeof first) => `https://x/${p!.id}.jpg`;
    const given: AuctionData = {
      ...data,
      auction: {
        ...data.auction,
        rules: {
          ...data.auction.rules,
          order: "category",
          reoffer_unsold: true,
          categories: [
            { id: "c1", name: "First", base_price: 1, max_per_team: null },
          ],
        },
      },
      pool: {
        ...data.pool!,
        players: [
          photo(first),
          photo(second, "c1"),
          photo(third),
          photo(fourth),
          ...rest.map((p) => ({ ...p, avatar_url: null })),
        ],
      },
      results: {
        ...data.results,
        sales: [{ ...data.results.sales[0]!, player_id: third!.id }],
        unsold: [
          { player_id: first!.id, rounds: 1 } as never,
        ],
      },
    };
    const expected = [second, fourth, first].map(url);
    expect(photosToCome(given)).toEqual(expected);
    // The auctioneer picks: anyone may be next, the unsold still last.
    const manual = {
      ...given,
      auction: {
        ...given.auction!,
        rules: { ...given.auction!.rules, order: "manual" as const },
      },
    };
    expect(photosToCome(manual)).toEqual(expected);
    expect(
      photosToCome({ ...given, live: { ...data.live, status: "finished" } }),
    ).toEqual([]);
  });
});

describe("the link's settings", () => {
  it("holds changes for ?delay= seconds, two minutes at most", () => {
    expect(delayMsOf(undefined)).toBe(0);
    expect(delayMsOf("8")).toBe(8_000);
    expect(delayMsOf("500")).toBe(120_000);
    expect(delayMsOf("-4")).toBe(0);
    expect(delayMsOf("soon")).toBe(0);
  });

  it("paints a backdrop only for ?bg=night, day or a colour", () => {
    expect(backdropOf(undefined)).toBeNull();
    expect(backdropOf("")).toBeNull();
    expect(backdropOf("night")).toMatch(/^#[0-9a-f]{6}$/);
    expect(backdropOf("day")).toMatch(/^#[0-9a-f]{6}$/);
    expect(backdropOf("night")).not.toBe(backdropOf("day"));
    expect(backdropOf("#1A2b3C")).toBe("#1a2b3c");
    expect(backdropOf("#abc")).toBe("#aabbcc");
    expect(backdropOf("url(x)")).toBeNull();
    expect(backdropOf("red;position:fixed")).toBeNull();
  });

  it("shows the safe-zone guides for ?safe=1 or true", () => {
    expect(safeZoneOf("1")).toBe(true);
    expect(safeZoneOf("true")).toBe(true);
    expect(safeZoneOf(undefined)).toBe(false);
    expect(safeZoneOf("0")).toBe(false);
  });

  it("knows which looks are quiet: its own, not those of a stream", () => {
    for (const pkg of PACKAGE_MANIFEST) {
      expect(packageKindOf(pkg.id)).toBe("broadcast");
    }
    expect(packageKindOf(AUCTION_LOOK.id)).toBe("plain");
    expect(packageKindOf("no-such-package")).toBe("plain");
  });
});

describe("fitting the canvas", () => {
  const frame = STAGE.height - STAGE.top - STAGE.bottom;

  it("sizes a figure to its line", () => {
    expect(fitFontPx("₹19,000", 576, 136)).toBe(136);
    const long = fitFontPx("1,00,00,00,000 pts", 576, 136);
    expect(long).toBeLessThan(136);
    expect(long * 0.5 * "1,00,00,00,000 pts".length).toBeLessThanOrEqual(576);
  });

  it("shrinks rows to fit, then cuts the list instead of overflowing", () => {
    expect(fitRows(4, 400, 24, 40)).toEqual({ rowPx: 40, capacity: 10 });
    expect(fitRows(15, 360, 24, 40)).toEqual({ rowPx: 24, capacity: 15 });
    expect(fitRows(20, 360, 24, 40)).toEqual({ rowPx: 24, capacity: 15 });
    expect(clipRows([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], more: 0 });
    // The last row says how many are left out.
    expect(clipRows([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2], more: 3 });
  });

  /** The height a squads board of this layout takes inside the frame. */
  const squadsHeight = (teams: number, largest: number) => {
    const fit = squadsLayout(teams, largest);
    const block =
      SQUADS.teamHeadPx +
      SQUADS.teamPadPx * 2 +
      Math.min(largest, fit.capacity) * fit.rowPx;
    return (
      SQUADS.headerPx +
      SQUADS.padPx * 2 +
      fit.rows * block +
      (fit.rows - 1) * SQUADS.gapPx
    );
  };

  it("fits ten squads of fifteen whole on the canvas", () => {
    const fit = squadsLayout(10, 15);
    expect(fit).toMatchObject({ rows: 2, cols: 5 });
    expect(fit.capacity).toBeGreaterThanOrEqual(15);
    expect(fit.rowPx).toBeGreaterThanOrEqual(SQUADS.minRowPx);
    expect(squadsHeight(10, 15)).toBeLessThanOrEqual(frame);
  });

  it("never lets a squads board leave the canvas", () => {
    for (const teams of [1, 2, 4, 5, 6, 8, 10, 12, 13, 16, 20]) {
      for (const largest of [1, 6, 11, 15, 18, 25, 40]) {
        expect(squadsHeight(teams, largest)).toBeLessThanOrEqual(frame);
        const fit = squadsLayout(teams, largest);
        expect(fit.rows * fit.cols).toBeGreaterThanOrEqual(teams);
        expect(fit.fontPx).toBeGreaterThanOrEqual(16);
      }
    }
  });

  it("uses larger type for smaller squads", () => {
    expect(squadsLayout(8, 11).rowPx).toBeGreaterThan(
      squadsLayout(8, 15).rowPx,
    );
    expect(squadsLayout(4, 11).rows).toBe(1);
  });

  it("keeps the purse table on the canvas however many teams", () => {
    for (const teams of [2, 6, 10, 14, 18, 30]) {
      const fit = pursesLayout(teams);
      const rows = Math.min(teams, fit.capacity);
      const height =
        PURSES.headerPx + PURSES.headPx + PURSES.padPx * 2 + rows * fit.rowPx;
      expect(height).toBeLessThanOrEqual(frame);
      expect(fit.rowPx).toBeGreaterThanOrEqual(PURSES.minRowPx);
    }
    // Few teams fill the screen: large rows and type, read from far off.
    expect(pursesLayout(4)).toMatchObject({
      rowPx: PURSES.maxRowPx,
      fontPx: 44,
    });
  });

  it("gives a discipline's figures one size, that its longest fits", () => {
    const rows = (values: string[]) => ({
      rows: values.map((v, i): [string, string] => [`f${i}`, v]),
    });
    expect(sheetFontPx(rows(["9", "130"]))).toBe(46);
    const long = sheetFontPx(rows(["9", "117.65"]));
    expect(long).toBeLessThan(46);
    expect(long * 0.5 * "117.65".length).toBeLessThanOrEqual(112);
    expect(sheetFontPx(rows(["9"]), true)).toBe(34);
  });

  it("puts up to ten teams on one strip row, then two", () => {
    expect(stripColumns(1)).toBe(1);
    expect(stripColumns(8)).toBe(8);
    expect(stripColumns(10)).toBe(10);
    expect(stripColumns(11)).toBe(6);
    expect(stripColumns(16)).toBe(8);
  });

  it("says where the auction stands", () => {
    const { auction, pool, results, live } = auctionIn("purses");
    const summary = summarise(auction, pool, results, live);
    expect(progressLine(summary)).toBe(
      `${summary.sold} sold · ${summary.waiting.length} to come · 3 unsold`,
    );
    expect(progressLine({ sold: 0, waiting: [], unsold: [] })).toBe("0 sold");
  });
});
