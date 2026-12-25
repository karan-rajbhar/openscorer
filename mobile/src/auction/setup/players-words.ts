import { someOf } from "~/lib/auction/pasted";
import { holdRefusal, isAmount, teamTotals } from "~/lib/auction/rules";
import { categoryOf, describePlayer, setupSteps, startingPrice, statsLine } from "~/lib/auction/summary";
import type { AuctionRules, PoolPlayer } from "~/lib/auction/types";
import { textHas } from "~/lib/utils";
import type { PlayerLine } from "../board-words";
import type { LiveAuction } from "../use-live-auction";
import { amountOf, amountOnKey, countsOf } from "../words";

/** Whom an auction is about, in words: the list, one of them, and who is put in. No phone code: tested in `src/lib/app-auction`. */

type Of = Pick<LiveAuction, "auction" | "pool" | "sum" | "status">;

/** How many there are and are needed; once it has begun, how far it is. `short`: too few to fill the squads. */
export function headSaid({ auction, pool, sum, status }: Of): { said: string; short: boolean } {
  if (status !== "setup") return { said: countsOf(sum, status), short: false };
  const { detail, done, short } = setupSteps(auction, pool).items.find((step) => step.key === "players")!;
  return { said: detail, short: !done || short === true };
}

/** Everybody in the auction, A to Z: who they are, where they stand, and what they cost or went for. */
export function playersOf({ auction: { rules }, pool, sum, status }: Of): PlayerLine[] {
  const teams = new Map(sum.teams.flatMap(({ team, players }) => players.map((p) => [p.id, { name: team.name, price: p.price }] as const)));
  const unsold = new Set(sum.unsold.map((u) => u.player.id));
  const over = status === "finished";
  return [...(pool?.players ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((player) => {
    const team = teams.get(player.id);
    const up = sum.on_block?.id === player.id;
    const passed = unsold.has(player.id);
    const comes = !over && (!passed || rules.reoffer_unsold);
    return {
      player,
      note: [team ? `With ${team.name}` : up ? "Up now" : passed ? (comes ? "Unsold so far" : "Unsold") : null, describePlayer(rules, player), statsLine(player)].filter(Boolean).join(" · "),
      end: team ? (team.price > 0 ? amountOnKey(team.price, rules) : null) : up || !comes ? null : amountOnKey(startingPrice(rules, player, passed), rules),
      gone: team !== undefined,
    };
  });
}

/** Some of the players, by a tap. No category's id has a space in it. */
export interface Group { value: string; label: string; ids: ReadonlySet<string> }

/** Those of a category, of none, and the unsold; nothing where that would not tell anybody apart. The first is all of them. */
export function groupsOf({ auction: { rules }, pool, sum }: Pick<Of, "auction" | "pool" | "sum">): Group[] {
  const all = pool?.players ?? [];
  const some = [
    ...rules.categories.map((c) => ({ value: c.id, name: c.name, players: all.filter((p) => p.category_id === c.id) })),
    { value: "no category", name: "No category", players: rules.categories.length > 0 ? all.filter((p) => !categoryOf(rules, p.category_id)) : [] },
    { value: "the unsold", name: "Unsold", players: sum.unsold.map((u) => u.player) },
  ].filter(({ players }) => players.length > 0 && players.length < all.length);
  return some.length === 0 ? [] : [{ value: "all of them", name: "All", players: all }, ...some].map(({ value, name, players }) => ({ value, label: `${name} ${players.length}`, ids: new Set(players.map((p) => p.id)) }));
}

/** By name, or by what stands under it: a team, a role. */
export function shownOf(lines: PlayerLine[], group: Group | undefined, query: string): PlayerLine[] {
  const q = query.trim();
  return lines.filter(({ player, note }) => (!group || group.ids.has(player.id)) && (!q || textHas(player.name, q) || textHas(note, q)));
}

/** What the server lets an organiser do with a player just now, so that it is said before the tap. */
export interface May {
  /** The team they are in, and for how much. */
  team: { id: string; name: string; price: number } | null;
  /** Why their category stays. Null: it can be changed. */
  category: string | null;
  /** They went unsold just now, and another category ends Undo for them. */
  undo: string | null;
  price: boolean;
  place: boolean;
  unplace: boolean;
  /** They were put in as new, and may be on OpenScorer already. */
  merge: boolean;
  out: boolean;
  /** Why they cannot be taken out, and what comes first. */
  first: string | null;
}

export function mayOf({ sum, status, live }: Pick<LiveAuction, "sum" | "status" | "live">, { id, added_new }: PoolPlayer): May {
  const team = sum.teams.flatMap(({ team: t, players }) => players.filter((p) => p.id === id).map(({ price }) => ({ id: t.id, name: t.name, price })))[0] ?? null;
  const up = sum.on_block?.id === id;
  const over = status === "finished";
  const why = over ? "The auction is over, so nothing changes here any more."
    : up ? "They are up now. Sell or pass them first."
    : team && status === "setup" ? `To leave the auction they come out of ${team.name} first.`
    : team ? `To take them out of ${team.name}: "Put a player back", in the ⋯ of the auctioneer's page.`
    : sum.unsold.some((u) => u.player.id === id) ? "They came up already, so they stay in the list."
    : null;
  const merge = added_new === true && !up;
  return {
    team,
    category: over ? why : team ? "In a team, so the category stays" : up ? "Up now, so the category stays" : null,
    undo: !team && live?.last?.player_id === id && live.undo !== null ? "With another category, Undo no longer brings them up again." : null,
    price: !over,
    place: status === "setup" && !team,
    unplace: status === "setup" && team !== null,
    merge,
    out: why === null,
    // Who they are can be put right after the end too.
    first: over && merge ? null : why,
  };
}

/** What they would start at without a price of their own. */
export const usualPrice = (rules: AuctionRules, player: PoolPlayer): number => startingPrice(rules, { ...player, base_price: null });

/** "900 pts, as all in Marquee". */
export function priceSaid(rules: AuctionRules, player: PoolPlayer): string {
  const category = categoryOf(rules, player.category_id);
  return `${amountOf(startingPrice(rules, player), rules)}, ${player.base_price !== null ? "their own" : category ? `as all in ${category.name}` : "the usual one"}`;
}

/** Why a team cannot have them at that price before the start, by the count the server goes by; null when it can. */
export function placeWhy({ auction: { rules, teams }, results }: Pick<LiveAuction, "auction" | "results">, teamId: string, player: Pick<PoolPlayer, "category_id">, price: number | null): string | null {
  const team = teamTotals(results ?? { sales: [], adjustments: {} }, teams.map((t) => t.id)).find((t) => t.id === teamId);
  if (!team) return "unknown_team";
  if (price !== 0 && !isAmount(price)) return "bad_amount";
  return holdRefusal(rules, team, player.category_id, price);
}

/** One put in as new is `to`, who was on OpenScorer already. `both`: they are in the auction as well. */
export const mergeSaid = (from: string, to: string, both: boolean): string =>
  `${both ? `Both are in the auction. ${to} stays, and ${from} goes with the page made for them.` : `${to} takes the place of ${from} in the auction: category, price and team stay. The page made for ${from} goes.`} This cannot be undone.`;

export const playersSaid = (n: number): string => `${n} ${n === 1 ? "player" : "players"}`;

/** What went in since the sheet was opened, the last first. */
export const addedSaid = (names: readonly string[]): string => `Added${names.length > 1 ? ` ${names.length}` : ""}: ${someOf([...names].reverse(), 3)}`;

/** Who was left out and why, those with the same reason together. */
export function outSaid(skipped: readonly { name: string; reason: string }[]): string[] {
  const names = new Map<string, string[]>();
  for (const { name, reason } of skipped) names.set(reason, [...(names.get(reason) ?? []), name]);
  return [...names].map(([reason, those]) => `Not added: ${those.join(", ")}. ${reason}`);
}

/** A pasted list, and what is said of a list of many: the same on the website. */
export { AT_ONCE, byFirstName, fullSaid, heldBack, inOf, inSaid, isIn, keepSaid, lineSaid, listSaid, partSaid, pastedOf, toLookUp, toSend, twiceSaid, type Pasted } from "~/lib/auction/pasted";
