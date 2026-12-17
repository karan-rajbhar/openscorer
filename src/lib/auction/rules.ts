/**
 * The auction's rules as pure functions: what the organiser may set, how a
 * bid rises, what a team has left and the most it may bid. The engine, the
 * server and the screens all ask here, so a button is greyed out for the
 * same reason the server would refuse the tap.
 */

import {
  AuctionError,
  type AuctionCategory,
  type AuctionOrder,
  type AuctionRules,
  type IncrementSlab,
  type LiveLot,
  type LiveTeam,
  type PoolPlayer,
  type ResultsDoc,
} from "./types";

export const MAX_AMOUNT = 1_000_000_000;
export const MAX_SQUAD = 40;
export const MAX_CATEGORIES = 8;
export const MAX_SLABS = 6;
export const MAX_CATEGORY_NAME = 30;
export const MIN_TIMER_SECONDS = 5;
export const MAX_TIMER_SECONDS = 300;

const ORDERS: readonly AuctionOrder[] = ["manual", "random", "category"];

export function defaultRules(): AuctionRules {
  return {
    unit: "points",
    currency: "₹",
    purse: 100_000,
    base_price: 1_000,
    increments: [
      { from: 0, step: 500 },
      { from: 10_000, step: 1_000 },
    ],
    min_squad: 11,
    max_squad: 15,
    categories: [],
    order: "manual",
    reoffer_unsold: true,
    reoffer_percent: 50,
    owner_bidding: false,
    timer_seconds: null,
    auto_close: false,
  };
}

function wholeIn(value: unknown, min: number, max: number): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n)) return null;
  return n >= min && n <= max ? n : null;
}

function need(
  value: unknown,
  min: number,
  max: number,
  message: string,
): number {
  const n = wholeIn(value, min, max);
  if (n === null) throw new AuctionError(message);
  return n;
}

function cleanSlabs(raw: unknown): IncrementSlab[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SLABS) {
    throw new AuctionError(`Set between 1 and ${MAX_SLABS} bid steps`);
  }
  const slabs = raw.map((slab) => {
    const s = (slab ?? {}) as Record<string, unknown>;
    return {
      from: need(s.from, 0, MAX_AMOUNT, "A bid step starts at a whole amount"),
      step: need(s.step, 1, MAX_AMOUNT, "A bid step is a whole amount above 0"),
    };
  });
  slabs.sort((a, b) => a.from - b.from);
  if (slabs[0]!.from !== 0) {
    throw new AuctionError("The first bid step starts at 0");
  }
  if (new Set(slabs.map((s) => s.from)).size !== slabs.length) {
    throw new AuctionError("Two bid steps start at the same amount");
  }
  return slabs;
}

/**
 * An id for a new category. Random, never counted up: a number would hand
 * a new category the id of one just removed, and the players and sales
 * still carrying that id would silently join it.
 */
function newCategoryId(taken: Set<string>): string {
  for (;;) {
    const id = `c${Math.random().toString(36).slice(2, 8)}`;
    if (id.length > 1 && !taken.has(id)) return id;
  }
}

function cleanCategories(raw: unknown): AuctionCategory[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_CATEGORIES) {
    throw new AuctionError(`There can be up to ${MAX_CATEGORIES} categories`);
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  // Ids the organiser's players already carry are kept before new ones are
  // made up, so a new category never takes an old one's id.
  for (const c of raw) {
    const id = (c as { id?: unknown } | null)?.id;
    if (typeof id === "string" && /^[\w-]{1,24}$/.test(id)) ids.add(id);
  }
  const kept = new Set<string>();
  return raw.map((category) => {
    const c = (category ?? {}) as Record<string, unknown>;
    const name =
      typeof c.name === "string" ? c.name.replace(/\s+/g, " ").trim() : "";
    if (!name) throw new AuctionError("Give each category a name");
    if (name.length > MAX_CATEGORY_NAME) {
      throw new AuctionError(
        `Keep category names under ${MAX_CATEGORY_NAME} characters`,
      );
    }
    if (names.has(name.toLowerCase())) {
      throw new AuctionError("Use each category name once");
    }
    names.add(name.toLowerCase());
    const own =
      typeof c.id === "string" && ids.has(c.id) && !kept.has(c.id)
        ? c.id
        : null;
    const id = own ?? newCategoryId(ids);
    ids.add(id);
    kept.add(id);
    const limit = c.max_per_team;
    return {
      id,
      name,
      base_price: need(
        c.base_price,
        1,
        MAX_AMOUNT,
        "A category's base price is a whole amount above 0",
      ),
      max_per_team:
        limit == null || limit === ""
          ? null
          : need(
              limit,
              1,
              MAX_SQUAD,
              "A category's limit is a whole number of players",
            ),
    };
  });
}

/** The organiser's rules, checked and tidied; throws {@link AuctionError}. */
export function cleanRules(raw: unknown): AuctionRules {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new AuctionError("The auction rules are missing");
  }
  const r = raw as Record<string, unknown>;
  const currency = typeof r.currency === "string" ? r.currency.trim() : "";
  const min_squad = need(
    r.min_squad,
    1,
    MAX_SQUAD,
    `The smallest squad is between 1 and ${MAX_SQUAD} players`,
  );
  const max_squad = need(
    r.max_squad,
    min_squad,
    MAX_SQUAD,
    `The largest squad is between the smallest and ${MAX_SQUAD} players`,
  );
  const owner_bidding = r.owner_bidding === true;
  const timer =
    owner_bidding && r.timer_seconds != null && r.timer_seconds !== ""
      ? need(
          r.timer_seconds,
          MIN_TIMER_SECONDS,
          MAX_TIMER_SECONDS,
          `The clock runs between ${MIN_TIMER_SECONDS} and ${MAX_TIMER_SECONDS} seconds`,
        )
      : null;
  const rules: AuctionRules = {
    unit: r.unit === "money" ? "money" : "points",
    currency: currency ? currency.slice(0, 4) : "₹",
    purse: need(r.purse, 1, MAX_AMOUNT, "The purse is a whole amount above 0"),
    base_price: need(
      r.base_price,
      1,
      MAX_AMOUNT,
      "The base price is a whole amount above 0",
    ),
    increments: cleanSlabs(r.increments),
    min_squad,
    max_squad,
    categories: cleanCategories(r.categories),
    order: ORDERS.includes(r.order as AuctionOrder)
      ? (r.order as AuctionOrder)
      : "manual",
    reoffer_unsold: r.reoffer_unsold !== false,
    reoffer_percent:
      r.reoffer_percent == null
        ? 50
        : need(
            r.reoffer_percent,
            10,
            100,
            "An unsold player comes back at 10 to 100 percent of the base price",
          ),
    owner_bidding,
    timer_seconds: timer,
    auto_close: timer !== null && r.auto_close === true,
  };
  const least = rules.min_squad * floorPrice(rules);
  if (rules.purse < least) {
    throw new AuctionError(
      `The purse cannot fill a squad of ${rules.min_squad} at the lowest base price (${least} needed)`,
    );
  }
  return rules;
}

/** The least a bid standing at `amount` must rise by. */
export function stepAt(
  rules: Pick<AuctionRules, "increments">,
  amount: number,
): number {
  let step = rules.increments[0]?.step ?? 1;
  for (const slab of rules.increments) {
    if (slab.from <= amount) step = slab.step;
  }
  return step;
}

/** The cheapest a player can start at: what a team keeps per empty place. */
export function floorPrice(
  rules: Pick<AuctionRules, "base_price" | "categories">,
): number {
  return Math.min(
    rules.base_price,
    ...rules.categories.map((c) => c.base_price),
  );
}

/**
 * Where a player's bidding starts: their own base price, else their
 * category's, else the rules'. An unsold player brought back (`reoffer`)
 * starts at `reoffer_percent` of it.
 */
export function basePriceOf(
  rules: Pick<AuctionRules, "base_price" | "categories" | "reoffer_percent">,
  player: Pick<PoolPlayer, "base_price" | "category_id">,
  reoffer = false,
): number {
  const category = rules.categories.find((c) => c.id === player.category_id);
  const base = player.base_price ?? category?.base_price ?? rules.base_price;
  if (!reoffer) return base;
  return Math.max(1, Math.round((base * rules.reoffer_percent) / 100));
}

/** The least the next bid must be: the base, then the standing bid's step. */
export function nextBidOf(
  rules: Pick<AuctionRules, "increments">,
  lot: Pick<LiveLot, "amount" | "base">,
): number {
  return lot.amount === null
    ? lot.base
    : lot.amount + stepAt(rules, lot.amount);
}

/**
 * Every team's spending, players and players per category, counted from
 * the results. The one way a purse is worked out.
 */
export function teamTotals(
  results: Pick<ResultsDoc, "sales" | "adjustments">,
  teamIds: readonly string[],
): LiveTeam[] {
  const totals = new Map<string, LiveTeam>(
    teamIds.map((id) => [
      id,
      { id, spent: results.adjustments[id] ?? 0, count: 0, cats: {} },
    ]),
  );
  for (const sale of results.sales) {
    const team = totals.get(sale.team_id);
    if (!team) continue;
    team.spent += sale.price;
    team.count += 1;
    if (sale.category_id) {
      team.cats[sale.category_id] = (team.cats[sale.category_id] ?? 0) + 1;
    }
  }
  return [...totals.values()];
}

export interface Standing {
  spent: number;
  left: number;
  count: number;
  /** Places still open in the largest squad. */
  slots: number;
  /** Players still needed for the smallest squad. */
  needed: number;
  /** Kept back to fill those places at the floor price. */
  reserve: number;
  /** The most the team may bid for one more player. */
  max_bid: number;
}

/**
 * What a team has left and the most it may bid: its purse less what the
 * other players it still needs would cost at the floor price.
 */
export function standingOf(
  rules: Pick<
    AuctionRules,
    "purse" | "min_squad" | "max_squad" | "base_price" | "categories"
  >,
  team: Pick<LiveTeam, "spent" | "count">,
): Standing {
  const left = rules.purse - team.spent;
  const slots = Math.max(0, rules.max_squad - team.count);
  const needed = Math.max(0, rules.min_squad - team.count);
  const reserve = Math.max(0, needed - 1) * floorPrice(rules);
  return {
    spent: team.spent,
    left,
    count: team.count,
    slots,
    needed,
    reserve,
    max_bid: slots > 0 ? Math.max(0, left - reserve) : 0,
  };
}

/**
 * Why `team` cannot take a player of `categoryId` at `price`; null when it
 * can. Codes are worded by `auctionMessage`.
 */
export function holdRefusal(
  rules: AuctionRules,
  team: LiveTeam,
  categoryId: string | null,
  price: number,
): string | null {
  const standing = standingOf(rules, team);
  if (standing.slots <= 0) return "squad_full";
  const limit = rules.categories.find((c) => c.id === categoryId)?.max_per_team;
  if (limit != null && (team.cats[categoryId ?? ""] ?? 0) >= limit) {
    return "category_full";
  }
  if (price > standing.left) return "purse_exceeded";
  if (price > standing.max_bid) return "reserve_needed";
  return null;
}

/** Whether `value` can be an amount: whole and above zero. */
export function isAmount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_AMOUNT
  );
}

/** Why `team` cannot bid `amount` on the lot; null when it can. */
export function bidRefusal(
  rules: AuctionRules,
  lot: LiveLot,
  team: LiveTeam,
  amount: number,
): string | null {
  if (!isAmount(amount)) return "bad_amount";
  if (lot.team_id === team.id) return "already_leading";
  if (amount < nextBidOf(rules, lot)) return "bid_too_low";
  return holdRefusal(rules, team, lot.category_id, amount);
}
