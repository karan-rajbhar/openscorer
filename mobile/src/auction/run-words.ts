import type { CommandNotice } from "~/components/auction/use-auction";
import { drawChoices, nextDraw, type DrawGroup } from "~/lib/auction/draw";
import { auctionMessage, shortRefusal } from "~/lib/auction/errors";
import { bidRefusal, standingAfter, standingOf } from "~/lib/auction/rules";
import { describePlayer, setupSteps, startingPrice, type AuctionSummary, type SetupStep } from "~/lib/auction/summary";
import { teamCodeAmong } from "~/lib/auction/team-code";
import type { AuctionDoc, AuctionRules, AuctionTeam, LiveDoc, LiveLot, PoolDoc, PoolPlayer } from "~/lib/auction/types";
import { textHas } from "~/lib/utils";
import { missing, type Comes, type Tap, type Taps } from "./taps";
import type { Line } from "./use-live-auction";
import { amountOf, amountOnKey, lastSaid, noticeOf } from "./words";

/** The auctioneer's page in words. No phone code: tested in `src/lib/app-auction`. */

/** Whose names and whose money it is. */
type Of = Pick<AuctionDoc, "rules" | "teams">;

const nameOf = (id: string | null, { teams }: Of): string => teams.find((t) => t.id === id)?.name ?? "A team";
/** Where several stand in one line, or on a small key. */
const codeOf = (id: string | null, { teams }: Of): string => {
  const team = teams.find((t) => t.id === id);
  return team ? teamCodeAmong(team, teams) : "A team";
};

/** In the bar at the top. */
export const onTop = ({ sold, waiting, unsold }: Pick<AuctionSummary, "sold" | "waiting" | "unsold">, line: Line): string =>
  line === "none" ? "No signal"
  : line === "old" ? "Reconnecting"
  : `${sold} taken · ${waiting.length || !unsold.length ? `${waiting.length} to come` : `${unsold.length} unsold`}`;

export interface TeamKey {
  team: AuctionTeam;
  /** `sending`: theirs, as soon as the server says so. `off`: `note` is why, or what they have left while no team can bid. */
  look: "go" | "holds" | "sending" | "off";
  note: string;
}

/** The teams as keys, always in the auction's own order. What each bids is `asks`. */
export function teamKeys({ rules, teams }: Of, live: LiveDoc, { lot, asks, ends }: Pick<Taps, "lot" | "asks" | "ends">, line: Line): TeamKey[] {
  if (!lot || asks === null) return [];
  const heard = live.lot?.team_id === lot.team_id && live.lot.amount === lot.amount;
  const locked = ends !== null || line === "none";
  return teams.flatMap((team): TeamKey[] => {
    const total = live.teams.find((t) => t.id === team.id);
    if (!total) return [];
    const why = bidRefusal(rules, lot, total, asks);
    if (why === "already_leading") return [{ team, look: heard ? "holds" : "sending", note: heard ? shortRefusal(why) : "Sending" }];
    return [why ? { team, look: "off", note: shortRefusal(why) } : { team, look: locked ? "off" : "go", note: `${amountOf(standingOf(rules, total).left, rules)} left` }];
  });
}

export type EndKey = "undo" | "unsold" | "sell";

/** The three keys at the bottom: what cannot be done is grey in its place. Only one of Unsold and Sold can ever be on. */
export function endKeys({ lot, ends }: Pick<Comes, "lot" | "ends">, line: Line): Record<EndKey, "on" | "off" | "sending"> {
  const look = (key: EndKey, can: boolean) => (ends === key ? "sending" : can && line !== "none" ? "on" : "off");
  // A sale on its way can still be taken back.
  return { undo: look("undo", lot !== null), unsold: look("unsold", !ends && lot?.bids === 0), sell: look("sell", !ends && !!lot?.bids) };
}

/** What it would leave the team that holds the bid. */
export function soldNow(of: Of, live: Pick<LiveDoc, "teams">, lot: LiveLot): string | null {
  const total = live.teams.find((t) => t.id === lot.team_id);
  if (!total || lot.amount === null) return null;
  const { left, count } = standingAfter(of.rules, total, lot.amount);
  return `Sold now: ${amountOf(left, of.rules)} left, ${count} of ${of.rules.max_squad}`;
}

/** A key's two lines, and the same for who cannot see it. */
export interface KeySaid {
  does: string;
  what: string | null;
  spoken: string;
}

/** Undo says what it takes back: the last bid, a sale on its way, or with no bid the player. */
export function undoSaid(of: Of, { lot, ends }: Pick<Comes, "lot" | "ends">): KeySaid {
  if (ends === "sell" || ends === "unsold") {
    const what = ends === "sell" ? "Sold" : "Unsold";
    return { does: "Undo", what, spoken: `Undo ${what}` };
  }
  if (!lot || lot.amount === null) return { does: "Back", what: "to the list", spoken: "Back to the list" };
  const what = amountOf(lot.amount, of.rules);
  return { does: `Undo ${codeOf(lot.team_id, of)}`, what, spoken: `Undo ${nameOf(lot.team_id, of)}, ${what}` };
}

export function soldSaid(of: Of, lot: LiveLot | null): KeySaid {
  if (!lot || lot.amount === null) return { does: "Sold", what: null, spoken: "Sold" };
  const [does, what] = [`Sold to ${nameOf(lot.team_id, of)}`, amountOf(lot.amount, of.rules)];
  return { does, what, spoken: `${does}, ${what}` };
}

/** How it stands by the server's word. */
function standsSaid({ lot, last, undo }: LiveDoc, of: Of): string {
  if (lot) return lot.amount === null ? "Nobody has bid yet." : `${nameOf(lot.team_id, of)} are at ${amountOf(lot.amount, of.rules)}.`;
  return undo !== null && last ? `${lastSaid(last, of.teams, of.rules)}.` : "";
}

/** A tap by what it named: "Lions 12,500". */
function tapNamed({ action, on }: Tap, team: typeof nameOf, of: Of): string {
  if (action.type === "bid") return `${team(action.team_id, of)} ${amountOnKey(action.amount, of.rules)}`;
  if (action.type === "sell") return `Sold to ${team(on.team_id, of)}`;
  if (action.type === "unsold") return "Unsold";
  if (action.type === "next") return "The next player";
  if (!on.up) return "Undo";
  return on.amount === null ? "Back to the list" : `Undo ${team(on.team_id, of)} ${amountOnKey(on.amount, of.rules)}`;
}

const namesOf = (taps: Tap[], of: Of): string => taps.map((tap) => tapNamed(tap, taps.length > 1 ? codeOf : nameOf, of)).join(", ");

/** The bidding had moved on: how it stands now says the rest. Any other reason is given in words. */
const MOVED = ["moved", "stale", "not_live", "no_lot", "lot_open", "already_leading", "bid_too_low", "no_bid", "has_bids", "nothing_to_undo"];
/** The route's own reasons, which are not among the auction's. */
const ROUTE: Record<string, string> = { not_authenticated: "Sign in again", too_many: "Too many taps at once. Wait a moment" };

const because = (code: string): string => noticeOf({ tone: "error", text: ROUTE[code] ?? auctionMessage(code), code })?.text ?? "";

/** What did not count, by name: "Not taken: Lions 12,500. Tigers are at 13,000 pts." */
export function lostSaid(of: Of, live: LiveDoc, { lost, stand }: Pick<Taps, "lost" | "stand">): string | null {
  const gone = lost ? missing(stand, lost.taps) : [];
  if (!lost || !gone.length) return null;
  if (lost.why === "no_connection") {
    // Only the first of them had gone out.
    const [asked, unsent] = gone[0] === lost.taps[0] ? [gone.slice(0, 1), gone.slice(1)] : [[], gone];
    return [asked.length && `No answer for ${namesOf(asked, of)}. Look at the price.`, unsent.length && `Not sent: ${namesOf(unsent, of)}.`].filter(Boolean).join(" ");
  }
  const began = lost.why === "away" ? "Not sent, as the app was left" : lost.why === "late" ? "Not sent, it waited too long" : "Not taken";
  const now = live.status === "paused" ? "The auction is paused." : standsSaid(live, of);
  return `${began}: ${namesOf(gone, of)}. ${began !== "Not taken" || MOVED.includes(lost.why) ? now : `${because(lost.why)}.`}`.trim();
}

export interface AtRun {
  live: LiveDoc;
  line: Line;
  /** Of what else this page sent: a pause, a player placed. */
  notice: CommandNotice | null;
  taps: Pick<Taps, "taps" | "lost" | "stand" | "full">;
  /** The oldest tap has been on its way for long. */
  weak: boolean;
  timeUp: boolean;
}

export interface Message {
  text: string;
  tone: "warning" | "muted";
}

/** The one line for messages: of all there is to say, what matters most. */
export function messageOf(of: Of, { live, line, notice, taps: { taps, lost, stand, full }, weak, timeUp }: AtRun): Message | null {
  const warning = (text: string) => ({ text, tone: "warning" as const });
  if (line === "none") {
    // On paper goes all that the server may not have.
    const open = [...taps, ...(lost ? missing(stand, lost.taps) : [])];
    if (open.length) return warning(`No signal. Not through yet: ${namesOf(open, of)}. Write it down, and what follows.`);
    return warning(["No signal.", standsSaid(live, of), "Write down what follows."].filter(Boolean).join(" "));
  }
  const gone = lostSaid(of, live, { lost, stand });
  if (gone) return warning(gone);
  const n = taps.length;
  if (weak && n) return warning(n === 1 ? "Weak signal. 1 tap on its way, it counts once." : `Weak signal. ${n} taps on their way, each counts once.`);
  if (full) return warning(`One moment: ${n} taps are on their way.`);
  // One about a tap on the pad says less than what stands above.
  if (notice && !n && !lost) return notice.tone === "error" ? warning(notice.text) : { text: notice.text, tone: "muted" };
  return timeUp ? warning("Time is up") : null;
}

const GROUP: Record<Exclude<DrawGroup["kind"], "category">, { label: string; says: string }> = {
  everyone: { label: "Everyone", says: "Draw the next player" },
  uncategorised: { label: "No category", says: "Draw one without a category" },
  unsold: { label: "Unsold", says: "Draw an unsold player" },
};

export interface Draw {
  /** Those that have somebody left. */
  groups: { id: string; label: string; count: number }[];
  /** The one the key draws from. */
  group: DrawGroup;
  says: string;
  note: string | null;
}

/** Whom to bring up next, and from where. `over`: nobody more can, and why. */
export function drawOf(rules: AuctionRules, sum: Pick<AuctionSummary, "teams" | "waiting" | "unsold">, wanted: string | null): Draw | { over: string } {
  if (sum.teams.every(({ standing }) => standing.slots === 0)) return { over: "All squads are full" };
  const unsold = sum.unsold.map((of) => of.player);
  const out = new Set(unsold.map((player) => player.id));
  const choices = drawChoices(rules, [...sum.waiting, ...unsold], () => false, (id) => out.has(id));
  const group = nextDraw(rules.order, choices, wanted);
  if (!group) return { over: "Everybody has come up" };
  const finished = group.id !== wanted && rules.categories.find((c) => c.id === wanted)?.name;
  const from = rules.reoffer_percent === 100 ? "at their price" : `from ${rules.reoffer_percent} percent of their price`;
  return {
    groups: choices.map((g) => ({ id: g.id, label: g.kind === "category" ? g.name! : GROUP[g.kind].label, count: g.players.length })),
    group,
    says: group.kind === "category" ? `Draw from ${group.name}` : GROUP[group.kind].says,
    note: choices.length === 1 && group.kind === "unsold" ? `Second round: ${unsold.length} unsold, ${from}` : finished ? `Everyone in ${finished} has come up` : null,
  };
}

export interface Comer {
  player: PoolPlayer;
  /** Where the bidding starts, and what is known of them. */
  note: string;
}

/** Whom a tap can bring up: the group the key draws from, or whoever a search finds among all of them. */
export function comersOf(rules: AuctionRules, sum: Pick<AuctionSummary, "waiting" | "unsold">, group: DrawGroup | null, query: string): Comer[] {
  const unsold = sum.unsold.map((of) => of.player);
  const out = new Set(unsold.map((player) => player.id));
  const q = query.trim();
  const all = q ? [...sum.waiting, ...(rules.reoffer_unsold ? unsold : [])].filter((p) => textHas(p.name, q)) : (group?.players ?? []);
  return all.map((player) => {
    const before = out.has(player.id);
    return { player, note: [`From ${amountOf(startingPrice(rules, player, before), rules)}`, before && "Unsold before", describePlayer(rules, player)].filter(Boolean).join(" · ") };
  });
}

/** Before the start: what there is and what is missing, and whether it can begin. */
export function startOf(auction: Of, pool: Pick<PoolDoc, "players"> | null): { steps: SetupStep[]; ready: boolean } {
  const { items } = setupSteps(auction, pool);
  // The rest is worth doing, but holds nobody up.
  return { steps: items, ready: items.every(({ key, done }) => done || (key !== "teams" && key !== "players")) };
}
