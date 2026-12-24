import type { Answer, PlayerLink } from "~/lib/claims/types";

/** A player's own link, for whoever sends it. No phone code: tested in `src/lib/app-claims`. */

/** Time to choose another chat, or to send it a second time. */
const AGAIN_MS = 10 * 60_000;

const made = new Map<string, { link: PlayerLink; at: number }>();

const keyOf = (uid: string, playerId: string) => `${uid} ${playerId}`;

/**
 * The one `uid` made a moment ago, or a new one: a new one takes the place of
 * the last, which may be on its way to them already.
 */
export async function linkFor(uid: string, playerId: string, make: () => Promise<Answer<PlayerLink>>, now = Date.now()): Promise<Answer<PlayerLink>> {
  for (const [key, { at }] of made) if (now - at >= AGAIN_MS) made.delete(key);
  const last = made.get(keyOf(uid, playerId));
  if (last) return { data: last.link, error: null };
  const answer = await make();
  if (answer.data) made.set(keyOf(uid, playerId), { link: answer.data, at: now });
  return answer;
}

/** After a no: whoever was told it can only be asked about again by a link made since. */
export const forgetLink = (uid: string, playerId: string): void => void made.delete(keyOf(uid, playerId));
