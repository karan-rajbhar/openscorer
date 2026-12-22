/**
 * Tolerant readers of the auction's documents. A big screen or a phone can
 * stay open across deploys, and the server reads what an older build
 * wrote, so a missing or unknown field becomes its default: never a crash.
 */

import { defaultRules } from "./rules";
import {
  AUCTION_SCREENS,
  type AuctionDoc,
  type AuctionRules,
  type AuctionScreen,
  type AuctionStatus,
  type AuctionTeam,
  type LiveDoc,
  type LiveTeam,
  type LotDoc,
  type PoolDoc,
  type PoolPlayer,
  type PoolStats,
  type ResultsDoc,
} from "./types";

type Raw = Record<string, unknown>;

const STATUSES: readonly AuctionStatus[] = [
  "setup",
  "live",
  "paused",
  "finished",
];

function isRecord(value: unknown): value is Raw {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function list<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function text(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function statusOf(value: unknown): AuctionStatus {
  return STATUSES.includes(value as AuctionStatus)
    ? (value as AuctionStatus)
    : "setup";
}

function teamOf(raw: unknown): AuctionTeam | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    name: text(raw.name) ?? "Team",
    short_name: text(raw.short_name),
    logo_url: text(raw.logo_url),
    primary_color: text(raw.primary_color),
    owners: list<Raw>(raw.owners)
      .filter((o) => isRecord(o) && typeof o.id === "string")
      .map((o) => ({ id: String(o.id), name: text(o.name) })),
  };
}

export function auctionOf(raw: unknown): AuctionDoc | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  const rules = isRecord(raw.rules) ? raw.rules : {};
  return {
    id: raw.id,
    tournament_id: text(raw.tournament_id) ?? raw.id,
    name: text(raw.name) ?? "Auction",
    status: statusOf(raw.status),
    rules: { ...defaultRules(), ...(rules as Partial<AuctionRules>) },
    teams: list(raw.teams)
      .map(teamOf)
      .filter((t): t is AuctionTeam => t !== null),
    registration_open: raw.registration_open === true,
    squads_synced_at: text(raw.squads_synced_at),
    run: count(raw.run) || 1,
    created_by: text(raw.created_by),
    created_at: text(raw.created_at),
    updated_at: text(raw.updated_at),
    version: count(raw.version),
  };
}

/** The counts kept since the first five, read only when present. */
const LATER_COUNTS = [
  "innings",
  "not_outs",
  "fours",
  "sixes",
  "fifties",
  "hundreds",
  "bowling_innings",
  "overs",
  "five_fors",
  "catches",
  "stumpings",
  "run_outs",
] as const;
/** The later figures that may be null: a rate that cannot be worked out. */
const LATER_RATES = ["highest", "average", "bowling_average"] as const;

function rateOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function statsOf(raw: Raw): PoolStats {
  const stats: PoolStats = {
    matches: count(raw.matches),
    runs: count(raw.runs),
    wickets: count(raw.wickets),
    strike_rate: rateOf(raw.strike_rate),
    economy: rateOf(raw.economy),
  };
  // Left out when not kept, so a card does not show a made-up zero.
  for (const key of LATER_COUNTS) {
    if (typeof raw[key] === "number") stats[key] = count(raw[key]);
  }
  for (const key of LATER_RATES) {
    if (key in raw && (raw[key] === null || typeof raw[key] === "number")) {
      stats[key] = rateOf(raw[key]);
    }
  }
  if (typeof raw.highest_not_out === "boolean") {
    stats.highest_not_out = raw.highest_not_out;
  }
  if ("best" in raw && (raw.best === null || typeof raw.best === "string")) {
    stats.best = text(raw.best);
  }
  return stats;
}

function playerOf(raw: unknown): PoolPlayer | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    name: text(raw.name) ?? "Player",
    username: text(raw.username),
    avatar_url: text(raw.avatar_url),
    role: text(raw.role),
    batting_hand: text(raw.batting_hand),
    bowling_style: text(raw.bowling_style),
    category_id: text(raw.category_id),
    base_price: typeof raw.base_price === "number" ? raw.base_price : null,
    stats: isRecord(raw.stats) ? statsOf(raw.stats) : null,
    ...(raw.added_new === true ? { added_new: true } : {}),
  };
}

export function poolOf(raw: unknown): PoolDoc | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    players: list(raw.players)
      .map(playerOf)
      .filter((p): p is PoolPlayer => p !== null),
    version: count(raw.version),
    updated_at: text(raw.updated_at),
  };
}

export function resultsOf(raw: unknown): ResultsDoc | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    sales: list(raw.sales),
    unsold: list(raw.unsold),
    trades: list(raw.trades),
    adjustments: isRecord(raw.adjustments)
      ? (raw.adjustments as Record<string, number>)
      : {},
    version: count(raw.version),
    updated_at: text(raw.updated_at),
  };
}

function liveTeamOf(raw: unknown): LiveTeam | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    spent: count(raw.spent),
    count: count(raw.count),
    cats: isRecord(raw.cats) ? (raw.cats as Record<string, number>) : {},
  };
}

export function liveOf(raw: unknown): LiveDoc | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  const lot = isRecord(raw.lot) ? raw.lot : null;
  const last = isRecord(raw.last) ? raw.last : null;
  return {
    id: raw.id,
    status: statusOf(raw.status),
    lot: lot && {
      seq: count(lot.seq),
      player_id: String(lot.player_id ?? ""),
      name: text(lot.name) ?? "Player",
      category_id: text(lot.category_id),
      base: count(lot.base),
      reoffer: lot.reoffer === true,
      bids: count(lot.bids),
      amount: typeof lot.amount === "number" ? lot.amount : null,
      team_id: text(lot.team_id),
      deadline: text(lot.deadline),
      opened_at: text(lot.opened_at) ?? "",
      recent: list(lot.recent),
    },
    last: last && {
      seq: typeof last.seq === "number" ? last.seq : null,
      player_id: String(last.player_id ?? ""),
      name: text(last.name) ?? "Player",
      outcome: last.outcome === "unsold" ? "unsold" : "sold",
      team_id: text(last.team_id),
      price: typeof last.price === "number" ? last.price : null,
      at: text(last.at) ?? "",
    },
    undo: typeof raw.undo === "number" ? raw.undo : null,
    teams: list(raw.teams)
      .map(liveTeamOf)
      .filter((t): t is LiveTeam => t !== null),
    lots: count(raw.lots),
    draw_from: text(raw.draw_from),
    screen: AUCTION_SCREENS.includes(raw.screen as AuctionScreen)
      ? (raw.screen as AuctionScreen)
      : "auto",
    rev: count(raw.rev),
    results_version: count(raw.results_version),
    version: count(raw.version),
    recent_command_ids: list<string>(raw.recent_command_ids),
    updated_at: text(raw.updated_at),
  };
}

export function lotOf(raw: unknown): LotDoc | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    auction_id: String(raw.auction_id ?? ""),
    run: count(raw.run) || 1,
    seq: count(raw.seq),
    player_id: String(raw.player_id ?? ""),
    name: text(raw.name) ?? "Player",
    category_id: text(raw.category_id),
    base: count(raw.base),
    reoffer: raw.reoffer === true,
    was_unsold: isRecord(raw.was_unsold)
      ? (raw.was_unsold as unknown as LotDoc["was_unsold"])
      : null,
    opened_by: String(raw.opened_by ?? ""),
    opened_at: text(raw.opened_at) ?? "",
    bids: list(raw.bids),
    removed: list(raw.removed),
    outcome: isRecord(raw.outcome)
      ? (raw.outcome as unknown as LotDoc["outcome"])
      : null,
  };
}
