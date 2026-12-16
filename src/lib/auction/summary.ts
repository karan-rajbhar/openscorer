/**
 * The auction as people read it: each team's squad with what it cost and
 * what the team has left, who is still to come, who went unsold and the
 * biggest buys. One model for the board, the auctioneer's screen, the big
 * screen, the share image and the report, so they cannot disagree.
 */

import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import { formatAmount } from "./format";
import { basePriceOf, standingOf, teamTotals, type Standing } from "./rules";
import type {
  AuctionCategory,
  AuctionDoc,
  AuctionRules,
  AuctionTeam,
  LiveDoc,
  PoolDoc,
  PoolPlayer,
  ResultsDoc,
  SaleKind,
  UnsoldEntry,
} from "./types";

export interface SquadPlayer {
  id: string;
  name: string;
  price: number;
  kind: SaleKind;
  category_id: string | null;
  /** The pool's card for the player; null once they have left the pool. */
  player: PoolPlayer | null;
}

export interface TeamSummary {
  team: AuctionTeam;
  /** Dearest first. */
  players: SquadPlayer[];
  standing: Standing;
}

export interface Buy extends SquadPlayer {
  team: AuctionTeam;
}

export interface AuctionSummary {
  teams: TeamSummary[];
  /** Never brought up, A to Z. */
  waiting: PoolPlayer[];
  /** Brought up and passed, with how often. */
  unsold: Array<{ player: PoolPlayer; entry: UnsoldEntry }>;
  /** The player on the block. */
  on_block: PoolPlayer | null;
  sold: number;
  total_spent: number;
  /** The dearest players, dearest first. */
  top_buys: Buy[];
}

export const TOP_BUYS = 5;

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name);
}

/** A player the pool no longer lists, from what the results kept. */
function ghost(id: string, name: string): PoolPlayer {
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

export function summarise(
  auction: Pick<AuctionDoc, "teams" | "rules">,
  pool: Pick<PoolDoc, "players"> | null,
  results: Pick<ResultsDoc, "sales" | "unsold" | "adjustments"> | null,
  live: Pick<LiveDoc, "lot"> | null,
): AuctionSummary {
  const players = pool?.players ?? [];
  const sales = results?.sales ?? [];
  const passed = results?.unsold ?? [];
  const card = new Map(players.map((p) => [p.id, p]));
  const totals = teamTotals(
    { sales, adjustments: results?.adjustments ?? {} },
    auction.teams.map((team) => team.id),
  );

  const teams: TeamSummary[] = auction.teams.map((team, i) => ({
    team,
    players: sales
      .filter((sale) => sale.team_id === team.id)
      .map((sale) => ({
        id: sale.player_id,
        name: sale.name,
        price: sale.price,
        kind: sale.kind,
        category_id: sale.category_id,
        player: card.get(sale.player_id) ?? null,
      }))
      .sort((a, b) => b.price - a.price || byName(a, b)),
    standing: standingOf(auction.rules, totals[i]!),
  }));

  const sold = new Set(sales.map((sale) => sale.player_id));
  const out = new Set(passed.map((entry) => entry.player_id));
  const blockId = live?.lot?.player_id ?? null;
  const buys: Buy[] = teams.flatMap((t) =>
    t.players.map((player) => ({ ...player, team: t.team })),
  );

  return {
    teams,
    waiting: players
      .filter((p) => !sold.has(p.id) && !out.has(p.id) && p.id !== blockId)
      .sort(byName),
    unsold: passed
      .filter((entry) => entry.player_id !== blockId)
      .map((entry) => ({
        player: card.get(entry.player_id) ?? ghost(entry.player_id, entry.name),
        entry,
      }))
      .sort((a, b) => byName(a.player, b.player)),
    on_block: blockId
      ? (card.get(blockId) ?? ghost(blockId, live?.lot?.name ?? "Player"))
      : null,
    sold: sales.length,
    total_spent: teams.reduce((sum, t) => sum + t.standing.spent, 0),
    top_buys: buys
      .filter((buy) => buy.price > 0)
      .sort((a, b) => b.price - a.price || byName(a, b))
      .slice(0, TOP_BUYS),
  };
}

export function categoryOf(
  rules: Pick<AuctionRules, "categories">,
  id: string | null | undefined,
): AuctionCategory | null {
  return rules.categories.find((c) => c.id === id) ?? null;
}

/** Where a waiting or unsold player's bidding would start. */
export function startingPrice(
  rules: AuctionRules,
  player: PoolPlayer,
  unsold = false,
): number {
  return basePriceOf(rules, player, unsold);
}

/** "12 matches · 340 runs · 9 wickets", whatever the player has done. */
export function statsLine(player: Pick<PoolPlayer, "stats">): string {
  const stats = player.stats;
  if (!stats || stats.matches === 0) return "No matches on CricScore yet";
  const parts = [
    `${stats.matches} ${stats.matches === 1 ? "match" : "matches"}`,
  ];
  if (stats.runs > 0) parts.push(`${stats.runs} runs`);
  if (stats.wickets > 0) {
    parts.push(
      `${stats.wickets} ${stats.wickets === 1 ? "wicket" : "wickets"}`,
    );
  }
  return parts.join(" · ");
}

/** "All-rounder · Right-hand bat · Marquee": what is known of a player. */
export function describePlayer(
  rules: Pick<AuctionRules, "categories">,
  player: Pick<
    PoolPlayer,
    "role" | "batting_hand" | "bowling_style" | "category_id"
  > | null,
): string {
  if (!player) return "";
  return [
    playingRoleLabel(player.role),
    playerDetailLine({
      batting_hand: player.batting_hand as never,
      bowling_style: player.bowling_style as never,
    }),
    categoryOf(rules, player.category_id)?.name,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Bid", "Placed before the auction", "Placed by the organiser". */
export function saleKindLabel(kind: SaleKind): string {
  if (kind === "pre") return "Placed before the auction";
  if (kind === "direct") return "Placed by the organiser";
  return "Bid";
}

/** The rules in a few lines, as the organiser set them. */
export function ruleLines(rules: AuctionRules): string[] {
  const steps = rules.increments
    .map((slab, i) =>
      i === 0
        ? formatAmount(slab.step, rules)
        : `${formatAmount(slab.step, rules)} from ${formatAmount(slab.from, rules)}`,
    )
    .join(", ");
  const lines = [
    `Each team has ${formatAmount(rules.purse, rules)} for a squad of ${rules.min_squad} to ${rules.max_squad}`,
    `Bidding starts at ${formatAmount(rules.base_price, rules)} and rises by ${steps}`,
  ];
  for (const category of rules.categories) {
    lines.push(
      `${category.name}: from ${formatAmount(category.base_price, rules)}` +
        (category.max_per_team === null
          ? ""
          : `, at most ${category.max_per_team} a team`),
    );
  }
  lines.push(
    rules.reoffer_unsold
      ? `Unsold players can come back at ${rules.reoffer_percent} percent of their base price`
      : "Unsold players do not come back",
  );
  lines.push(
    rules.owner_bidding
      ? `Owners bid from their own phones${rules.timer_seconds ? `, ${rules.timer_seconds} seconds a bid` : ""}`
      : "The auctioneer takes every bid",
  );
  return lines;
}
