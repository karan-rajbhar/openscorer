// @vitest-environment node
import { describe, expect, it } from "vitest";
import { auctionFileName, playersCsv, squadsCsv } from "./export";
import { defaultRules } from "./rules";
import { summarise } from "./summary";
import type { AuctionRules, AuctionTeam, PoolPlayer, Sale } from "./types";

const rules: AuctionRules = {
  ...defaultRules(),
  unit: "money",
  currency: "₹",
  purse: 10_000_000,
  base_price: 200_000,
  min_squad: 2,
  max_squad: 4,
  categories: [
    { id: "m", name: "Marquee", base_price: 500_000, max_per_team: 1 },
  ],
};

const team = (id: string, name: string): AuctionTeam => ({
  id,
  name,
  short_name: null,
  logo_url: null,
  primary_color: null,
  owners: [],
});

const player = (
  id: string,
  name: string,
  over: Partial<PoolPlayer> = {},
): PoolPlayer => ({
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
});

const sale = (
  player_id: string,
  name: string,
  team_id: string,
  price: number,
): Sale => ({
  player_id,
  name,
  team_id,
  price,
  lot: 1,
  kind: "bid",
  category_id: null,
  at: "2026-12-17T10:00:00.000Z",
});

const auction = { rules, teams: [team("a", "Lions"), team("b", "Tigers")] };
const pool = {
  players: [
    player("p1", "Asha Rao", {
      role: "all_rounder",
      batting_hand: "right",
      bowling_style: "right_arm_medium",
      category_id: "m",
      stats: {
        matches: 12,
        runs: 340,
        wickets: 9,
        strike_rate: 131.2,
        economy: 7.4,
        catches: 5,
      },
    }),
    player("p2", "=Bala Iyer"),
    player("p3", "Chetan Shah"),
    player("p4", "Dev Patel"),
  ],
};
const results = {
  sales: [
    { ...sale("p1", "Asha Rao", "a", 2_500_000), category_id: "m" },
    { ...sale("p4", "Dev Patel", "b", 200_000), kind: "pre" as const },
  ],
  unsold: [
    {
      player_id: "p3",
      name: "Chetan Shah",
      lot: 2,
      rounds: 1,
      at: "2026-12-17T10:05:00.000Z",
    },
  ],
  adjustments: {},
};
const summary = summarise(auction, pool, results, null);
const lines = (csv: string) => csv.replace(/^﻿/, "").trimEnd().split("\r\n");

describe("the squads as a spreadsheet", () => {
  it("lists every team's players with what they cost, the amount a number", () => {
    const csv = squadsCsv(auction, summary);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(lines(csv)).toEqual([
      "Team,Player,Role,Batting,Bowling,Category,Price (₹),How",
      "Lions,Asha Rao,All-rounder,Right-hand bat,Right-arm medium,Marquee,2500000,Bid",
      "Tigers,Dev Patel,,,,,200000,Placed before the auction",
    ]);
  });
});

describe("every player as a spreadsheet", () => {
  it("says where each one stands, with their figures", () => {
    const rows = lines(playersCsv(auction, pool, summary, "live"));
    expect(rows[0]).toBe(
      "Player,Status,Team,Price (₹),Category,Base price (₹),Role,Batting,Bowling,Matches,Runs,Wickets,Strike rate,Economy,Catches",
    );
    expect(rows.slice(1)).toEqual([
      // A name a spreadsheet would run as a formula stays text.
      "\t=Bala Iyer,To come,,,,200000,,,,,,,,,",
      "Asha Rao,Sold,Lions,2500000,Marquee,500000,All-rounder,Right-hand bat,Right-arm medium,12,340,9,131.2,7.4,5",
      "Chetan Shah,Unsold,,,,200000,,,,,,,,,",
      "Dev Patel,Placed,Tigers,200000,,200000,,,,,,,,,",
    ]);
  });

  it("says players never brought up were not auctioned once it is over", () => {
    const rows = lines(playersCsv(auction, pool, summary, "finished"));
    expect(rows[1]).toContain("Not auctioned");
  });
});

describe("a downloaded file's name", () => {
  it("names the tournament, what it is and the day", () => {
    expect(
      auctionFileName(
        "Summer League: 2026",
        "squads",
        new Date("2026-12-17T10:00:00Z"),
      ),
    ).toBe("Summer League 2026 auction squads, 17 Dec 2026.csv");
  });
});
