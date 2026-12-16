// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultRules } from "./rules";
import { ruleLines, statsLine, summarise } from "./summary";
import type {
  AuctionRules,
  AuctionTeam,
  LiveDoc,
  PoolPlayer,
  Sale,
} from "./types";

const rules: AuctionRules = {
  ...defaultRules(),
  purse: 10_000,
  base_price: 200,
  min_squad: 3,
  max_squad: 5,
};

function team(id: string, name: string): AuctionTeam {
  return {
    id,
    name,
    short_name: null,
    logo_url: null,
    primary_color: null,
    owners: [],
  };
}

function player(id: string, name: string): PoolPlayer {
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
  };
}

function sale(
  player_id: string,
  name: string,
  team_id: string,
  price: number,
): Sale {
  return {
    player_id,
    name,
    team_id,
    price,
    lot: 1,
    kind: "bid",
    category_id: null,
    at: "2026-12-16T10:00:00.000Z",
  };
}

const auction = { rules, teams: [team("a", "Lions"), team("b", "Tigers")] };
const pool = {
  players: [
    player("p1", "Zoya"),
    player("p2", "Asha"),
    player("p3", "Meera"),
    player("p4", "Bala"),
    player("p5", "Dev"),
  ],
};

describe("summarise", () => {
  it("lists each squad dearest first, with what the team has left", () => {
    const s = summarise(
      auction,
      pool,
      {
        sales: [
          sale("p1", "Zoya", "a", 400),
          sale("p2", "Asha", "a", 900),
          sale("p3", "Meera", "b", 400),
        ],
        unsold: [],
        adjustments: { a: 100, b: -100 },
      },
      null,
    );
    expect(s.teams[0]!.players.map((p) => [p.name, p.price])).toEqual([
      ["Asha", 900],
      ["Zoya", 400],
    ]);
    expect(s.teams[0]!.standing).toMatchObject({
      spent: 1_400,
      left: 8_600,
      count: 2,
      needed: 1,
      max_bid: 8_600,
    });
    expect(s.teams[1]!.standing).toMatchObject({ spent: 300, count: 1 });
    expect(s.sold).toBe(3);
    expect(s.total_spent).toBe(1_700);
    expect(s.top_buys.map((b) => [b.name, b.team.name])).toEqual([
      ["Asha", "Lions"],
      ["Meera", "Tigers"],
      ["Zoya", "Lions"],
    ]);
  });

  it("splits the rest into waiting, unsold and the player on the block", () => {
    const live = { lot: { player_id: "p5", name: "Dev" } } as LiveDoc;
    const s = summarise(
      auction,
      pool,
      {
        sales: [sale("p1", "Zoya", "a", 400)],
        unsold: [
          { player_id: "p3", name: "Meera", lot: 2, rounds: 1, at: "" },
          // Brought back and on the block again.
          { player_id: "p5", name: "Dev", lot: 3, rounds: 1, at: "" },
        ],
        adjustments: {},
      },
      live,
    );
    expect(s.waiting.map((p) => p.name)).toEqual(["Asha", "Bala"]);
    expect(s.unsold.map((u) => u.player.name)).toEqual(["Meera"]);
    expect(s.on_block?.name).toBe("Dev");
  });

  it("still names a player who has left the pool", () => {
    const s = summarise(
      auction,
      { players: [] },
      {
        sales: [sale("gone", "Old Hand", "b", 250)],
        unsold: [{ player_id: "x", name: "Passed", lot: 1, rounds: 2, at: "" }],
        adjustments: {},
      },
      null,
    );
    expect(s.teams[1]!.players[0]).toMatchObject({
      name: "Old Hand",
      player: null,
    });
    expect(s.unsold[0]!.player.name).toBe("Passed");
  });

  it("works before anything is stored", () => {
    const s = summarise(auction, null, null, null);
    expect(s.teams.map((t) => t.standing.left)).toEqual([10_000, 10_000]);
    expect(s.waiting).toEqual([]);
    expect(s.top_buys).toEqual([]);
  });

  it("leaves free placements out of the biggest buys", () => {
    const s = summarise(
      auction,
      pool,
      { sales: [sale("p1", "Zoya", "a", 0)], unsold: [], adjustments: {} },
      null,
    );
    expect(s.top_buys).toEqual([]);
  });
});

describe("statsLine", () => {
  it("says what a player has done on CricScore", () => {
    expect(statsLine({ stats: null })).toBe("No matches on CricScore yet");
    expect(
      statsLine({
        stats: {
          matches: 1,
          runs: 0,
          wickets: 1,
          strike_rate: null,
          economy: 6,
        },
      }),
    ).toBe("1 match · 1 wicket");
    expect(
      statsLine({
        stats: {
          matches: 12,
          runs: 340,
          wickets: 9,
          strike_rate: 131,
          economy: 7.4,
        },
      }),
    ).toBe("12 matches · 340 runs · 9 wickets");
  });
});

describe("ruleLines", () => {
  it("says the rules in the organiser's own figures", () => {
    expect(
      ruleLines({
        ...rules,
        increments: [
          { from: 0, step: 100 },
          { from: 1_000, step: 250 },
        ],
        categories: [
          { id: "m", name: "Marquee", base_price: 1_000, max_per_team: 2 },
          { id: "s", name: "Standard", base_price: 300, max_per_team: null },
        ],
        reoffer_percent: 50,
      }),
    ).toEqual([
      "Each team has 10,000 pts for a squad of 3 to 5",
      "Bidding starts at 200 pts and rises by 100 pts, 250 pts from 1,000 pts",
      "Marquee: from 1,000 pts, at most 2 a team",
      "Standard: from 300 pts",
      "Unsold players can come back at 50 percent of their base price",
      "The auctioneer takes every bid",
    ]);
  });

  it("follows money, the clock and a no-return rule", () => {
    const lines = ruleLines({
      ...rules,
      unit: "money",
      currency: "₹",
      purse: 100_000,
      reoffer_unsold: false,
      owner_bidding: true,
      timer_seconds: 20,
    });
    expect(lines[0]).toBe("Each team has ₹1,00,000 for a squad of 3 to 5");
    expect(lines).toContain("Unsold players do not come back");
    expect(lines).toContain(
      "Owners bid from their own phones, 20 seconds a bid",
    );
  });
});
