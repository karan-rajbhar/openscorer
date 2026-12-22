import { emptyResults } from "~/lib/auction/engine";
import { defaultRules, teamTotals } from "~/lib/auction/rules";
import type {
  AuctionData,
  AuctionDoc,
  AuctionRules,
  AuctionTeam,
  LiveDoc,
  LiveLot,
  PoolPlayer,
  Sale,
} from "~/lib/auction/types";

/** A small auction for component tests: two teams, four players. */

export const T = "11111111-2222-4333-8444-555555555555";

export function team(id: string, name: string, owner?: string): AuctionTeam {
  return {
    id,
    name,
    short_name: name.slice(0, 3).toUpperCase(),
    logo_url: null,
    primary_color: null,
    owners: owner ? [{ id: owner, name: "Owner" }] : [],
  };
}

export function player(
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

export function sale(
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

export function lot(over: Partial<LiveLot> = {}): LiveLot {
  return {
    seq: 1,
    player_id: "p1",
    name: "Asha Rao",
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

export interface FixtureOptions {
  rules?: Partial<AuctionRules>;
  status?: AuctionDoc["status"];
  /** The player on the block; null for none. */
  lot?: LiveLot | null;
  sales?: Sale[];
  unsold?: string[];
  last?: LiveDoc["last"];
  undo?: number | null;
  teams?: AuctionTeam[];
  /** The group the last player was drawn from. */
  draw_from?: string;
  /** Players added to the pool after the usual four. */
  more?: PoolPlayer[];
}

/** The four documents of an auction in the given state. */
export function auctionData(options: FixtureOptions = {}): AuctionData {
  const status = options.status ?? "live";
  const rules: AuctionRules = {
    ...defaultRules(),
    purse: 10_000,
    base_price: 200,
    increments: [{ from: 0, step: 100 }],
    min_squad: 2,
    max_squad: 4,
    ...options.rules,
  };
  const teams = options.teams ?? [
    team("ta", "Lions", "owner-a"),
    team("tb", "Tigers"),
  ];
  const players = [
    player("p1", "Asha Rao", {
      role: "all_rounder",
      stats: {
        matches: 12,
        runs: 340,
        wickets: 9,
        strike_rate: 131,
        economy: 7,
      },
    }),
    player("p2", "Bala Iyer"),
    player("p3", "Chetan Shah"),
    player("p4", "Dev Patel"),
    ...(options.more ?? []),
  ];
  const results = {
    ...emptyResults(T),
    sales: options.sales ?? [],
    unsold: (options.unsold ?? []).map((id) => ({
      player_id: id,
      name: players.find((p) => p.id === id)?.name ?? id,
      lot: 1,
      rounds: 1,
      at: "2026-12-16T10:00:00.000Z",
    })),
  };
  const auction: AuctionDoc = {
    id: T,
    tournament_id: T,
    name: "Summer League",
    status,
    rules,
    teams,
    registration_open: false,
    squads_synced_at: null,
    run: 1,
    created_by: "org",
    created_at: null,
    updated_at: null,
    version: 1,
  };
  const live: LiveDoc | null =
    status === "setup"
      ? null
      : {
          id: T,
          status,
          lot: options.lot ?? null,
          last: options.last ?? null,
          undo: options.undo ?? null,
          teams: teamTotals(
            results,
            teams.map((t) => t.id),
          ),
          lots: options.lot?.seq ?? 0,
          screen: "auto",
          rev: 7,
          results_version: 0,
          version: 7,
          draw_from: options.draw_from ?? null,
          recent_command_ids: [],
          updated_at: null,
        };
  return {
    auction,
    pool: { id: T, players, version: 1, updated_at: null },
    results,
    live,
  };
}
