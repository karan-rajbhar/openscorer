/**
 * The auction screen's demo (`/overlay/auction/demo?state=...`): ten
 * fictional teams and 160 fictional players built from fixed lists, so
 * every state agrees with itself (purses are counted from the sales, as
 * in a real auction). Nothing is read from anywhere; no real players or
 * teams.
 */

import type { SponsorItem } from "~/components/overlay/types";
import { teamTotals } from "~/lib/auction/rules";
import type {
  AmountUnit,
  AuctionData,
  AuctionDoc,
  AuctionRules,
  AuctionStatus,
  AuctionTeam,
  LiveDoc,
  LiveLast,
  LiveLot,
  PoolPlayer,
  PoolStats,
  ResultsDoc,
  Sale,
  UnsoldEntry,
} from "~/lib/auction/types";

/** The id that draws the demo instead of following an auction. */
export const DEMO_AUCTION_ID = "demo";

export const DEMO_STATES = [
  "bidding",
  "nobid",
  "paused",
  "sold",
  "unsold",
  "purses",
  "squads",
  "waiting",
] as const;
export type DemoState = (typeof DEMO_STATES)[number];

/** `?state=`: one of {@link DEMO_STATES}, else the bidding. */
export function demoStateOf(raw: string | null | undefined): DemoState {
  return DEMO_STATES.find((state) => state === raw) ?? "bidding";
}

/** `?unit=points` shows the demo's amounts as points; otherwise money. */
export function demoUnitOf(raw: string | null | undefined): AmountUnit {
  return raw === "points" ? "points" : "money";
}

export const DEMO_SPONSORS: SponsorItem[] = [
  { id: "s1", name: "Harbour Cement" },
  { id: "s2", name: "Maple Dairy" },
];

const TEAMS: Array<[name: string, short: string, colour: string]> = [
  ["Riverside Rangers", "RR", "#1d4ed8"],
  ["Quarry Lane Kites", "QLK", "#b91c1c"],
  ["Harbour Hawks", "HH", "#0f766e"],
  ["Mill Road Mavericks", "MRM", "#7c3aed"],
  ["Orchard Park Owls", "OPO", "#c2410c"],
  ["Canal Street Chargers", "CSC", "#0369a1"],
  ["Station Road Stallions", "SRS", "#a16207"],
  ["Lakeside Lions", "LL", "#15803d"],
  ["Hilltop Hurricanes", "HTH", "#be185d"],
  ["Old Town Titans", "OTT", "#334155"],
];

const FIRST_NAMES = [
  "Arjun",
  "Rohan",
  "Vikram",
  "Aditya",
  "Karthik",
  "Sameer",
  "Imran",
  "Dev",
  "Nikhil",
  "Pranav",
  "Rahul",
  "Siddharth",
  "Tejas",
  "Varun",
  "Yash",
  "Aman",
];
const LAST_NAMES = [
  "Mehta",
  "Iyer",
  "Kulkarni",
  "Fernandes",
  "Singh",
  "Patel",
  "Khan",
  "Reddy",
  "Nair",
  "Joshi",
];
const ROLES = ["batter", "bowler", "all_rounder", "wicket_keeper"];
const BOWLING = [
  "right_arm_fast",
  "right_arm_off_break",
  "left_arm_orthodox",
  "right_arm_medium",
  "right_arm_leg_break",
  "left_arm_fast",
];

const MARQUEE = "marquee";
const TEAM_COUNT = TEAMS.length;
/** Players a full squad holds, and the price of each buy in turn. */
const LADDER = [
  16_000, 12_000, 10_000, 9_000, 8_000, 7_000, 6_000, 5_000, 4_500, 4_000,
  3_500, 3_000, 2_500, 2_500, 2_000,
];
/** Squads part-way through: one full, one nearly out of purse. */
const COUNTS_SO_FAR = [7, 9, 6, 15, 8, 12, 7, 9, 5, 8];
/** The player on the block in the demo: the first nobody has bought. */
const ON_BLOCK = 150;

function runsOf(role: string, matches: number): number {
  if (role === "batter") return matches * 24;
  if (role === "wicket_keeper") return matches * 18;
  return role === "all_rounder" ? matches * 14 : matches * 4;
}

function wicketsOf(role: string, matches: number): number {
  if (role === "bowler") return Math.round(matches * 1.3);
  return role === "all_rounder" ? Math.round(matches * 0.7) : 0;
}

/** A full card of figures, varied by player, the way a season leaves them. */
function statsOf(i: number, role: string, matches: number): PoolStats {
  const runs = runsOf(role, matches);
  const wickets = wicketsOf(role, matches);
  const bats = role !== "bowler";
  const bowls = role === "bowler" || role === "all_rounder";
  const innings = bats ? matches - (i % 3) : Math.max(0, matches - 8);
  const notOuts = i % 4;
  const outs = Math.max(1, innings - notOuts);
  const balls = bowls ? matches * 18 + (i % 6) : 0;
  const conceded = Math.round((balls / 6) * (6 + ((i * 3) % 10) / 5));
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    matches,
    runs,
    wickets,
    strike_rate: bats ? 105 + ((i * 7) % 55) : null,
    economy: bowls ? round2(conceded / (balls / 6)) : null,
    innings,
    not_outs: notOuts,
    highest: bats ? Math.min(runs, 38 + ((i * 11) % 70)) : 9,
    highest_not_out: i % 3 === 0,
    average: innings > 0 ? round2(runs / outs) : null,
    fours: Math.round(runs / 11),
    sixes: Math.round(runs / 34),
    fifties: bats ? Math.floor(runs / 260) : 0,
    hundreds: runs > 900 ? 1 : 0,
    bowling_innings: bowls ? matches - (i % 4) : 0,
    overs: bowls ? Math.floor(balls / 6) + (balls % 6) / 10 : 0,
    best: bowls ? `${2 + (i % 4)}/${12 + ((i * 5) % 20)}` : null,
    bowling_average: bowls && wickets > 0 ? round2(conceded / wickets) : null,
    five_fors: bowls && i % 9 === 0 ? 1 : 0,
    catches: 2 + ((i * 3) % 11),
    stumpings: role === "wicket_keeper" ? 1 + (i % 6) : 0,
    run_outs: i % 4,
  };
}

/** 160 players, each name once (7 and 160 share no factor). */
function buildPool(): PoolPlayer[] {
  return Array.from({ length: 160 }, (_, i) => {
    const j = (i * 7) % 160;
    const role = ROLES[i % ROLES.length]!;
    const matches = 6 + ((i * 5) % 37);
    return {
      id: `p${i + 1}`,
      name: `${FIRST_NAMES[j % 16]} ${LAST_NAMES[Math.floor(j / 16)]}`,
      username: null,
      avatar_url: null,
      role,
      batting_hand: i % 5 === 0 ? "left" : "right",
      bowling_style:
        role === "batter" || role === "wicket_keeper"
          ? null
          : BOWLING[i % BOWLING.length]!,
      category_id: i % 10 === 0 ? MARQUEE : null,
      base_price: null,
      stats: statsOf(i, role, matches),
    };
  });
}

const POOL = buildPool();

const teams: AuctionTeam[] = TEAMS.map(([name, short, colour], i) => ({
  id: `t${i + 1}`,
  name,
  short_name: short,
  logo_url: null,
  primary_color: colour,
  owners: [],
}));

function rulesOf(unit: AmountUnit): AuctionRules {
  return {
    unit,
    currency: "₹",
    purse: 100_000,
    base_price: 2_000,
    increments: [
      { from: 0, step: 500 },
      { from: 10_000, step: 1_000 },
      { from: 25_000, step: 2_500 },
    ],
    min_squad: 11,
    max_squad: LADDER.length,
    categories: [
      { id: MARQUEE, name: "Marquee", base_price: 10_000, max_per_team: 2 },
    ],
    order: "manual",
    reoffer_unsold: true,
    reoffer_percent: 50,
    owner_bidding: true,
    timer_seconds: 30,
    auto_close: false,
  };
}

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * Each team's first `counts[t]` buys: of every ten players one goes to
 * each team, a little dearer for some teams' first three.
 */
function salesOf(counts: readonly number[], at: string): Sale[] {
  const sales: Sale[] = [];
  for (let k = 0; k < LADDER.length; k++) {
    for (let t = 0; t < TEAM_COUNT; t++) {
      if (k >= counts[t]!) continue;
      const player = POOL[k * 10 + ((t + k) % 10)]!;
      sales.push({
        player_id: player.id,
        name: player.name,
        team_id: teams[t]!.id,
        price: LADDER[k]! + (k < 3 ? (t * 500) % 1_500 : 0),
        lot: sales.length + 1,
        kind: "bid",
        category_id: player.category_id,
        at,
      });
    }
  }
  return sales;
}

function unsoldOf(
  indexes: readonly number[],
  firstLot: number,
  at: string,
): UnsoldEntry[] {
  return indexes.map((index, i) => ({
    player_id: POOL[index]!.id,
    name: POOL[index]!.name,
    lot: firstLot + i,
    rounds: 1,
    at,
  }));
}

/** Ten bids from the base to 19,000; the latest are on screen. */
function lotOf(now: number, bidding: boolean, clock: boolean): LiveLot {
  const player = POOL[ON_BLOCK]!;
  const recent = [
    { team_id: "t2", amount: 15_000 },
    { team_id: "t1", amount: 16_000 },
    { team_id: "t3", amount: 17_000 },
    { team_id: "t1", amount: 18_000 },
    { team_id: "t2", amount: 19_000 },
  ];
  return {
    seq: 0,
    player_id: player.id,
    name: player.name,
    category_id: player.category_id,
    base: 10_000,
    reoffer: false,
    bids: bidding ? 10 : 0,
    amount: bidding ? 19_000 : null,
    team_id: bidding ? "t2" : null,
    deadline: clock ? iso(now + 24_000) : null,
    opened_at: iso(now - 40_000),
    recent: bidding ? recent : [],
  };
}

interface Scene {
  status: AuctionStatus;
  counts: readonly number[];
  unsold: readonly number[];
  lot: LiveLot | null;
  /** The block's player sold to the second team, or passed, just now. */
  outcome: "sold" | "unsold" | null;
}

function sceneOf(state: DemoState, now: number): Scene {
  const base: Scene = {
    status: "live",
    counts: COUNTS_SO_FAR,
    unsold: [157, 158, 159],
    lot: null,
    outcome: null,
  };
  switch (state) {
    case "bidding":
      return { ...base, lot: lotOf(now, true, true) };
    case "nobid":
      return { ...base, lot: lotOf(now, false, false) };
    case "paused":
      return { ...base, status: "paused", lot: lotOf(now, true, false) };
    case "sold":
      return { ...base, outcome: "sold" };
    case "unsold":
      return { ...base, outcome: "unsold" };
    case "squads":
      return {
        ...base,
        status: "finished",
        counts: TEAMS.map(() => LADDER.length),
        unsold: [152, 155, 157, 158, 159],
      };
    default:
      return base;
  }
}

function outcomeOf(
  scene: Scene,
  sales: Sale[],
  seq: number,
  now: number,
): LiveLast {
  const player = POOL[ON_BLOCK]!;
  if (scene.outcome === null) {
    // The sale before this lot, minutes ago: never played again.
    const before = sales[sales.length - 1]!;
    return {
      seq: before.lot,
      player_id: before.player_id,
      name: before.name,
      outcome: "sold",
      team_id: before.team_id,
      price: before.price,
      at: before.at,
    };
  }
  const sold = scene.outcome === "sold";
  return {
    seq,
    player_id: player.id,
    name: player.name,
    outcome: scene.outcome,
    team_id: sold ? "t2" : null,
    price: sold ? 19_000 : null,
    at: iso(now),
  };
}

/**
 * The demo auction in `state`, as the four documents a screen follows.
 * `now` is the server's clock (ms): the clock and a fresh outcome are
 * timed from it.
 */
export function demoAuction(
  state: DemoState,
  now: number,
  unit: AmountUnit = "money",
): AuctionData {
  const scene = sceneOf(state, now);
  const setup = state === "waiting";
  const auction: AuctionDoc = {
    id: DEMO_AUCTION_ID,
    tournament_id: DEMO_AUCTION_ID,
    name: "Riverside Summer League",
    status: setup ? "setup" : scene.status,
    rules: rulesOf(unit),
    teams,
    registration_open: false,
    squads_synced_at: null,
    run: 1,
    created_by: null,
    created_at: null,
    updated_at: null,
    version: 1,
  };
  const pool = {
    id: DEMO_AUCTION_ID,
    players: POOL,
    version: 1,
    updated_at: null,
  };
  if (setup) return { auction, pool, results: null, live: null };

  const earlier = iso(now - 5 * 60_000);
  const sales = salesOf(scene.counts, earlier);
  // The lots so far: every sale, then the players passed; the block's next.
  const seq = sales.length + scene.unsold.length + 1;
  const last = outcomeOf(scene, sales, seq, now);
  const block = POOL[ON_BLOCK]!;
  if (scene.outcome === "sold") {
    sales.push({
      player_id: block.id,
      name: block.name,
      team_id: "t2",
      price: 19_000,
      lot: seq,
      kind: "bid",
      category_id: block.category_id,
      at: last.at,
    });
  }
  const passed = unsoldOf(scene.unsold, seq - scene.unsold.length, earlier);
  if (scene.outcome === "unsold") {
    passed.push(...unsoldOf([ON_BLOCK], seq, last.at));
  }
  const open = scene.lot !== null || scene.outcome !== null;
  const results: ResultsDoc = {
    id: DEMO_AUCTION_ID,
    sales,
    unsold: passed,
    trades: [],
    adjustments: {},
    version: 1,
    updated_at: null,
  };
  const live: LiveDoc = {
    id: DEMO_AUCTION_ID,
    status: scene.status,
    lot: scene.lot && { ...scene.lot, seq },
    last,
    undo: null,
    teams: teamTotals(
      results,
      teams.map((team) => team.id),
    ),
    lots: open ? seq : seq - 1,
    screen: "auto",
    rev: 1,
    results_version: 0,
    version: 1,
    draw_from: null,
    recent_command_ids: [],
    updated_at: null,
  };
  return { auction, pool, results, live };
}
