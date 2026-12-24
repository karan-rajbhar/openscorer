/**
 * The auction's printed report: what it shows beyond the summary every
 * screen shares (`summarise`). Each team's squad as rows, the players who
 * went unsold, the trades in words, and how its blocks fall onto A4
 * sheets. A plain module: the page, the view and the share menu read it.
 */

import { playingRoleLabel } from "~/lib/player-profile";
import type { AmountStyle } from "./format";
import {
  categoryOf,
  saleKindLabel,
  summarise,
  TOP_BUYS,
  type AuctionSummary,
} from "./summary";
import type {
  AuctionData,
  AuctionRules,
  AuctionStatus,
  AuctionTeam,
  SaleKind,
  Trade,
} from "./types";

export interface ReportRow {
  id: string;
  name: string;
  /** "All-rounder"; null when the player has not said. */
  role: string | null;
  /** The category's name; null for a player in none. */
  category: string | null;
  kind: SaleKind;
  /** "Bid", "Placed before the auction" or "Placed by the organiser". */
  joined: string;
  price: number;
}

export interface ReportTeam {
  team: AuctionTeam;
  /** Dearest first, as on every screen. */
  rows: ReportRow[];
  count: number;
  /** What the squad cost, trade payments included. */
  spent: number;
  /** What is left of the purse. */
  left: number;
  /** Paid to other teams in trades (negative: received), inside `spent`. */
  paid_in_trades: number;
}

export interface ReportBuy {
  id: string;
  name: string;
  team: string;
  price: number;
}

export interface ReportUnsold {
  id: string;
  name: string;
  /** How many times the player came up and found no bid. */
  rounds: number;
}

/** One thing a trade moved: a player, or a payment between the two teams. */
export type TradeLine =
  | { kind: "player"; name: string; from: string; to: string }
  | { kind: "payment"; amount: number; from: string; to: string };

export interface ReportTrade {
  id: string;
  /** ISO: the view shows it in the reader's time zone. */
  at: string;
  lines: TradeLine[];
  note: string | null;
}

export interface AuctionReport {
  /** The tournament's name. */
  name: string;
  status: AuctionStatus;
  /** Points or money: every amount goes through `formatAmount` with it. */
  style: AmountStyle;
  /** What each team may spend. */
  purse: number;
  teams: ReportTeam[];
  sold: number;
  /** Still to come: never brought up, or on the block right now. */
  waiting: number;
  total_spent: number;
  /** As many as there are teams, whose table stands beside them; five at least. */
  top_buys: ReportBuy[];
  unsold: ReportUnsold[];
  trades: ReportTrade[];
  /** Whether any placed player has a role, or a category: columns to show. */
  has_roles: boolean;
  has_categories: boolean;
}

/** The auction's public board: what a shared link and the QR code open. */
export const auctionBoardPath = (tournamentId: string) =>
  `/tournaments/${tournamentId}/auction`;

/** The printable report (a page with no app shell, always light). */
export const auctionReportPath = (tournamentId: string) =>
  `${auctionBoardPath(tournamentId)}/report.pdf`;

/** Whether anyone has been placed in a team: there is something to send. */
export function hasPlacements(
  data: Pick<AuctionData, "auction" | "results">,
): boolean {
  return !!data.auction && (data.results?.sales.length ?? 0) > 0;
}

function tradeLines(
  trade: Trade,
  teamName: (id: string) => string,
  playerName: (id: string) => string,
): TradeLine[] {
  const a = teamName(trade.a.team_id);
  const b = teamName(trade.b.team_id);
  const moved = (ids: readonly string[], from: string, to: string) =>
    ids.map(
      (id): TradeLine => ({ kind: "player", name: playerName(id), from, to }),
    );
  const lines = [
    ...moved(trade.a.player_ids, a, b),
    ...moved(trade.b.player_ids, b, a),
  ];
  if (trade.a_pays_b > 0) {
    lines.push({ kind: "payment", amount: trade.a_pays_b, from: a, to: b });
  } else if (trade.a_pays_b < 0) {
    lines.push({ kind: "payment", amount: -trade.a_pays_b, from: b, to: a });
  }
  return lines;
}

/** Each traded player's name, as far as the results and the pool know it. */
function namesOf({ pool, results }: AuctionData): Map<string, string> {
  // From the sale, else the pool, else the unsold list (released since, and
  // passed again).
  const names = new Map<string, string>();
  for (const entry of results?.unsold ?? []) {
    names.set(entry.player_id, entry.name);
  }
  for (const player of pool?.players ?? []) names.set(player.id, player.name);
  for (const sale of results?.sales ?? []) names.set(sale.player_id, sale.name);
  return names;
}

function teamsOf(
  summary: AuctionSummary,
  rules: Pick<AuctionRules, "categories">,
  adjustments: Record<string, number>,
): ReportTeam[] {
  return summary.teams.map((t) => ({
    team: t.team,
    rows: t.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: playingRoleLabel(p.player?.role),
      category: categoryOf(rules, p.category_id)?.name ?? null,
      kind: p.kind,
      joined: saleKindLabel(p.kind),
      price: p.price,
    })),
    count: t.standing.count,
    spent: t.standing.spent,
    left: t.standing.left,
    paid_in_trades: adjustments[t.team.id] ?? 0,
  }));
}

/**
 * The report of `data`, under `name` (the tournament's name today; the
 * auction keeps the one it was set up with). Null when there is no auction
 * or nobody has been placed yet: nothing to report.
 */
export function buildAuctionReport(
  data: AuctionData,
  name?: string | null,
): AuctionReport | null {
  const { auction, pool, results, live } = data;
  if (!auction || !results || !hasPlacements(data)) return null;
  const rules = auction.rules;
  const summary = summarise(auction, pool, results, live);
  const teams = teamsOf(summary, rules, results.adjustments);
  const names = namesOf(data);
  const teamNames = new Map(auction.teams.map((t) => [t.id, t.name]));
  const rows = teams.flatMap((t) => t.rows);

  return {
    name: name?.trim() || auction.name,
    status: auction.status,
    style: { unit: rules.unit, currency: rules.currency },
    purse: rules.purse,
    teams,
    sold: summary.sold,
    waiting: summary.waiting.length + (summary.on_block ? 1 : 0),
    total_spent: summary.total_spent,
    top_buys: summary.buys
      .slice(0, Math.max(TOP_BUYS, teams.length))
      .map((buy) => ({
        id: buy.id,
        name: buy.name,
        team: buy.team.name,
        price: buy.price,
      })),
    unsold: summary.unsold.map(({ player, entry }) => ({
      id: player.id,
      name: player.name,
      rounds: entry.rounds,
    })),
    trades: results.trades.map((trade) => ({
      id: trade.id,
      at: trade.at,
      lines: tradeLines(
        trade,
        (id) => teamNames.get(id) ?? "A team no longer in the auction",
        (id) => names.get(id) ?? "A player no longer listed",
      ),
      note: trade.note,
    })),
    has_roles: rows.some((r) => r.role),
    has_categories: rows.some((r) => r.category),
  };
}

export interface SheetLimits {
  /** What one sheet holds under its running header, CSS px. */
  sheet: number;
  /** The space between two blocks. */
  gap: number;
  /** Sheets one page (one canvas of the PDF) may run to. */
  perPage: number;
}

/**
 * The report's blocks (a squad, the unsold list, the trades, the footer),
 * given by their estimated heights, as pages of sheets of block numbers.
 * Blocks stay in order and whole: a sheet takes them while they fit, and a
 * block taller than a sheet has one to itself. A page holds a few sheets
 * and no more, because the PDF draws each page as one picture and a phone
 * cannot draw a very tall one.
 */
export function planSheets(
  heights: readonly number[],
  { sheet, gap, perPage }: SheetLimits,
): number[][][] {
  const sheets: number[][] = [];
  let used = 0;
  heights.forEach((height, i) => {
    const current = sheets.at(-1);
    if (current && used + gap + height <= sheet) {
      current.push(i);
      used += gap + height;
    } else {
      sheets.push([i]);
      used = height;
    }
  });
  const pages: number[][][] = [];
  for (let i = 0; i < sheets.length; i += Math.max(1, perPage)) {
    pages.push(sheets.slice(i, i + Math.max(1, perPage)));
  }
  return pages;
}

/** "Lions – auction results 2026-12-16.pdf": safe as a file name. */
export function auctionReportFileName(
  name: string,
  date: Date = new Date(),
): string {
  const safe =
    name
      .replace(/[\\/:*?"<>|\r\n]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Auction";
  return `${safe} – auction results ${date.toISOString().slice(0, 10)}.pdf`;
}
