import { emptyResults, needsOf, step } from "~/lib/auction/engine";
import { defaultRules } from "~/lib/auction/rules";
import type { Actor, AuctionAction, AuctionCommand, AuctionDoc, AuctionRules, LiveDoc, LotDoc, PoolPlayer, ResultsDoc } from "~/lib/auction/types";

const ORGANISER: Actor = { uid: "org", organiser: true };
const NAMES = { lions: "Lions", tigers: "Tigers", bears: "Bears", hawks: "Hawks" };
export type Team = keyof typeof NAMES;
export const start: AuctionAction = { type: "start" };
export const next = (player_id: string): AuctionAction => ({ type: "next", player_id });
export const owner = (team: Team): Actor => ({ uid: `owner of ${team}`, organiser: false });

/**
 * The server of an auction: the site's own engine, its documents in memory.
 * Bids open at 200 and go up by 100. Where there are categories, the players
 * are in them by turns. `done`: what was by then, or the first player is up.
 */
export function server(rules: Partial<AuctionRules> = {}, done = [start, next("p1")]) {
  const groups = rules.categories ?? [];
  const player = (id: string, i: number): PoolPlayer => ({ id, name: `Player ${id}`, username: null, avatar_url: null, role: null, batting_hand: null, bowling_style: null, category_id: groups[i % groups.length]?.id ?? null, base_price: null, stats: null });
  let auction: AuctionDoc = {
    id: "t1", tournament_id: "t1", name: "Harvest Cup", status: "setup",
    rules: { ...defaultRules(), purse: 10_000, base_price: 200, increments: [{ from: 0, step: 100 }], min_squad: 1, max_squad: 5, order: "manual", owner_bidding: true, ...rules },
    teams: Object.entries(NAMES).map(([id, name]) => ({ id, name, short_name: null, logo_url: null, primary_color: null, owners: [{ id: `owner of ${id}`, name: "Asha" }] })),
    registration_open: false, squads_synced_at: null, run: 1, created_by: "org", created_at: null, updated_at: null, version: 1,
  };
  const pool = { id: "t1", players: ["p1", "p2", "p3", "p4"].map(player), version: 1, updated_at: null };
  let results: ResultsDoc = emptyResults("t1");
  let live: LiveDoc | null = null;
  const lots = new Map<number, LotDoc>();
  let n = 0;
  const run = (command: AuctionCommand, actor = ORGANISER) => {
    const needs = needsOf(command, live);
    const made = step(
      { auction, live, results: needs.results ? results : null, pool: needs.pool ? pool : null, lot: needs.lot === null ? null : (lots.get(needs.lot) ?? null) },
      command, actor, { now: new Date().toISOString(), random: () => 0 },
    );
    if (made.status !== "applied") return;
    const { writes } = made;
    live = writes.live;
    auction = writes.auction ?? auction;
    results = writes.results ?? results;
    if (writes.lot) lots.set(writes.lot.seq, writes.lot);
  };
  /** Somebody else, on another screen. */
  const other = (action: AuctionAction, actor?: Actor) => run({ ...action, id: `other-${++n}`, rev: live?.rev ?? 0 }, actor);
  done.forEach((action) => other(action));
  return {
    run, other,
    /** Other rules, set on the website. */
    rule: (changed: Partial<AuctionRules>) => { auction = { ...auction, rules: { ...auction.rules, ...changed } }; },
    /** "Start over" on the website. */
    over: () => {
      auction = { ...auction, status: "setup", run: auction.run + 1 };
      results = emptyResults("t1");
      live = null;
      lots.clear();
    },
    /** The squads went into the teams. */
    copied: () => { auction = { ...auction, squads_synced_at: new Date().toISOString() }; },
    auction: () => auction,
    live: () => live!,
    docs: () => ({ auctions: auction, auction_pool: pool, auction_results: results, auction_live: live }),
  };
}
