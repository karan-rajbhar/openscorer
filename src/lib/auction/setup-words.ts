import { inShort } from "~/lib/claims/words";
import { typedHandle } from "~/lib/player-search";
import { textHas } from "~/lib/utils";
import { playersText } from "./format";
import { withoutContact } from "./names";
import type { PendingOwner } from "./store";
import { categoryOf, describePlayer } from "./summary";
import type { AuctionRegistration, AuctionRules, PoolPlayer } from "./types";

/** What an auction's set-up says, the same on the website and in the app. */

/** Teams of the auction that have left the tournament meanwhile: saved again, it is without them. */
export const goneSaid = (names: readonly string[]): string | null =>
  names.length === 0
    ? null
    : `${inShort(names)} ${names.length === 1 ? "is no longer in the tournament and leaves" : "are no longer in the tournament and leave"} the auction.`;

/** Who was asked to bid for a team and has not signed in yet. Asked by two organisers, they stand there once: `ids` go together. */
export function askedFor(
  invites: readonly PendingOwner[],
  teamId: string,
): { email: string; ids: string[] }[] {
  const own = invites.filter((i) => i.team_id === teamId);
  return [...new Set(own.map((i) => i.email))].map((email) => ({
    email,
    ids: own.filter((i) => i.email === email).map((i) => i.invite_id),
  }));
}

/** Whether an older page took a number for a name: an organiser types it. */
export const nameless = ({ name }: AuctionRegistration): boolean =>
  !withoutContact(name);
export const NAMELESS = "A number or an address was sent in, not a name.";

/** The name typed for them; "" as long as it is none. */
export function typedName(typed: string): string {
  const name = typedHandle(typed) === null ? withoutContact(typed) : "";
  return name.length > 1 ? name : "";
}

/** What came of somebody who sent in their name, by a tap here or by another organiser. `rows`: as they are by now. */
export function cameOf(
  { id, name }: AuctionRegistration,
  rows: readonly AuctionRegistration[] | undefined,
  uid: string,
): { text: string; good: boolean } {
  const row = rows?.find((r) => r.id === id);
  const added = row?.status === "approved";
  if (!row) return { text: `${name} is decided already`, good: false };
  if (row.decided_by !== uid) {
    const text = added
      ? `Another organiser added ${name}`
      : `Another organiser left ${name} out`;
    return { text, good: false };
  }
  const text = added ? `${name} is in the player list` : `${name} is not added`;
  return { text, good: added };
}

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
export function choices(
  rules: AuctionRules,
  players: readonly PoolPlayer[],
  category: string,
  stuck: ReadonlyMap<string, string>,
  typed: string,
): Group[] {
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
    else {
      const note = describePlayer({ categories: [] }, player);
      none.push({ id, name, url, note });
    }
  }
  return [
    { title: "In no category", free: true, players: none },
    { title: "In another category", free: true, players: other },
    { title: "These stay where they are", free: false, players: stay },
  ].filter((group) => group.players.length > 0);
}

export const putSaid = (count: number, category: string): string =>
  `Put ${playersText(count)} in ${category}`;

/** Bought or brought up while they were being ticked. */
export const leftSaid = (
  left: readonly { name: string; reason: string }[],
): string =>
  `Not moved: ${left.map(({ name, reason }) => `${name} (${reason.charAt(0).toLowerCase()}${reason.slice(1)})`).join(", ")}`;
