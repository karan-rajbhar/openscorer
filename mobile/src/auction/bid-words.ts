import { shortRefusal } from "~/lib/auction/errors";
import { bidRefusal, nextBidOf, standingAfter, standingOf } from "~/lib/auction/rules";
import { categoryOf, outbidBy } from "~/lib/auction/summary";
import { teamCodeAmong } from "~/lib/auction/team-code";
import type { AuctionRules, AuctionTeam, LiveDoc, LiveLot, LiveTeam } from "~/lib/auction/types";
import { amountOf, lastSaid } from "./words";

/**
 * What an owner reads at one glance in a loud hall: is it mine, what does it
 * cost, can I go on. And what the key would send. No phone code: tested in
 * `src/lib/app-auction`.
 */

/** A line around a price: that is never cut, what stands beside it may be. */
export interface Priced {
  before: string;
  price: string;
  after: string;
}
export type Says = string | Priced;

/** `good`: theirs. `warn`: somebody went past them. `off`: nobody knows whether it still holds. */
export type Tone = "good" | "warn" | "off" | null;

export interface BidKey {
  team_id: string;
  /** Whose key it is, where one person has two teams. */
  team: string | null;
  says: string;
  /** What a tap bids; null: nothing, and `says` is why. */
  bid: number | null;
  look: "go" | "yours" | "sending" | "off";
}

export interface Bar {
  /** Who is up; null between two players. */
  player: string | null;
  tone: Tone;
  /** How it stands, large. */
  says: Says;
  /** What that means for their teams. */
  small: string[];
  /** One for each of their teams; none where the auctioneer takes the bids. */
  keys: BidKey[];
  /** There is something to set an amount for. */
  choose: boolean;
}

interface Known {
  rules: AuctionRules;
  teams: AuctionTeam[];
  /** The teams of whoever holds the phone. */
  mine: readonly string[];
}

export interface AtBar extends Known {
  live: Pick<LiveDoc, "status" | "lot" | "last" | "teams" | "lots">;
  line: "good" | "old" | "none";
  /** The clock has run out. */
  up: boolean;
  /** Their bid on its way: one at a time. */
  sending: Pick<Sent, "team_id" | "amount"> | null;
  /** What was set beside the key; null: the next step. */
  chosen: number | null;
  /** Why nobody more comes up; null: somebody does. */
  done: string | null;
}

/** Where the line has said already what they are: "1,200". */
const bare = (value: number, rules: AuctionRules) => amountOf(value, rules).replace(/\spts$/, "");

const nameOf = (id: string | null, teams: AuctionTeam[]) => teams.find((t) => t.id === id)?.name ?? "another team";
const isOne = (id: string | null, mine: readonly string[]) => id !== null && mine.includes(id);

export const whole = (says: Says): string => (typeof says === "string" ? says : [says.before, says.price, says.after].filter(Boolean).join(" "));

/** The same read out, with a pause where there is a dot. */
export const spoken = (says: Says): string => whole(says).replace(/ · /g, ", ");

/** How it stands with a player who is up, for whoever has `mine` (none: who only follows). */
export function standsOf(lot: LiveLot, { rules, teams, mine }: Known): { says: Priced; tone: Tone } {
  if (lot.amount === null) return { says: { before: "Opens at", price: amountOf(lot.base, rules), after: "" }, tone: null };
  const price = amountOf(lot.amount, rules);
  const holder = nameOf(lot.team_id, teams);
  if (isOne(lot.team_id, mine)) return { says: { before: "Yours at", price, after: mine.length > 1 ? `· ${holder}` : "" }, tone: "good" };
  if (lot.recent.some((bid) => mine.includes(bid.team_id))) return { says: { before: `Outbid by ${holder}:`, price, after: "" }, tone: "warn" };
  return { says: { before: "", price, after: `· ${holder}` }, tone: null };
}

/** The same in the small line, where the large one has something else to say. */
const stoodAt = (lot: LiveLot, { rules, teams, mine }: Known): string | null =>
  lot.amount === null ? null : `${amountOf(lot.amount, rules)} · ${isOne(lot.team_id, mine) ? "yours" : nameOf(lot.team_id, teams)}`;

/** Between two players: what became of the last one. */
function endOf(last: LiveDoc["last"], { rules, teams, mine }: Known): { says: string; tone: Tone } {
  if (!last) return { says: "The bidding has begun", tone: null };
  if (last.outcome === "unsold" || !isOne(last.team_id, mine)) return { says: lastSaid(last, teams, rules), tone: null };
  const team = mine.length > 1 ? ` · ${nameOf(last.team_id, teams)}` : "";
  return { says: last.price ? `You won ${last.name} for ${amountOf(last.price, rules)}${team}` : `${last.name} is in your team${team}`, tone: "good" };
}

/** One of their teams, with the code it goes by where there are two. */
interface Own {
  team: AuctionTeam;
  total: LiveTeam;
  code: string | null;
}

/** What it has, and how far it can go. */
function purseOf({ total, code }: Own, rules: AuctionRules): string {
  const { left, max_bid, slots, count } = standingOf(rules, total);
  return [
    `${code ? bare(left, rules) : amountOf(left, rules)} left`,
    slots === 0 ? "squad full" : `up to ${bare(max_bid, rules)}${code ? "" : " for one player"}`,
    `${count} of ${rules.max_squad}`,
  ].join(" · ");
}

/** What the player who is up means for it: won at this price, out of reach, or simply what it has. */
function chanceOf(one: Own, lot: LiveLot, why: string | null, rules: AuctionRules): string[] {
  const { total, code } = one;
  if (lot.team_id === total.id && lot.amount !== null) {
    const then = standingAfter(rules, total, lot.amount);
    return [`Sold now: ${bare(then.left, rules)} left, ${then.count} of ${rules.max_squad}`];
  }
  const group = why === "category_full" && categoryOf(rules, lot.category_id);
  if (group) return [`You have ${total.cats[group.id] ?? 0} of ${group.max_per_team} from ${group.name}`];
  const { left, max_bid, count } = standingOf(rules, total);
  const poor = why === "purse_exceeded" || why === "reserve_needed";
  const most = `The most you can bid is ${amountOf(max_bid, rules)}`;
  if (rules.owner_bidding || (why && !poor)) return [poor ? most : purseOf(one, rules)];
  // The auctioneer takes the bids: no key says what the next one is.
  return [
    `Next is ${amountOf(nextBidOf(rules, lot), rules)}. ${poor ? most : `You can go to ${bare(max_bid, rules)}. Call it out.`}`,
    ...(code ? [] : [`${amountOf(left, rules)} left · ${count} of ${rules.max_squad}`]),
  ];
}

/** The bar with its keys: of all that can be said at once, the first that is true. */
export function barOf({ live, line, up, sending, chosen, done, ...known }: AtBar): Bar {
  const { rules, teams, mine } = known;
  const { lot, last } = live;
  const own = teams.flatMap((team): Own[] => {
    const total = mine.includes(team.id) ? live.teams.find((t) => t.id === team.id) : undefined;
    return total ? [{ team, total, code: mine.length > 1 ? teamCodeAmong(team, teams) : null }] : [];
  });
  const holds = !!lot && isOne(lot.team_id, mine);
  // With an old price the clock is old too: a bid since may have started it again.
  const over = up && line === "good";
  /** Nothing can be bid, for any team. */
  const off = line === "none" ? "No signal" : live.status === "paused" ? "Paused" : lot ? null : (done ?? `The ${live.lots ? "next" : "first"} player is coming`);
  const value = lot && (chosen ?? nextBidOf(rules, lot));
  const whyNot = (total: LiveTeam) => (lot && value !== null ? bidRefusal(rules, lot, total, value) : null);

  const head = (): { says: Says; tone: Tone } => {
    if (line === "none") return { says: "No signal. Call your bid out.", tone: "off" };
    if (live.status === "paused") return { says: "Paused. It goes on when the auctioneer says so.", tone: null };
    // Where the clock sells by itself there is nobody who decides.
    if (over && !holds && lot) return { says: rules.auto_close ? "Time is up." : "Time is up. The auctioneer decides.", tone: null };
    const { says, tone } = lot ? standsOf(lot, known) : endOf(last, known);
    return { says, tone: line === "old" ? "off" : tone };
  };

  const small = (): string[] => {
    if (lot && (off || (over && !holds))) {
      const stood = stoodAt(lot, known);
      return [line === "none" ? `Last seen: ${stood ?? "no bid yet"}` : (stood ?? "No bid yet")];
    }
    if (line === "none" && last) return [`Last seen: ${lastSaid(last, teams, rules)}`];
    // With somebody up it stands where the seconds were.
    if (line === "old" && !lot) return ["Reconnecting"];
    return own.flatMap((one) => {
      const lines = lot ? chanceOf(one, lot, whyNot(one.total), rules) : [purseOf(one, rules)];
      return one.code ? lines.map((text) => `${one.code} · ${text}`) : lines;
    });
  };

  const keyOf = ({ team, total }: Own): BidKey => {
    const key = { team_id: team.id, team: mine.length > 1 ? team.name : null, bid: null, look: "off" as const };
    if (off || !lot || value === null) return { ...key, says: off ?? "" };
    // The server has said so: that counts more than an answer still on its way.
    if (lot.team_id === team.id) return { ...key, says: "You hold the bid", look: "yours" };
    if (sending?.team_id === team.id) return { ...key, says: `Sending ${amountOf(sending.amount, rules)}`, look: "sending" };
    if (over) return { ...key, says: "Time is up" };
    const why = whyNot(total);
    if (why) return { ...key, says: shortRefusal(why) };
    // Two keys are half as wide, and the large line says what they are.
    const says = `Bid ${key.team ? bare(value, rules) : amountOf(value, rules)}`;
    return sending ? { ...key, says } : { ...key, says, bid: value, look: "go" };
  };

  return {
    player: lot?.name ?? null, ...head(), small: small(),
    keys: rules.owner_bidding ? own.map(keyOf) : [],
    choose: !off && !over && !sending && own.some(({ team }) => team.id !== lot?.team_id),
  };
}

/** An amount set beside the key: for this player only. */
export interface Chosen {
  seq: number;
  amount: number;
}

/** It ends with the player, and once the price has passed it. Null: the next step. */
export const stillChosen = (chosen: Chosen | null, lot: LiveLot | null, rules: AuctionRules): number | null =>
  chosen && lot && chosen.seq === lot.seq && chosen.amount >= nextBidOf(rules, lot) ? chosen.amount : null;

/** A bid of theirs as it went out. */
export interface Sent {
  seq: number;
  team_id: string;
  amount: number;
  /** How many bids stood then. */
  bids: number;
  /** The state of the auction it was meant for: the server takes it for no other. */
  rev: number;
}

/** The bid that got the place theirs was meant for: their own, or whose was quicker. The state keeps the last few. */
export const inPlaceOf = (sent: Sent | null, lot: LiveLot | null): LiveLot["recent"][number] | undefined =>
  sent && lot?.seq === sent.seq ? lot.recent[lot.recent.length - (lot.bids - sent.bids)] : undefined;

/**
 * What became of the last tap, in the place of the small line. `brief`: read
 * once and gone, as what is left counts more again.
 */
export function tapSaid({ missed, sending, sent, notice, lot, rules, teams }: Pick<Known, "rules" | "teams"> & {
  /** A tap that did not count, as the key had just become another: what that one bids. */
  missed: number | null;
  sending: boolean;
  /** The last one, until it has counted. */
  sent: Sent | null;
  notice: { tone: "slow" | "error"; text: string; code?: string } | null;
  lot: LiveLot | null;
}): { text: string; brief: boolean } | null {
  if (missed !== null) return { text: `Now ${amountOf(missed, rules)}. Tap again`, brief: false };
  // Theirs after all: the large line says it. With two teams, the one they bid for.
  if (!sent || !lot || lot.team_id === sent.team_id) return null;
  const first = inPlaceOf(sent, lot);
  if (first && (!notice?.code || PASSED.has(notice.code))) return { text: `${nameOf(first.team_id, teams)} were quicker`, brief: true };
  if (!notice) return null;
  if (notice.tone === "slow") return sending ? { text: "Weak signal, still sending. It counts once.", brief: false } : { text: notice.text, brief: true };
  if (notice.code === "no_connection") return { text: "It is not known whether your bid arrived. Look at the price, or call it out.", brief: false };
  return { text: notice.text, brief: true };
}

/** What a bid fails with that came too late, or nobody knows of: the next price says more. */
const PASSED = new Set(["stale", "bid_too_low", "no_connection"]);

type Heard = Pick<LiveDoc, "lot" | "last">;

/**
 * What the hand is told of a change: each thing once, and one at a time.
 * `sent`: a bid of which it has not been told yet what became of it.
 */
export function feltOf(before: Heard, now: Heard, mine: readonly string[], wanted: ReadonlySet<string>, sent: Sent | null): "won" | "outbid" | "sent" | "refused" | "wanted" | null {
  const { lot, last } = now;
  if (last?.outcome === "sold" && isOne(last.team_id, mine) && last.at !== before.last?.at) return "won";
  if (!lot) return null;
  const seen = before.lot?.seq === lot.seq ? before.lot : null;
  // Their bid may have counted and been passed in one piece of news: this phone never saw it stand.
  const own = lot.recent.filter((bid) => mine.includes(bid.team_id)).at(-1);
  const held = own && own.amount > (seen?.amount ?? 0) ? { ...own, seq: lot.seq } : seen;
  if (outbidBy(held, lot, mine)) return "outbid";
  const first = inPlaceOf(sent, lot);
  if (sent && first) return first.team_id === sent.team_id ? "sent" : "refused";
  return !seen && wanted.has(lot.player_id) ? "wanted" : null;
}
