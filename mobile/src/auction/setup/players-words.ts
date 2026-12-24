import { holdRefusal, isAmount, teamTotals } from "~/lib/auction/rules";
import { categoryOf, describePlayer, setupSteps, startingPrice, statsLine } from "~/lib/auction/summary";
import type { AuctionRules, PoolPlayer } from "~/lib/auction/types";
import { normalizeText } from "~/lib/firebase/derive.mjs";
import { foundPlayerHint, nameSoundKey, sameNamePlayer, similarNamePlayer, type FoundPlayer } from "~/lib/player-search";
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

const someOf = (names: readonly string[], most: number): string => `${names.slice(0, most).join(", ")}${names.length > most ? ` and ${names.length - most} more` : ""}`;

/** What went in since the sheet was opened, the last first. */
export const addedSaid = (names: readonly string[]): string => `Added${names.length > 1 ? ` ${names.length}` : ""}: ${someOf([...names].reverse(), 3)}`;

/** Who was left out and why, those with the same reason together. */
export function outSaid(skipped: readonly { name: string; reason: string }[]): string[] {
  const names = new Map<string, string[]>();
  for (const { name, reason } of skipped) names.set(reason, [...(names.get(reason) ?? []), name]);
  return [...names].map(([reason, those]) => `Not added: ${those.join(", ")}. ${reason}`);
}

/** A later part of many did not go through. Without a `rest` only the last answer got lost, or whoever is left is not to come. */
export const partSaid = (done: number, of: number, rest: number): string => (rest ? `${done} of ${of} are in. Go on with the rest.` : `${playersSaid(done)} added`);

/** How many go along in one request: the server takes no more, and each new name is looked up there once more. */
export const AT_ONCE = { known: 100, fresh: 25, lookUps: 5 } as const;

/** As many as the server lets one auction hold. */
const MOST = 400;
/** Why so many more cannot come in; null when they can. */
export const fullSaid = (there: number, coming: number): string | null => (there + coming > MOST ? `An auction holds up to ${MOST} players: ${there + coming - MOST} too many.` : null);

/** As long as a name can be. */
const MAX_NAME = 60;

/** A name of a pasted list. */
export interface Pasted {
  name: string;
  /** Whom it may mean: in the auction, in the club, or elsewhere on OpenScorer. */
  like: FoundPlayer[];
  /** Why else it is asked about, or was left out. */
  why: string | null;
  /** What becomes of it: somebody new, somebody who is on OpenScorer, nobody, or somebody has to say. */
  as: "new" | "out" | "ask" | FoundPlayer;
  /** The organiser has said so. */
  said?: boolean;
  /** This list has put them in. */
  went?: boolean;
}

/** By their first name as it sounds: whoever a name may mean has the same one, so nobody else is looked at. */
export function byFirstName(players: readonly FoundPlayer[] = []) {
  const all = new Map<string, FoundPlayer[]>();
  const first = (name: string) => nameSoundKey(name).split(" ")[0]!;
  const add = (p: FoundPlayer) => { const key = first(p.name); all.set(key, [...(all.get(key) ?? []), p]); };
  players.forEach(add);
  return { add, of: (name: string): FoundPlayer[] => all.get(first(name)) ?? [] };
}

/**
 * A list of names, each with what is likely to become of it: nobody is taken
 * for somebody else unasked. In a chat a first name is enough, so it is for
 * those in the auction (`here`) and in the club too. A stranger, `found` on
 * OpenScorer, is one only by the whole name.
 */
export function pastedOf(names: readonly string[], here: readonly FoundPlayer[], found: (name: string) => readonly FoundPlayer[]): Pasted[] {
  const inThere = byFirstName(here);
  const ids = new Set(here.map((p) => p.id));
  const before = byFirstName();
  return names.map((typed) => {
    const name = typed.slice(0, MAX_NAME).trim();
    const near = (p: FoundPlayer) => similarNamePlayer(name, [], [p]) !== null;
    const known = inThere.of(name);
    const like = [...known.filter(near), ...found(typed).filter((p) => !ids.has(p.id) && (p.clubMember ? near(p) : similarNamePlayer(name, [p]) !== null))];
    const twice = similarNamePlayer(name, before.of(name));
    before.add({ id: name, name });
    // The club's one member of that very name is who a list of the club means.
    const [member, second] = like.filter((p) => p.clubMember && sameNamePlayer(name, [p]));
    const as = sameNamePlayer(name, known) ?? (twice ? "ask" : member && !second ? member : like.length > 0 ? "ask" : "new");
    return { name, like, why: twice && `${twice.name} is in your list too.`, as };
  });
}

/** The list was changed and looked at again: what the organiser had said of a name stays. */
export function keepSaid(lines: readonly Pasted[], before: readonly Pasted[]): Pasted[] {
  const said = new Map(before.filter((line) => line.said).map((line) => [line.name, line]));
  return lines.map((line) => ({ ...line, ...said.get(line.name), like: line.like, why: line.why }));
}

/** Somebody new who is like nobody: the server puts these in together. Of the others it wants to hear by itself that they are somebody else. */
const isAlone = ({ like, why }: Pasted): boolean => like.length === 0 && why === null;

/** Who is in the auction, to look names up in. */
export const inOf = (players: readonly { id: string; name: string }[]) => ({ ids: new Set(players.map((p) => p.id)), names: new Set(players.map((p) => normalizeText(p.name))) });

/** Whether a name of the list needs nothing any more: they are in, from before or by now. */
export const isIn = (line: Pasted, there: ReturnType<typeof inOf>): boolean =>
  line.went === true || (typeof line.as === "object" ? there.ids.has(line.as.id) : line.as === "new" && isAlone(line) && there.names.has(normalizeText(line.name)));

/** By how the server takes them: up to so many known ones and new ones at once, and one by one whoever is somebody else in spite of the name. */
export function toSend(lines: readonly Pasted[]): { known: { name: string; player: FoundPlayer }[]; fresh: string[]; apart: string[] } {
  const fresh = lines.filter((line) => line.as === "new");
  const known = lines.flatMap(({ name, as }) => (typeof as === "object" ? [{ name, player: as }] : []));
  return {
    known: known.filter(({ player }, i) => known.findIndex((k) => k.player.id === player.id) === i),
    fresh: fresh.filter(isAlone).map((line) => line.name),
    apart: fresh.filter((line) => !isAlone(line)).map((line) => line.name),
  };
}

/** Of the names the server did not take as new: whom it knows somebody like. One that is in by that very name went through before, and its answer was lost. */
export const heldBack = (held: readonly { name: string; reason: string }[]): { name: string; why: string }[] =>
  held.filter(({ name, reason }) => normalizeText(reason) !== normalizeText(`${name} is already in the pool`)).map(({ name, reason }) => ({ name, why: `${reason.split(":")[0]!.replace("the pool", "the auction")}.` }));

/** Of a list that was pasted before. */
export const inSaid = (names: readonly string[]): string => `Already in the auction: ${someOf(names, 8)}`;
export const twiceSaid = (names: readonly string[]): string => `Twice in your list, and added once: ${someOf(names, 8)}. If they are two people, add the other one by name.`;

/** "12 new · 3 on OpenScorer · 5 to decide". */
export function listSaid(lines: readonly Pasted[]): string {
  const count = (is: (as: Pasted["as"]) => boolean, what: string) => {
    const n = lines.filter((line) => is(line.as)).length;
    return n > 0 ? `${n} ${what}` : null;
  };
  return [count((as) => as === "new", "new"), count((as) => typeof as === "object", "on OpenScorer"), count((as) => as === "ask", "to decide"), count((as) => as === "out", "left out")].filter(Boolean).join(" · ");
}

/** Under a name of the list: what becomes of it. */
export function lineSaid({ name, like, why, as }: Pasted): string {
  if (typeof as === "object") return [sameNamePlayer(name, [as]) ? null : `"${name}" in your list`, foundPlayerHint(as)].filter(Boolean).join(" · ");
  if (as === "new") return "New on OpenScorer";
  if (as === "out") return why ?? "Left out";
  return like.length > 1 ? `May be one of ${like.length} players` : like[0] ? `Is this ${like[0].name}?` : (why ?? "Who is this?");
}
