import { playersText } from "~/lib/auction/format";
import type { RulesChange } from "~/lib/auction/rules";
import { categoryOf, describePlayer } from "~/lib/auction/summary";
import type { AuctionCategory, AuctionRules, PoolPlayer } from "~/lib/auction/types";
import { textHas } from "~/lib/utils";
import type { LiveAuction } from "../use-live-auction";
import { amountOf } from "../words";
import { figure, tryOut, type Mistake } from "./rules-words";

/** An auction's categories in words, and what a change of one sends. No phone code: tested in `src/lib/app-auction`. */

export const WHAT_FOR = "Give captains or juniors a base price of their own and, if you like, a limit for each team.";

/** "from 5,000 pts · at most 2 a team · 6 players"; how many only where it is asked for. */
export const categorySays = ({ base_price, max_per_team }: AuctionCategory, rules: AuctionRules, players?: number): string =>
  [`from ${amountOf(base_price, rules)}`, max_per_team !== null && `at most ${max_per_team} a team`, players === undefined ? null : players ? playersText(players) : "nobody in it yet"].filter(Boolean).join(" · ");

/** One category's page, and the one to choose its players on. */
export const categoryPath = (id: string, category: string, page: "category" | "category-players" = "category"): string => `/tournaments/${id}/auction/${page}?category=${category}`;

/** A category as it is typed, by the names its fields have in the rules. */
export interface Form {
  name: string;
  base_price: string;
  /** Empty: no limit. */
  max_per_team: string;
}

/** Null: a new one. */
export const formOf = (category: AuctionCategory | null, rules: AuctionRules): Form => ({
  name: category?.name ?? "",
  base_price: String(category?.base_price ?? rules.base_price),
  max_per_team: String(category?.max_per_team ?? ""),
});

/** What a save sends, and what is wrong with it by the check that the server runs: at a field of the form, or (null) at none of them. */
export function checkCategory(rules: AuctionRules, id: string | null, { name, base_price, max_per_team }: Form): { change: RulesChange; there: boolean; wrong: Mistake | null } {
  const category = { id: id ?? "", name: name.trim(), base_price: figure(base_price), max_per_team: max_per_team.trim() ? figure(max_per_team) : null };
  // Nothing was changed, or it was added and only the answer got lost: its name is no second one then.
  const there = rules.categories.some((c) => (id === null || c.id === id) && c.name === category.name && c.base_price === category.base_price && c.max_per_team === category.max_per_team);
  const wrong = there ? null : tryOut(rules, { category }).wrong;
  return { change: { category }, there, wrong: wrong && { ...wrong, field: /^categories\.\d+\.(\w+)$/.exec(wrong.field ?? "")?.[1] ?? null } };
}

/** Who cannot move to another category, and why: they were bought in theirs, or are up in it. */
export const stuckOf = ({ sum, live }: Pick<LiveAuction, "sum" | "live">): Map<string, string> =>
  new Map([...sum.teams.flatMap(({ team, players }) => players.map((p) => [p.id, `In ${team.name}`] as const)), ...(live?.lot ? [[live.lot.player_id, "On the block"] as const] : [])]);

/** Under the name of a player in a category. A price of their own goes before the category's. `last`: Undo would still bring them back up, in this one. */
export const inItSaid = (rules: AuctionRules, player: PoolPlayer, last = false): string =>
  [last && "If you take them out, Undo no longer brings them back", describePlayer({ categories: [] }, player), player.base_price !== null && `Starts at ${amountOf(player.base_price, rules)}, a price of their own`].filter(Boolean).join(" · ");

export interface Choice {
  id: string;
  name: string;
  url: string | null;
  note: string;
}

export interface Group {
  title: string;
  /** They can be put in it. */
  free: boolean;
  players: Choice[];
}

/** Everybody put up, for one category to choose from. Who cannot move is there with the reason: they are looked for as well. */
export function choices(rules: AuctionRules, players: readonly PoolPlayer[], category: string, stuck: ReadonlyMap<string, string>, typed: string): Group[] {
  const none: Choice[] = [];
  const other: Choice[] = [];
  const stay: Choice[] = [];
  for (const player of players) {
    if (!textHas(player.name, typed.trim())) continue;
    const { id, name, avatar_url: url } = player;
    const now = categoryOf(rules, player.category_id);
    const why = now?.id === category ? "In it already" : stuck.get(id);
    if (why) stay.push({ id, name, url, note: why });
    else if (now) other.push({ id, name, url, note: `In ${now.name} now` });
    else none.push({ id, name, url, note: describePlayer({ categories: [] }, player) });
  }
  return [
    { title: "In no category", free: true, players: none },
    { title: "In another category", free: true, players: other },
    { title: "These stay where they are", free: false, players: stay },
  ].filter((group) => group.players.length > 0);
}

export const putSaid = (count: number, category: string): string => `Put ${playersText(count)} in ${category}`;

/** Bought or brought up while they were being ticked. */
export const leftSaid = (left: readonly { name: string; reason: string }[]): string =>
  `Not moved: ${left.map(({ name, reason }) => `${name} (${reason.charAt(0).toLowerCase()}${reason.slice(1)})`).join(", ")}`;

/** What becomes of its players when a category is deleted. */
export const withoutSaid = (players: number, rules: AuctionRules): string =>
  players === 0 ? "Nobody is in it."
    : `${players === 1 ? "Its player goes" : `Its ${players} players go`} to no category, and their bidding starts at the usual ${amountOf(rules.base_price, rules)} unless they have a price of their own.`;
