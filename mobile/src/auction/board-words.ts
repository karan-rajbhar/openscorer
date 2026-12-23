import { describePlayer, startingPrice, statsLine } from "~/lib/auction/summary";
import { teamCodeAmong } from "~/lib/auction/team-code";
import type { AuctionDoc, AuctionStatus, LiveLot, PoolPlayer } from "~/lib/auction/types";
import { textHas } from "~/lib/utils";
import { drawOf } from "./run-words";
import type { Line, LiveAuction } from "./use-live-auction";
import { amountOf, amountOnKey, lastSaid } from "./words";

/** What the auction's page shows, by its state and who is looking. No phone code: tested in `src/lib/app-auction`. */

type Of = Pick<LiveAuction, "auction" | "live" | "sum" | "status" | "mine">;

/** The lists of players, which open and close. `list`: whom an owner wants. */
export type Fold = "list" | "to_come" | "unsold";
/** `up`: who is up, or what became of the last one. */
export type Part = Fold | "state" | "soon" | "yours" | "run" | "sign_in" | "up" | "squads" | "buys" | "rules" | "tournament";

/** Signed out, or an account nobody named: where owners bid on their phones they are told. `organiser`: undefined until the server has said. */
export const asksOwner = ({ auction: { rules }, status, mine }: Of, organiser: boolean | undefined): boolean =>
  rules.owner_bidding && status !== "finished" && mine.length === 0 && organiser === false;

/**
 * From the top. What is short comes before the lists, as nobody gets past 400
 * players: before the start, when one is open by itself, they are the last.
 * `wished`: how many are on an owner's list. Those they want to see before all
 * the teams; while there are none, how to put them there belongs by the stars.
 */
export function partsOf(of: Of, organiser: boolean | undefined, wished: number): Part[] {
  const { status, sum, mine } = of;
  const owns = mine.length > 0;
  const over = status === "finished";
  const runs = organiser && "run";
  const asks = asksOwner(of, organiser) && "sign_in";
  const list = owns && !over && "list";
  const players = [sum.waiting.length > 0 && "to_come", sum.unsold.length > 0 && "unsold"] as const;
  const buys = sum.top_buys.length > 0 && "buys";
  const parts: readonly (Part | false | undefined)[] =
    // Every team has the same before the start, until somebody has been given a player.
    status === "setup" ? ["state", "soon", owns && "yours", runs, asks, "rules", sum.sold > 0 && "squads", "tournament", list, ...players]
    : over ? ["state", runs, "squads", buys, ...players, "tournament"]
    : ["state", runs, "up", asks, wished > 0 && list, "squads", wished === 0 && list, ...players, buys, "rules", "tournament"];
  return parts.filter((part): part is Part => Boolean(part));
}

/** In the place of "Live" stands whether it still is. */
export function stateOf(status: AuctionStatus, line: Line): { label: string; tone: "live" | "warn" | "neutral" } {
  if (status === "finished") return { label: "Finished", tone: "neutral" };
  if (line === "none") return { label: "No signal", tone: "warn" };
  if (line === "old") return { label: "Reconnecting", tone: "neutral" };
  if (status === "setup") return { label: "Not started", tone: "neutral" };
  return status === "paused" ? { label: "Paused", tone: "warn" } : { label: "Live", tone: "live" };
}

/** "You bid for Thunder". */
export const yoursSaid = ({ teams }: Pick<AuctionDoc, "teams">, mine: readonly string[]): string =>
  `You bid for ${teams.filter((team) => mine.includes(team.id)).map((team) => team.name).join(" and ")}`;

/** The last bids, newest last: "THU 1,000 · LIO 1,500". Null before the first. */
export function recentOf({ recent }: Pick<LiveLot, "recent">, { teams, rules }: Pick<AuctionDoc, "teams" | "rules">): { text: string; spoken: string } | null {
  if (recent.length === 0) return null;
  const said = (nameOf: (team: AuctionDoc["teams"][number]) => string, gap: string) =>
    recent.map(({ team_id, amount }) => {
      const team = teams.find((t) => t.id === team_id);
      return `${team ? nameOf(team) : "Another team"}\u00a0${amountOnKey(amount, rules)}`;
    }).join(gap);
  return { text: said((team) => teamCodeAmong(team, teams), " · "), spoken: `The last bids: ${said((team) => team.name, ", ")}` };
}

/** Between two players: what became of the last one. */
export const endedSaid = ({ live, auction: { teams, rules } }: Of): string =>
  live?.last ? lastSaid(live.last, teams, rules) : "The bidding has begun";

const drawn = ({ auction: { rules }, live, sum }: Pick<Of, "auction" | "live" | "sum">) => drawOf(rules, sum, live?.draw_from ?? null);
/** The auctioneer has it as a sentence with others. */
const bare = (sentence: string) => sentence.replace(/\.$/, "");

/** Why nobody more comes up: "Everybody has come up". Null: somebody does. */
export function doneSaid(of: Pick<Of, "auction" | "live" | "sum">): string | null {
  const draw = drawn(of);
  return "over" in draw ? bare(draw.over) : null;
}

/** Between two players: from which group the next one comes, where it is not all of them. */
export function comingSaid(of: Of): string {
  const draw = drawn(of);
  if ("over" in draw) return bare(draw.over);
  const { kind, name, players } = draw.group;
  if (kind === "everyone") return of.status === "paused" ? "It goes on when the auctioneer says so" : `The ${of.live?.lots ? "next" : "first"} player is coming`;
  return `Next from ${kind === "category" ? name : kind === "unsold" ? "the unsold players" : "the players with no category"}: ${players.length} to come`;
}

/** A player in a list, and what stands by them. */
export interface PlayerLine {
  player: PoolPlayer;
  note: string;
  /** What they went for, or where the bidding starts if not all start alike. */
  end: string | null;
  /** With a team: nothing to wish for any more. */
  gone: boolean;
}

export function linesOf({ auction: { rules }, sum, live, status }: Of, list: ReadonlySet<string>): Record<Fold, PlayerLine[]> {
  const all = [...sum.waiting, ...sum.unsold.map(({ player }) => player)];
  const over = status === "finished";
  const alike = rules.categories.length === 0 && all.every((player) => player.base_price === null);
  const from = (player: PoolPlayer, again = false) => amountOnKey(startingPrice(rules, player, again), rules);
  const about = (player: PoolPlayer, more = statsLine(player)) => [describePlayer(rules, player), more].filter(Boolean).join(" · ");
  const to_come = sum.waiting.map((player): PlayerLine => ({ player, note: about(player), end: alike || over ? null : from(player), gone: false }));
  const unsold = sum.unsold.map(({ player, entry: { rounds } }): PlayerLine => ({
    player, note: about(player, rounds === 1 ? "Came up once" : `Came up ${rounds} times`), end: rules.reoffer_unsold && !over ? from(player, true) : null, gone: false,
  }));
  // Still to be had first.
  const wanted = ({ player }: { player: PoolPlayer | null }) => player !== null && list.has(player.id);
  const up = live?.lot && sum.on_block ? [{ player: sum.on_block, note: "Up now", end: null, gone: false }] : [];
  const sold = sum.teams.flatMap(({ team, players }) =>
    players.flatMap(({ player, price }): PlayerLine[] => (player ? [{ player, note: `Went to ${team.name}`, end: price > 0 ? amountOnKey(price, rules) : null, gone: true }] : [])));
  return { to_come, unsold, list: [...up, ...to_come, ...unsold.map((line) => ({ ...line, note: about(line.player, "Unsold so far") })), ...sold].filter(wanted) };
}

/** Up to so many players need no search, and are shown without being asked for. */
export const FEW = 8;

/** Until somebody opens or closes it. Before the start there is little else to see than whom one may want. */
export const opensItself = (fold: Fold, status: AuctionStatus, count: number): boolean =>
  status === "setup" ? fold === "to_come" : count <= FEW;

export type Item =
  | { key: string; part: Exclude<Part, Fold> }
  | { key: string; fold: Fold; title: string; count: number; open: boolean; search: boolean }
  | { key: string; line: PlayerLine; first: boolean; last: boolean }
  | { key: string; nobody: string };

const titleOf = (fold: Fold, status: AuctionStatus): string =>
  fold === "list" ? "My list" : fold === "unsold" ? "Unsold" : status === "finished" ? "Not called" : "To come";

/**
 * The page as one list. All of it, not only the players: a list keeps its
 * place by the first row in sight, so a price that changes above moves
 * nothing for who reads below. `open`: what somebody opened or closed.
 */
export function itemsOf(parts: readonly Part[], lines: Record<Fold, PlayerLine[]>, status: AuctionStatus, open: Partial<Record<Fold, boolean>>, query: string): Item[] {
  return parts.flatMap((part): Item[] => {
    if (part !== "list" && part !== "to_come" && part !== "unsold") return [{ key: part, part }];
    const all = lines[part];
    const count = all.length;
    const shown = open[part] ?? opensItself(part, status, count);
    const search = shown && part === "to_come" && count > FEW;
    const head: Item = { key: part, fold: part, title: titleOf(part, status), count, open: shown, search };
    if (!shown) return [head];
    const q = search ? query.trim() : "";
    const found = q ? all.filter(({ player, note }) => textHas(player.name, q) || textHas(note, q)) : all;
    if (q && found.length === 0) return [head, { key: "nobody", nobody: `Nobody to come for "${q}"` }];
    return [head, ...found.map((line, i): Item => ({ key: `${part} ${line.player.id}`, line, first: i === 0, last: i === found.length - 1 }))];
  });
}

/**
 * Whose figures are open, or were: on its way down the sheet still shows them.
 * `up`: the number they came up with, once they have.
 */
export interface Open {
  player: PoolPlayer;
  up: number | null;
  shown: boolean;
}

/** A sheet of who is up goes with them; that of anybody else stays, and becomes one as they come up. */
export function stillOpen(open: Open | null, lot: Pick<LiveLot, "seq" | "player_id"> | null): Open | null {
  if (!open?.shown) return open;
  if (open.up !== null) return lot?.seq === open.up ? open : { ...open, shown: false };
  return lot?.player_id === open.player.id ? { ...open, up: lot.seq } : open;
}

/** Under the name in the sheet: where they stand, and for how much. `gone`: with a team. */
export function placeOf({ id }: PoolPlayer, { auction: { rules }, live, sum, status }: Of): { said: string; gone: boolean } {
  const still = (said: string) => ({ said, gone: false });
  if (live?.lot?.player_id === id) return still("Up now");
  for (const { team, players } of sum.teams) {
    const bought = players.find((p) => p.id === id);
    if (bought) return { said: bought.price > 0 ? `${team.name}, for ${amountOf(bought.price, rules)}` : `${team.name}, placed without a bid`, gone: true };
  }
  const over = status === "finished";
  const waits = sum.waiting.find((p) => p.id === id);
  if (waits) return still(over ? "Not called" : `The bidding starts at ${amountOf(startingPrice(rules, waits), rules)}`);
  const passed = sum.unsold.find(({ player }) => player.id === id);
  if (!passed) return still("");
  return still(rules.reoffer_unsold && !over ? `Unsold so far. Can come back from ${amountOf(startingPrice(rules, passed.player, true), rules)}` : "Unsold");
}
