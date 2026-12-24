/**
 * Trades after the bidding: players change teams and their prices go with
 * them, so each team's spending is still the sum of what its players cost,
 * plus whatever one team paid the other. The same limits hold as in the
 * auction: purse, largest squad, category limits.
 */

import { MAX_AMOUNT, teamTotals } from "./rules";
import {
  AuctionRefusal,
  type AuctionRules,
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

/** Why a team cannot hold what the trade leaves it with; null when it can. */
export function overLimit(
  rules: AuctionRules,
  results: Pick<ResultsDoc, "sales" | "adjustments">,
  teamId: string,
): string | null {
  const [team] = teamTotals(results, [teamId]);
  if (!team) return "unknown_team";
  if (team.count > rules.max_squad) return "squad_full";
  if (team.spent > rules.purse) return "purse_exceeded";
  for (const category of rules.categories) {
    const limit = category.max_per_team;
    if (limit != null && (team.cats[category.id] ?? 0) > limit) {
      return "category_full";
    }
  }
  return null;
}

/**
 * The results with the trade in them, whatever it leaves the teams with
 * ({@link overLimit}): the phone app shows that before anybody confirms.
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
 * The results after the trade; throws {@link AuctionRefusal} when it
 * cannot be made.
 */
export function applyTrade(
  rules: AuctionRules,
  teamIds: readonly string[],
  results: ResultsDoc,
  input: TradeInput,
  meta: { id: string; by: string | null; at: string },
): ResultsDoc {
  const next = tradeIn(teamIds, results, input, meta);
  const { a, b } = next.trades.at(-1)!;
  const refusal =
    overLimit(rules, next, a.team_id) ?? overLimit(rules, next, b.team_id);
  if (refusal) refuse(refusal);
  return next;
}
