import { defaultRules } from "~/lib/auction/rules";
import { applyTrade } from "~/lib/auction/trade";
import type { AuctionData, AuctionDoc, AuctionRules, PoolPlayer, ResultsDoc, Sale } from "~/lib/auction/types";

export interface AuctionOptions {
  auction?: Partial<Omit<AuctionDoc, "rules" | "teams">>;
  rules?: Partial<AuctionRules>;
  /** Their names. */
  teams?: readonly string[];
  /** So many are in each team. */
  players?: number;
  unsold?: number;
  /** Not brought up yet. */
  waiting?: number;
  /** The first two teams change a player each time, and one pays the other. */
  trades?: number;
  /** The others are "Player 7". */
  names?: readonly string[];
  /** Another number is another auction. */
  dice?: number;
}

const AT = "2026-12-16T10:00:00.000Z";
const ROLES = ["batter", "bowler", "all_rounder", "wicket_keeper", null];
const CATEGORIES = [
  { id: "m", name: "Marquee", base_price: 5_000, max_per_team: null },
  { id: "u", name: "Under 19", base_price: 1_000, max_per_team: null },
];

/** An auction made up with dice that always fall alike: no team spends more than its purse. */
export function playedAuction({ auction, rules: own, teams = ["Lions", "Tigers"], players = 5, unsold = 3, waiting = 0, trades = 0, names = [], dice = 1 }: AuctionOptions = {}): AuctionData {
  let seed = dice;
  const roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const one = <T,>(of: readonly T[]) => of[Math.floor(roll() * of.length)]!;
  const rules: AuctionRules = { ...defaultRules(), categories: CATEGORIES, min_squad: 1, max_squad: 40, ...own };
  const pool = Array.from({ length: teams.length * players + unsold + waiting }, (_, i): PoolPlayer => ({
    id: `p${i}`, name: names[i] ?? `Player ${i + 1}`, username: null, avatar_url: null, role: one(ROLES), batting_hand: null, bowling_style: null,
    category_id: rules.categories.length > 0 && roll() < 0.3 ? one(rules.categories).id : null, base_price: null, stats: null,
  }));
  const step = rules.increments[0]!.step;
  const sales = teams.flatMap((_, t) => {
    let left = rules.purse * 0.95;
    return pool.slice(t * players, (t + 1) * players).map((p, i): Sale => {
      const free = left - (players - i) * rules.base_price;
      const price = rules.base_price + Math.floor((free * roll() ** 2 * 0.6) / step) * step;
      left -= price;
      const kind = i === 0 ? "pre" : roll() < 0.1 ? "direct" : "bid";
      return { player_id: p.id, name: p.name, team_id: `t${t}`, price, lot: kind === "bid" ? i : null, kind, category_id: p.category_id, at: AT };
    });
  });
  const passed = pool.slice(sales.length, sales.length + unsold).map((p, i) => ({ player_id: p.id, name: p.name, lot: i, rounds: roll() < 0.3 ? 2 : 1, at: AT }));
  const sides = teams.map((name, t) => ({ id: `t${t}`, name, short_name: null, logo_url: null, primary_color: null, owners: [] }));
  let results: ResultsDoc = { id: "a", sales, unsold: passed, trades: [], adjustments: {}, version: 1, updated_at: AT };
  for (let n = 0; n < trades; n++) {
    const [a, b] = ["t0", "t1"].map((team_id) => ({ team_id, player_ids: [results.sales.filter((s) => s.team_id === team_id).sort((x, y) => x.price - y.price)[n]!.player_id] }));
    results = applyTrade({ rules, teams: sides }, results, { a: a!, b: b!, a_pays_b: n % 2 ? 0 : step, note: n % 2 ? null : "Agreed by both captains" }, { id: `tr${n}`, by: null, at: AT });
  }
  return {
    auction: {
      id: "a", tournament_id: "a", name: "Winter Cup", status: waiting > 0 ? "live" : "finished", rules,
      teams: sides,
      registration_open: false, squads_synced_at: null, run: 1, created_by: null, created_at: AT, updated_at: AT, version: 1, ...auction,
    },
    pool: { id: "a", players: pool, version: 1, updated_at: AT },
    results,
    live: null,
  };
}
