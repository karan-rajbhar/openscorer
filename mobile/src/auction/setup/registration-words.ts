import { registrationDetailLine } from "~/components/auction/registration-message";
import type { AuctionRegistration, PoolPlayer } from "~/lib/auction/types";
import { cardDate, timeOfDay } from "~/lib/dates";
import { myPlayerHint, type MyPlayer } from "~/lib/my-players";
import { foundPlayerHint, nameSoundKey, playerMatches, sameNamePlayer, similarNamePlayer, typedHandle, type FoundPlayer } from "~/lib/player-search";

/** The names sent in for an auction, and what becomes of them, in words. No phone code: tested in `src/lib/app-auction`. */

/** "Today 14:20", "Sun 20 Dec 18:05". */
export function sentAt(value: string, now: Date): string {
  const day = cardDate(value, now);
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return `${day === cardDate(now, now) ? "Today" : day === cardDate(before, now) ? "Yesterday" : day} ${timeOfDay(value)}`;
}

/** What they said of themselves, their note and when, each on a line. */
export const sentNote = (r: AuctionRegistration, now: Date): string =>
  [registrationDetailLine(r), r.note && `"${r.note}"`, sentAt(r.created_at, now)].filter(Boolean).join("\n");

/** As many as the server gives at once: of those who wait (`MAX_LISTED_WAITING`), and of those decided (`MAX_LISTED_DECIDED`). */
export const LISTED = 200;
export const LISTED_DECIDED = 50;
export const waitingSaid = (n: number): string => (n < LISTED ? `${n} waiting` : `${n} or more waiting`);
export const moreSaid = (n: number): string => (n ? `${n} more after this` : "The last one waiting");

/** As many players as an auction takes (`MAX_POOL`): asked for one more, the server says no, and only after the tap. */
export const MOST = 400;
export const FULL = `The player list is full: ${MOST} players. Take somebody out under Players first.`;

/** Who still waits, in the order they were on screen (`ids`) from the one tapped on, then those above it. Who came since is last. */
export function queueFrom(rows: readonly AuctionRegistration[], ids: readonly string[], tapped: string): AuctionRegistration[] {
  const start = ids.indexOf(tapped);
  const place = ({ id }: AuctionRegistration) => {
    const at = ids.indexOf(id);
    return at < 0 ? ids.length : (at - start + ids.length) % ids.length;
  };
  return rows.filter((r) => r.status === "pending").sort((a, b) => place(a) - place(b));
}

/** Somebody they may be, and what tells two of one name apart. */
export interface Likely { player: FoundPlayer; hint: string; inList?: boolean }

/** A first name as it sounds. Kept: a list of four hundred is looked through for each name sent in, on a slow phone. */
const sounds = new Map<string, string>();
function firstSound(name: string): string {
  const kept = sounds.get(name);
  if (kept !== undefined) return kept;
  const sound = nameSoundKey(name).split(" ")[0]!;
  sounds.set(name, sound);
  return sound;
}

/** The same name, the same as it sounds, one the first name of the other: the nearest is 0. No nearer than others: 3. */
function nearness(name: string, { name: other }: { name: string }): number {
  // All three begin alike.
  if (firstSound(name) !== firstSound(other)) return 3;
  const one = [{ id: "", name: other }];
  return sameNamePlayer(name, one) ? 0 : similarNamePlayer(name, one) ? 1 : similarNamePlayer(name, [], one) ? 2 : 3;
}

/** Whoever the search found by a name, likeliest first. Of a username its owner is first, and stays it. */
export const nearestFirst = (name: string, found: readonly FoundPlayer[]): FoundPlayer[] =>
  typedHandle(name) !== null
    ? [...found]
    : [...found].sort((a, b) => nearness(name, a) - nearness(name, b) || Number(b.clubMember ?? false) - Number(a.clubMember ?? false) || (b.matches ?? 0) - (a.matches ?? 0));

/** "Plays for Lions, Tigers and more · 42 matches"; without a team "@rahul · 42 matches". */
function hintOf({ teams = [], username, ...p }: FoundPlayer): string {
  const plays = teams.length ? `Plays for ${teams.slice(0, 2).join(", ")}${teams.length > 2 ? " and more" : ""}` : null;
  return [plays, foundPlayerHint({ ...p, username: plays ? null : username })].filter(Boolean).join(" · ");
}

const listed = ({ id, name, username, avatar_url: photo, stats }: PoolPlayer): Likely =>
  ({ player: { id, name, username, photo }, hint: ["In the player list already", stats && foundPlayerHint({ id, name, matches: stats.matches })].filter(Boolean).join(" · "), inList: true });

interface Around { pool: readonly PoolPlayer[]; mine: readonly MyPlayer[]; found: readonly FoundPlayer[] }

/**
 * Who it may be. Those at hand come first, in the list already or on one's own
 * teams: they are known at once, and whoever is `found` a moment later moves
 * none of them from under the thumb. `looking`: `name` is typed to look for
 * them, so whoever it fits is one.
 */
export function likely(name: string, { pool, mine, found }: Around, looking = false): Likely[] {
  const hand = new Map<string, Likely>(pool.map((p) => [p.id, listed(p)]));
  for (const p of mine) if (!hand.has(p.id)) hand.set(p.id, { player: { id: p.id, name: p.name, username: p.username }, hint: myPlayerHint(p) });
  const near = [...hand.values()]
    .filter(({ player }) => (looking ? playerMatches(name, player) : nearness(name, player) < 3))
    .sort((a, b) => nearness(name, a.player) - nearness(name, b.player));
  const said = new Set(near.map(({ player }) => player.id));
  return [...near, ...found.filter((p) => !said.has(p.id)).map((player) => hand.get(player.id) ?? { player, hint: hintOf(player) })];
}

/** Of those shown, whose name is as good as the one sent in: a second player of it is asked about once more. */
export function twinOf(name: string, shown: readonly Likely[]): Likely | null {
  const [first] = [...shown].sort((a, b) => nearness(name, a.player) - nearness(name, b.player));
  return first && nearness(name, first.player) < 3 ? first : null;
}

/** Said before that second one is made. */
export const twinSaid = ({ player: { name }, hint, inList }: Likely): string =>
  `${name} is ${inList ? "in the player list already" : `on OpenScorer already (${hint})`}. The same person twice splits their runs and wickets. Is this somebody else?`;

/** What came of who was on the sheet, by a tap here or by another organiser. `rows`: as they are by now. */
export function cameOf({ id, name }: AuctionRegistration, rows: readonly AuctionRegistration[] | undefined, uid: string): { text: string; good: boolean } {
  const row = rows?.find((r) => r.id === id);
  const added = row?.status === "approved";
  if (!row) return { text: `${name} is decided already`, good: false };
  if (row.decided_by !== uid) return { text: added ? `Another organiser added ${name}` : `Another organiser left ${name} out`, good: false };
  return { text: added ? `${name} is in the player list` : `${name} is not added`, good: added };
}

/** Of who is decided about. Which days they can play matters after it as well. */
export function decidedNote(r: AuctionRegistration, pool: readonly PoolPlayer[], now: Date): string {
  const as = pool.find((p) => p.id === r.player_id)?.name;
  const what = r.status === "rejected" ? "Not added" : as && as !== r.name ? `Added as ${as}` : "Added";
  return [`${what} · ${sentAt(r.updated_at, now)}`, r.note && `"${r.note}"`].filter(Boolean).join("\n");
}
