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
import { amountOf, formatAmount, playersText } from "./format";

export const MAX_AMOUNT = 1_000_000_000;
export const MAX_SQUAD = 40;
export const MAX_OWNERS = 5;
export const MAX_CATEGORIES = 8;
export const MAX_SLABS = 6;
export const MAX_CATEGORY_NAME = 30;
export const MIN_TIMER_SECONDS = 5;
export const MAX_TIMER_SECONDS = 300;

/** Why nobody more can be asked to bid for a team. */
export const OWNERS_FULL = `A team has ${MAX_OWNERS} owners at most, with those who were asked`;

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

/** A mistake in one field of the rules form. */
function wrong(message: string, field: string): AuctionError {
  return new AuctionError(message, null, field);
}

function need(
  value: unknown,
  min: number,
  max: number,
  message: string,
  field: string,
): number {
  const n = wholeIn(value, min, max);
  if (n === null) {
    // "Above 0" is no answer to an amount that is too large.
    const most = max === MAX_AMOUNT && Number(value) > max;
    throw wrong(
      most ? `The most is ${max.toLocaleString("en-IN")}` : message,
      field,
    );
  }
  return n;
}

function cleanSlabs(raw: unknown): IncrementSlab[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SLABS) {
    throw wrong(`Set between 1 and ${MAX_SLABS} bid steps`, "increments");
  }
  const seen = new Set<number>();
  const slabs = raw.map((slab, i) => {
    const s = (slab ?? {}) as Record<string, unknown>;
    const from = need(
      s.from,
      0,
      MAX_AMOUNT,
      "A bid step starts at a whole amount",
      `increments.${i}.from`,
    );
    // The later of two steps from one amount is the one to change.
    if (seen.has(from)) {
      throw wrong(
        "Two bid steps start at the same amount",
        `increments.${i}.from`,
      );
    }
    seen.add(from);
    return {
      from,
      step: need(
        s.step,
        1,
        MAX_AMOUNT,
        "A bid step is a whole amount above 0",
        `increments.${i}.step`,
      ),
    };
  });
  if (!seen.has(0)) {
    throw wrong("The first bid step starts at 0", "increments.0.from");
  }
  return slabs.sort((a, b) => a.from - b.from);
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
    throw wrong(
      `There can be up to ${MAX_CATEGORIES} categories`,
      "categories",
    );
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
  return raw.map((category, i) => {
    const c = (category ?? {}) as Record<string, unknown>;
    const at = (key: string) => `categories.${i}.${key}`;
    const name =
      typeof c.name === "string" ? c.name.replace(/\s+/g, " ").trim() : "";
    if (!name) throw wrong("Give each category a name", at("name"));
    if (name.length > MAX_CATEGORY_NAME) {
      throw wrong(
        `Keep a category's name to ${MAX_CATEGORY_NAME} characters`,
        at("name"),
      );
    }
    if (names.has(name.toLowerCase())) {
      throw wrong("Use each category name once", at("name"));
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
        at("base_price"),
      ),
      max_per_team:
        limit == null || limit === ""
          ? null
          : need(
              limit,
              1,
              MAX_SQUAD,
              `A category's limit is between 1 and ${MAX_SQUAD} players`,
              at("max_per_team"),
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
    "min_squad",
  );
  const max_squad = need(
    r.max_squad,
    min_squad,
    MAX_SQUAD,
    `The largest squad is between the smallest and ${MAX_SQUAD} players`,
    "max_squad",
  );
  const owner_bidding = r.owner_bidding === true;
  const timer =
    owner_bidding && r.timer_seconds != null && r.timer_seconds !== ""
      ? need(
          r.timer_seconds,
          MIN_TIMER_SECONDS,
          MAX_TIMER_SECONDS,
          `The clock runs between ${MIN_TIMER_SECONDS} and ${MAX_TIMER_SECONDS} seconds`,
          "timer_seconds",
        )
      : null;
  const rules: AuctionRules = {
    unit: r.unit === "money" ? "money" : "points",
    currency: currency ? currency.slice(0, 4) : "₹",
    purse: need(
      r.purse,
      1,
      MAX_AMOUNT,
      "The purse is a whole amount above 0",
      "purse",
    ),
    base_price: need(
      r.base_price,
      1,
      MAX_AMOUNT,
      "The base price is a whole amount above 0",
      "base_price",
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
            "reoffer_percent",
          ),
    owner_bidding,
    timer_seconds: timer,
    auto_close: timer !== null && r.auto_close === true,
  };
  const floor = floorPrice(rules);
  const least = rules.min_squad * floor;
  if (rules.purse < least) {
    throw wrong(
      `Teams cannot fill their squads: ${playersText(rules.min_squad)} at ${formatAmount(floor, rules)} each is ${formatAmount(least, rules)}, more than the purse. Raise the purse or lower the base price`,
      "purse",
    );
  }
  return rules;
}

/** What is wrong with a base price above the purse; null when a team can pay it. */
export const tooDear = (price: number, rules: AuctionRules): string | null =>
  price > rules.purse
    ? `Nobody could bid: a team has ${amountOf(rules.purse, rules)} to spend`
    : null;

/** The same, where the purse goes below what somebody starts at. */
export const tooPoor = (
  who: string,
  price: number,
  rules: AuctionRules,
): string =>
  `Nobody could bid for ${who}: they start at ${amountOf(price, rules)}`;

/**
 * `now`, if every base price that `was` within the purse still is, and so is
 * every one that changed. One above it from before this was asked stays: such
 * an auction still takes every other change.
 */
function payable(was: AuctionRules, now: AuctionRules): AuctionRules {
  const prices = ({ base_price, categories }: AuctionRules) => [
    { id: "", who: "no category", base_price, field: "base_price" },
    ...categories.map((c, i) => ({
      id: c.id,
      who: c.name,
      base_price: c.base_price,
      field: `categories.${i}.base_price`,
    })),
  ];
  const before = new Map(prices(was).map((p) => [p.id, p.base_price]));
  for (const { id, who, base_price, field } of prices(now)) {
    const no = tooDear(base_price, now);
    if (!no) continue;
    if (before.get(id) !== base_price) throw wrong(no, field);
    if (!tooDear(base_price, was)) {
      throw wrong(tooPoor(`players in ${who}`, base_price, now), "purse");
    }
  }
  return now;
}

/**
 * A change to the rules: only what is being changed, laid over the rules as
 * they are stored, so two organisers changing different ones keep both.
 */
export interface RulesChange extends Partial<Record<keyof AuctionRules, unknown>> {
  /** The categories' ids in the order they come up. */
  category_order?: readonly string[];
  /** What changes in the category with this id; without an id, a new one. */
  category?: Record<string, unknown>;
  /** The id of a category to remove. */
  without_category?: string;
}

/** `rules` with `change` in them, checked ({@link cleanRules}, {@link payable}). */
export function changedRules(
  rules: AuctionRules,
  change: unknown,
): AuctionRules {
  if (!change || typeof change !== "object" || Array.isArray(change)) {
    throw new AuctionError("The auction rules are missing");
  }
  const { category_order, category, without_category, ...fields } =
    change as RulesChange;
  if (category === undefined && !without_category && !category_order) {
    return payable(rules, cleanRules({ ...rules, ...fields }));
  }
  let categories: Array<Record<string, unknown>> = rules.categories.map(
    (c) => ({ ...c }),
  );
  if (without_category) {
    categories = categories.filter((c) => c.id !== without_category);
  }
  if (category) {
    if (!category.id) categories.push(category);
    else if (!categories.some((c) => c.id === category.id)) {
      throw new AuctionError("This category has been removed");
    } else {
      categories = categories.map((c) =>
        c.id === category.id ? { ...c, ...category } : c,
      );
    }
  }
  if (Array.isArray(category_order)) {
    // One the form had not heard of keeps its place after the others.
    const place = (c: Record<string, unknown>) => {
      const at = category_order.indexOf(String(c.id));
      return at < 0 ? category_order.length : at;
    };
    categories.sort((a, b) => place(a) - place(b));
  }
  return payable(rules, cleanRules({ ...rules, ...fields, categories }));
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

/** Bids worked out for a preview, at most: a tiny step cannot run away. */
const LADDER_BIDS = 2_000;

/**
 * How bidding goes up from `start`, for the rules form's preview: the
 * first three bids of each level of steps and the last before the next
 * level, a null where bids are left out, and a null at the end (it goes
 * on). Into the last level by two steps, so its step shows.
 */
export function bidLadder(
  rules: Pick<AuctionRules, "increments">,
  start: number,
): Array<number | null> {
  const last = rules.increments.at(-1) ?? { from: 0, step: 1 };
  const until = Math.max(last.from, start) + 2 * last.step;
  const levelOf = (amount: number) =>
    rules.increments.filter((slab) => slab.from <= amount).length;
  const levels: number[][] = [];
  let amount = start;
  for (let i = 0; i < LADDER_BIDS && amount <= until; i++) {
    const level = levelOf(amount);
    const current = levels.at(-1);
    if (current && levelOf(current[0]!) === level) current.push(amount);
    else levels.push([amount]);
    amount += Math.max(1, stepAt(rules, amount));
  }
  return levels.flatMap((bids, i) => {
    if (i === levels.length - 1) return [...bids.slice(0, 3), null];
    return bids.length <= 4 ? bids : [...bids.slice(0, 3), null, bids.at(-1)!];
  });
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
 * Bids above the next one, for a quick jump: the next bid, then one, two
 * and four steps on from it, each step the one the rules give at that
 * amount. A team that means business says so in one tap.
 */
export function quickBids(
  rules: Pick<AuctionRules, "increments">,
  lot: Pick<LiveLot, "amount" | "base">,
): number[] {
  const ladder = [nextBidOf(rules, lot)];
  while (ladder.length < 5) {
    const last = ladder[ladder.length - 1]!;
    ladder.push(last + Math.max(1, stepAt(rules, last)));
  }
  return [ladder[0]!, ladder[1]!, ladder[2]!, ladder[4]!];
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

/** Where a team would stand after winning one more player at `price`. */
export function standingAfter(
  rules: Pick<
    AuctionRules,
    "purse" | "min_squad" | "max_squad" | "base_price" | "categories"
  >,
  team: Pick<LiveTeam, "spent" | "count">,
  price: number,
): Standing {
  return standingOf(rules, {
    spent: team.spent + price,
    count: team.count + 1,
  });
}

/**
 * The teams outside `mine` that could still answer a bid of `amount` on
 * the lot (at the next step above it), with the most each may bid, the
 * deepest pocket first. The team holding the bid counts: it may answer.
 */
export function rivalsAfter(
  rules: AuctionRules,
  lot: Pick<LiveLot, "category_id">,
  totals: readonly LiveTeam[],
  mine: readonly string[],
  amount: number,
): Array<{ id: string; max_bid: number }> {
  const answer = amount + stepAt(rules, amount);
  return totals
    .filter(
      (team) =>
        !mine.includes(team.id) &&
        holdRefusal(rules, team, lot.category_id, answer) === null,
    )
    .map((team) => ({ id: team.id, max_bid: standingOf(rules, team).max_bid }))
    .sort((a, b) => b.max_bid - a.max_bid);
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
