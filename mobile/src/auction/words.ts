import type { CommandNotice } from "~/components/auction/use-auction";
import { auctionMessage } from "~/lib/auction/errors";
import { formatAmount, typedAmount, type AmountStyle } from "~/lib/auction/format";
import { isAmount, quickBids, type Standing } from "~/lib/auction/rules";
import { describePlayer, type AuctionSummary, type SquadPlayer } from "~/lib/auction/summary";
import type { AuctionRules, AuctionStatus, AuctionTeam, LiveLast, LiveLot, PoolPlayer } from "~/lib/auction/types";

/** The player auction in words. No phone code: tested in `src/lib/app-auction`. */

/** "1,200 pts". A line never ends within it. */
export const amountOf = (value: number, rules: AmountStyle): string => formatAmount(value, rules).replace(/ /g, "\u00a0");

/** On a small key, where all the others beside it are of the same kind: "1,200". Never rounded: two of them would read the same. */
export const amountOnKey = (value: number, rules: AmountStyle): string => formatAmount(value, rules).replace(/ pts$/, "");

/** "12 taken · 30 to come · 2 unsold". Taken, not sold: some were given to a team without a bid. */
export function countsOf({ sold, waiting, unsold }: Pick<AuctionSummary, "sold" | "waiting" | "unsold">, status: AuctionStatus): string {
  return [
    sold || status !== "setup" ? `${sold} taken` : null,
    waiting.length ? `${waiting.length} ${status === "finished" ? "not called" : "to come"}` : null,
    unsold.length ? `${unsold.length} unsold` : null,
  ].filter(Boolean).join(" · ") || "No players yet";
}

/** Between two players: what became of the last one. */
export function lastSaid(last: LiveLast, teams: Pick<AuctionTeam, "id" | "name">[], rules: AmountStyle): string {
  if (last.outcome === "unsold") return `${last.name} went unsold`;
  const team = teams.find((t) => t.id === last.team_id)?.name ?? "a team";
  return last.price ? `${last.name} went to ${team} for ${amountOf(last.price, rules)}` : `${last.name} went to ${team}`;
}

/** What a team paid; one it was given has no price. */
export const priceOf = ({ price }: Pick<SquadPlayer, "price">, rules: AmountStyle): string => (price > 0 ? formatAmount(price, rules) : "Placed");

/** Under the name of who is up: "All-rounder · Right-hand bat · Marquee". */
export function upNote({ reoffer, category_id }: Pick<LiveLot, "reoffer" | "category_id">, player: PoolPlayer | null, rules: Pick<AuctionRules, "categories">): string {
  const nothing = { role: null, batting_hand: null, bowling_style: null };
  return [describePlayer(rules, { ...(player ?? nothing), category_id }), reoffer && "Unsold before"].filter(Boolean).join(" · ");
}

/** "62,000 pts left · 5 of 15 players". */
export const purseSaid = ({ left, count }: Pick<Standing, "left" | "count">, rules: AuctionRules): string => `${amountOf(left, rules)} left · ${count} of ${rules.max_squad} players`;

/** What a team can do with it. As long for who holds the bid as for the others: no row changes its height with one. */
export const reachSaid = ({ slots, max_bid }: Pick<Standing, "slots" | "max_bid">, rules: AuctionRules, holds = false): string =>
  slots === 0 ? "Squad full" : max_bid <= 0 ? "Cannot bid any more" : holds ? `Holds the bid · up to ${amountOf(max_bid, rules)}` : `Up to ${amountOf(max_bid, rules)} for one player`;

/**
 * What to choose a bid from, the next step first, and what is chosen: `value`,
 * or the next step (null). `other`: chosen, but none of them. What a team
 * cannot pay (`most`) is not offered.
 */
export function offered(rules: AuctionRules, lot: LiveLot, value: number | null, most = Infinity) {
  const quick = quickBids(rules, lot);
  const least = quick[0]!;
  const amounts = quick.filter((amount) => amount <= most);
  const chosen = Math.max(value ?? least, least);
  return { least, amounts, chosen, other: amounts.includes(chosen) ? null : chosen };
}

/** What is wrong with an amount somebody types for a bid; nothing before they have typed one. */
export function typedWrong(text: string, least: number, most: number | undefined, rules: AmountStyle): string | null {
  if (!text.trim()) return null;
  const amount = typedAmount(text);
  if (!isAmount(amount)) return auctionMessage("bad_amount");
  if (amount < least) return `The next bid is at least ${amountOf(least, rules)}`;
  if (most !== undefined && amount > most) return `The most you can bid is ${amountOf(most, rules)}`;
  return null;
}

/** The server does not know what this app sends, or its answer was none of the auction's. */
const TOO_OLD = ["unsupported_version", "invalid_command", "unreadable"];

/** As the app says it: what the site does about it, to load the page again, it cannot do. */
export const noticeOf = (notice: CommandNotice | null): CommandNotice | null =>
  notice?.code && TOO_OLD.includes(notice.code) ? { ...notice, text: "This app is too old for the auction. Update it, or use the website" } : notice;
