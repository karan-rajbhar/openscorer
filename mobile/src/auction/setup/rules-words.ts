import { amountHint, playersText, typedAmount, type AmountStyle } from "~/lib/auction/format";
import { levelMistake, typedLadder, type TypedLevel } from "~/lib/auction/levels";
import { basePriceOf, changedRules, type RulesChange } from "~/lib/auction/rules";
import { affordText, stepsText } from "~/lib/auction/summary";
import { AuctionError, type AuctionCategory, type AuctionOrder, type AuctionRules, type AuctionTeam } from "~/lib/auction/types";
import type { LiveAuction } from "../use-live-auction";
import { amountOf, amountOnKey } from "../words";

/** An auction's rules in words, and what a change of one of them sends. No phone code: tested in `src/lib/app-auction`. */

/** A rule with a sheet of its own (the others are on or off), by the name of its field in the rules: a mistake in it begins with that. */
export type Rule = "purse" | "base_price" | "unit" | "squads" | "increments" | "order" | "reoffer_percent" | "timer_seconds";

export const RULE_TITLE: Record<Rule, string> = {
  purse: "Purse for each team",
  base_price: "Usual base price",
  unit: "Points or money",
  squads: "Players in a squad",
  increments: "How much a bid adds",
  order: "Who comes next",
  reoffer_percent: "At this part of their base price",
  timer_seconds: "Seconds for each bid",
};

/** Under its name in the sheet that changes it. */
export const RULE_ABOUT: Record<Rule, string> = {
  purse: "What each team can spend",
  base_price: "Where bidding starts for a player with no price of their own and no category",
  unit: "Only how amounts are written. Nobody pays here",
  squads: "How many players a team buys",
  increments: "On top of the bid before it",
  order: "While it runs you can still bring up anybody by name",
  reoffer_percent: "For players nobody bid for, when they come up again",
  timer_seconds: "It starts again with every bid",
};

export const ORDERS: readonly (readonly [AuctionOrder, string, string])[] = [
  ["manual", "You choose", "You tap each player in the list"],
  ["random", "Drawn by lot", "From everybody still to come"],
  ["category", "Category by category", "One after the other, drawn by lot inside each"],
];

/** A line never ends between a figure and its "pts". */
const whole = (text: string) => text.replace(/(\d) pts/g, "$1\u00a0pts");

/** What a player starts at who comes up again. */
const again = (rules: AuctionRules) => amountOf(basePriceOf(rules, { base_price: null, category_id: null }, true), rules);

/** As it is now, under its name. */
export function ruleSays(rule: Rule, rules: AuctionRules): string {
  const { min_squad: min, max_squad: max, order, categories, reoffer_percent: percent, timer_seconds: seconds } = rules;
  switch (rule) {
    case "purse":
    case "base_price": return amountOf(rules[rule], rules);
    case "unit": return rules.unit === "money" ? `Money, in ${rules.currency}` : "Points";
    case "squads": return min === max ? playersText(max) : `${min} to ${max} players`;
    case "increments": return whole(stepsText(rules).replace(/^Each bid adds /, ""));
    case "order": {
      const name = ORDERS.find(([value]) => value === order)![1];
      return order !== "category" ? name : categories.length ? `${name}: ${categories.map((c) => c.name).join(", then ")}` : `${name}, but there are none yet`;
    }
    case "reoffer_percent": return `${percent} percent: ${percent === 100 ? "the same price again" : `${again(rules)} instead of ${amountOf(rules.base_price, rules)}`}`;
    case "timer_seconds": return seconds === null ? "None" : `${seconds} seconds`;
  }
}

/** The rules as they are typed. */
export interface Draft extends Pick<AuctionRules, "unit" | "currency" | "min_squad" | "max_squad" | "order"> {
  purse: string;
  base_price: string;
  levels: TypedLevel[];
  /** The categories by their ids, in the order they come up. */
  turns: string[];
  reoffer_percent: string;
  /** Empty: none. */
  timer_seconds: string;
}

export const draftOf = ({ unit, currency, min_squad, max_squad, order, ...rules }: AuctionRules): Draft => ({
  unit, currency, min_squad, max_squad, order,
  purse: String(rules.purse),
  base_price: String(rules.base_price),
  levels: rules.increments.map(({ from, step }) => ({ from: String(from), step: String(step) })),
  turns: rules.categories.map((c) => c.id),
  reoffer_percent: String(rules.reoffer_percent),
  timer_seconds: String(rules.timer_seconds ?? ""),
});

/** NaN is no amount, and the check says so: it never goes out, where it would be read as "none". */
export const figure = (text: string): number => typedAmount(text) ?? Number.NaN;

/** What a save of one rule sends: nothing of the others, which somebody else may be changing. */
export function changeOf(rule: Rule, draft: Draft): RulesChange {
  switch (rule) {
    case "purse": return { purse: figure(draft.purse) };
    case "base_price": return { base_price: figure(draft.base_price) };
    case "unit": return draft.unit === "money" ? { unit: "money", currency: draft.currency } : { unit: "points" };
    case "squads": return { min_squad: draft.min_squad, max_squad: draft.max_squad };
    case "increments": return { increments: draft.levels.map(({ from, step }) => ({ from: figure(from), step: figure(step) })) };
    case "order": return { order: draft.order, category_order: draft.turns };
    case "reoffer_percent": return { reoffer_percent: figure(draft.reoffer_percent) };
    case "timer_seconds": return { timer_seconds: draft.timer_seconds.trim() ? figure(draft.timer_seconds) : null };
  }
}

export interface Mistake {
  field: string | null;
  message: string;
}

type Tried = { next: AuctionRules; wrong: null } | { next: null; wrong: Mistake };

/** The rules with a change in them, or what is wrong with it: by the check that the server runs, and in its words. */
export function tryOut(rules: AuctionRules, change: RulesChange): Tried {
  try {
    return { next: changedRules(rules, change), wrong: null };
  } catch (err) {
    if (err instanceof AuctionError) return { next: null, wrong: { field: err.field, message: err.message } };
    throw err;
  }
}

export function check(rules: AuctionRules, rule: Rule, draft: Draft): Tried {
  const wrong =
    // Levels in the wrong order the server would only sort.
    rule === "increments" ? levelMistake(draft.levels)
      // And seconds without owners who bid it would leave out, both without a word.
      : rule === "timer_seconds" && !rules.owner_bidding ? { field: null, message: "Owners no longer bid from their phones. Turn that on first" }
        : null;
  return wrong ? { next: null, wrong } : tryOut(rules, changeOf(rule, draft));
}

/** The categories as they were arranged here. One made by somebody else meanwhile comes last, as the server will have it. */
export function inTurn(categories: readonly AuctionCategory[], turns: readonly string[]): AuctionCategory[] {
  const place = ({ id }: AuctionCategory) => (turns.includes(id) ? turns.indexOf(id) : turns.length);
  return [...categories].sort((a, b) => place(a) - place(b));
}

/** One place up (-1) or down (1). */
export const moved = (ids: readonly string[], at: number, by: 1 | -1): string[] => {
  const rest = ids.filter((_, i) => i !== at);
  return [...rest.slice(0, at + by), ids[at]!, ...rest.slice(at + by)];
};

/** A typed amount said back under its field: a nought too many shows at once. */
export function amountSaid(text: string, style: AmountStyle): string | undefined {
  const amount = typedAmount(text);
  return amount ? (amountHint(text, style) ?? amountOf(amount, style)) : undefined;
}

/** What the purse and the squads come to for a team. */
export const affordSaid = (rules: AuctionRules): string => whole(affordText(rules));

/** "200 → 300 → 400 → …": the first bids from the usual base price; null while something typed is no amount. */
export const ladderSaid = (levels: readonly TypedLevel[], rules: AuctionRules): string | null =>
  typedLadder(levels, rules.base_price)?.map((n) => (n === null ? "…" : amountOnKey(n, rules))).join(" → ") ?? null;

export const againSaid = (rules: AuctionRules): string => `A player who starts at ${amountOf(rules.base_price, rules)} starts again at ${again(rules)}.`;

/** Why the rules, or the categories in them, cannot be changed just now, and what to do first; null when they can. */
export function whyNotNow({ status, live }: Pick<LiveAuction, "status" | "live">, what: "rules" | "categories"): string | null {
  if (status === "finished") return `The auction is over. Open it again to change its ${what}`;
  return live?.lot ? `Sell or pass the player on the block, then change the ${what}` : null;
}

/** Where owners bid: how many teams have one by now; null once each has. */
export function ownersMissing(teams: readonly Pick<AuctionTeam, "owners">[]): string | null {
  const owned = teams.filter((team) => team.owners.length > 0).length;
  if (teams.length === 0) return "There are no teams yet";
  return owned === teams.length ? null : `${owned} of ${teams.length} teams have an owner signed in`;
}
