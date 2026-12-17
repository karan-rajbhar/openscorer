/**
 * The auction as spreadsheets, as other auction tools hand them out: the
 * squads (who went to which team, for what, and how) and every player in
 * the pool (where each stands, with their figures). Built on the device
 * from the documents the screen already holds, so a download reads
 * nothing. Amounts are plain numbers in the rules' unit, so a sheet can
 * sum and sort them.
 */

import { csvText } from "~/lib/csv";
import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import {
  categoryOf,
  saleKindLabel,
  startingPrice,
  type AuctionSummary,
} from "./summary";
import type {
  AuctionDoc,
  AuctionRules,
  AuctionStatus,
  PoolDoc,
  PoolPlayer,
} from "./types";

/** "Price (₹)" or "Price (points)". */
function priceHead(label: string, rules: AuctionRules): string {
  return `${label} (${rules.unit === "money" ? rules.currency : "points"})`;
}

/** Role, batting and bowling, each in its own column. */
function playerColumns(player: PoolPlayer | null): string[] {
  return [
    playingRoleLabel(player?.role) ?? "",
    player
      ? playerDetailLine({ batting_hand: player.batting_hand as never })
      : "",
    player
      ? playerDetailLine({ bowling_style: player.bowling_style as never })
      : "",
  ];
}

/** Every team's players, dearest first, team by team. */
export function squadsCsv(
  auction: Pick<AuctionDoc, "rules">,
  summary: Pick<AuctionSummary, "teams">,
): string {
  const { rules } = auction;
  return csvText(
    [
      "Team",
      "Player",
      "Role",
      "Batting",
      "Bowling",
      "Category",
      priceHead("Price", rules),
      "How",
    ],
    summary.teams.flatMap(({ team, players }) =>
      players.map((p) => [
        team.name,
        p.name,
        ...playerColumns(p.player),
        categoryOf(rules, p.category_id)?.name ?? "",
        p.price,
        saleKindLabel(p.kind),
      ]),
    ),
  );
}

/**
 * Every player in the pool, A to Z: sold or placed (and where), unsold,
 * on the block, still to come (or, once it is over, not auctioned), with
 * where their bidding starts and their career figures.
 */
export function playersCsv(
  auction: Pick<AuctionDoc, "rules">,
  pool: Pick<PoolDoc, "players"> | null,
  summary: Pick<AuctionSummary, "teams" | "unsold" | "on_block">,
  status: AuctionStatus,
): string {
  const { rules } = auction;
  const bought = new Map(
    summary.teams.flatMap(({ team, players }) =>
      players.map((p) => [p.id, { team: team.name, sale: p }] as const),
    ),
  );
  const unsold = new Set(summary.unsold.map((u) => u.player.id));
  const players = [...(pool?.players ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return csvText(
    [
      "Player",
      "Status",
      "Team",
      priceHead("Price", rules),
      "Category",
      priceHead("Base price", rules),
      "Role",
      "Batting",
      "Bowling",
      "Matches",
      "Runs",
      "Wickets",
      "Strike rate",
      "Economy",
      "Catches",
    ],
    players.map((player) => {
      const held = bought.get(player.id);
      const where = held
        ? held.sale.kind === "bid"
          ? "Sold"
          : "Placed"
        : summary.on_block?.id === player.id
          ? "On the block"
          : unsold.has(player.id)
            ? "Unsold"
            : status === "finished"
              ? "Not auctioned"
              : "To come";
      const stats = player.stats;
      return [
        player.name,
        where,
        held?.team ?? "",
        held?.sale.price ?? "",
        categoryOf(rules, held?.sale.category_id ?? player.category_id)?.name ??
          "",
        startingPrice(rules, player),
        ...playerColumns(player),
        stats?.matches ?? "",
        stats ? stats.runs : "",
        stats ? stats.wickets : "",
        stats?.strike_rate ?? "",
        stats?.economy ?? "",
        stats?.catches ?? "",
      ];
    }),
  );
}

/** "Summer League – auction squads 2026-12-17.csv" */
export function auctionFileName(
  tournamentName: string,
  label: string,
  date: Date = new Date(),
): string {
  const safe =
    tournamentName
      .replace(/[\\/:*?"<>|\r\n]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Tournament";
  return `${safe} – auction ${label} ${date.toISOString().slice(0, 10)}.csv`;
}
