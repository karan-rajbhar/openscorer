/**
 * Trades after the bidding: players change teams and their prices go with
 * them, so each team's spending is still the sum of what its players cost,
 * plus whatever one team paid the other. The same limits hold as in the
 * auction: purse, largest squad, category limits.
 */

import { amountOf } from "./format";
import { MAX_AMOUNT, teamTotals } from "./rules";
import {
  AuctionError,
  AuctionRefusal,
  type AuctionDoc,
  type ResultsDoc,
  type Trade,
  type TradeSide,
} from "./types";

export const MAX_TRADE_PLAYERS = 10;
export const MAX_TRADE_NOTE = 140;

export interface TradeInput {
  a: TradeSide;
  b: TradeSide;
  /** What team A also pays team B (negative: B pays A). */
  a_pays_b?: number;
  note?: string | null;
}

function refuse(code: string): never {
  throw new AuctionRefusal(code);
}

function cleanSide(side: TradeSide | undefined): TradeSide {
  const ids = Array.isArray(side?.player_ids) ? side.player_ids : [];
  const unique = [...new Set(ids.filter((id) => typeof id === "string"))];
  if (unique.length > MAX_TRADE_PLAYERS) refuse("too_many_players");
  return { team_id: String(side?.team_id ?? ""), player_ids: unique };
}

/**
 * What the two teams cannot hold as their trade leaves them, each by its
 * name: by how much, and what the most is.
 */
export function tooMuch(
  { rules, teams }: Pick<AuctionDoc, "rules" | "teams">,
  after: ResultsDoc,
): string[] {
  const { a, b } = after.trades.at(-1)!;
  const ids = [a.team_id, b.team_id];
  return teamTotals(after, ids).flatMap(({ id, count, spent, cats }) => {
    const { name } = teams.find((t) => t.id === id)!;
    if (count > rules.max_squad) {
      return `${name} would have ${count} players. The most is ${rules.max_squad}`;
    }
    if (spent > rules.purse) {
      return `${name} would be ${amountOf(spent - rules.purse, rules)} short`;
    }
    const full = rules.categories.find(
      (c) => (cats[c.id] ?? 0) > (c.max_per_team ?? Infinity),
    );
    return full
      ? `${name} would have ${cats[full.id]} in ${full.name}. The most is ${full.max_per_team}`
      : [];
  });
}

/**
 * The results with the trade in them, whatever it leaves the teams with
 * ({@link tooMuch}): a screen shows that before anybody confirms.
 * Throws {@link AuctionRefusal} when it is no trade at all.
 */
export function tradeIn(
  teamIds: readonly string[],
  results: ResultsDoc,
  input: TradeInput,
  meta: { id: string; by: string | null; at: string },
): ResultsDoc {
  const a = cleanSide(input.a);
  const b = cleanSide(input.b);
  if (!teamIds.includes(a.team_id) || !teamIds.includes(b.team_id)) {
    refuse("unknown_team");
  }
  if (a.team_id === b.team_id) refuse("same_team");
  const pays = input.a_pays_b ?? 0;
  if (!Number.isInteger(pays) || Math.abs(pays) > MAX_AMOUNT) {
    refuse("bad_amount");
  }
  if (a.player_ids.length + b.player_ids.length === 0 && pays === 0) {
    refuse("empty_trade");
  }

  const holder = new Map(results.sales.map((s) => [s.player_id, s.team_id]));
  const leaves = (side: TradeSide) =>
    side.player_ids.every((id) => holder.get(id) === side.team_id);
  if (!leaves(a) || !leaves(b)) refuse("not_in_team");

  const toB = new Set(a.player_ids);
  const toA = new Set(b.player_ids);
  const trade: Trade = {
    id: meta.id,
    a,
    b,
    a_pays_b: pays,
    note: input.note?.trim().slice(0, MAX_TRADE_NOTE) || null,
    by: meta.by,
    at: meta.at,
  };
  const adjustments = { ...results.adjustments };
  if (pays !== 0) {
    adjustments[a.team_id] = (adjustments[a.team_id] ?? 0) + pays;
    adjustments[b.team_id] = (adjustments[b.team_id] ?? 0) - pays;
  }
  return {
    ...results,
    sales: results.sales.map((sale) => {
      if (toB.has(sale.player_id)) return { ...sale, team_id: b.team_id };
      if (toA.has(sale.player_id)) return { ...sale, team_id: a.team_id };
      return sale;
    }),
    adjustments,
    trades: [...results.trades, trade],
  };
}

/**
 * The results after the trade. Throws {@link AuctionRefusal} when it is none,
 * and {@link AuctionError} when a team cannot hold what it leaves it with:
 * that one says which team.
 */
export function applyTrade(
  auction: Pick<AuctionDoc, "rules" | "teams">,
  results: ResultsDoc,
  input: TradeInput,
  meta: { id: string; by: string | null; at: string },
): ResultsDoc {
  const ids = auction.teams.map((team) => team.id);
  const next = tradeIn(ids, results, input, meta);
  const no = tooMuch(auction, next);
  if (no.length > 0) throw new AuctionError(no.join(". "));
  return next;
}
