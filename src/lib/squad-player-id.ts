/**
 * The profile id of someone added to a squad by name from the scoring
 * screen, worked out from the team and the id of the request that adds
 * them. The same on the phone and on the server:
 *
 * - the phone needs it at once, before the server has heard of the player:
 *   they show in the squad, are chosen as the next bowler and bowl, and the
 *   balls queued behind the addition name them by this id;
 * - the server works it out again and never takes an id from the phone:
 *   what a phone sends must not be able to name an existing profile, or
 *   adding "a new player" would be a way to put anyone in a squad, past the
 *   rule for players without an account (as `newPlayerIdOf` in
 *   `~/lib/auction/store` says of the pool);
 * - the same request gives the same id, so an addition sent twice (a reply
 *   that was lost on a weak signal) is one player.
 *
 * SHA-256 through WebCrypto, which the browser has on a secure origin
 * (https, localhost) and Node has everywhere.
 */

const SCOPE = "squad-new-player";

/** A request id as the queue makes them (`newActionId`). */
export const SQUAD_REQUEST_ID = /^[\w-]{8,64}$/;

/** Whether this page can work the id out (WebCrypto needs a secure origin). */
export function canDeriveSquadPlayerId(): boolean {
  return typeof globalThis.crypto?.subtle?.digest === "function";
}

/** An id worked out from what it names, shaped like any other. */
export async function stableId(...parts: string[]): Promise<string> {
  const text = new TextEncoder().encode(parts.join(":"));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", text);
  const hex = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

/** The profile id of the player a request adds to a team by name. */
export function squadPlayerIdOf(
  teamId: string,
  requestId: string,
): Promise<string> {
  return stableId(SCOPE, teamId, requestId);
}

/**
 * The id of that player's squad entry (server only): one per team and
 * player, so the request sent again while the first is still being served
 * (a phone gives up waiting and asks again) writes the same entry, never a
 * second one.
 */
export function squadEntryIdOf(
  teamId: string,
  userId: string,
): Promise<string> {
  return stableId("squad-entry", teamId, userId);
}
