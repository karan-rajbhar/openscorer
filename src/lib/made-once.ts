/**
 * A request sent twice makes one thing. On a weak signal the answer gets
 * lost and the person taps again, or the second tap arrives while the first
 * is still being served. A second team or club has part of the matches, and
 * nobody can delete a club. So the app gives a request an id of its own and
 * sends it along each time. The site, and an older app, send none: there each
 * request makes another.
 */

import { answerOf } from "~/lib/firebase/permissions";
import type { ServerClient } from "~/lib/firebase/server-client";
import { SQUAD_REQUEST_ID, stableId } from "~/lib/squad-player-id";

type Table = "teams" | "clubs" | "tournaments" | "matches" | "stream_channels";

/**
 * The id of what a request makes; null for a request that has none. Worked
 * out with the account, as `squadPlayerIdOf` is with the team, and never the
 * phone's own: who asks again finds what they made, and nobody can name what
 * somebody else made, which an insert would overwrite.
 */
export function idOfRequest(
  // Sponsors have no table: they stand in their club or tournament.
  table: Table | "sponsors",
  userId: string,
  requestId: unknown,
): { id: string | null; error: string | null } {
  if (requestId == null || requestId === "") return { id: null, error: null };
  if (typeof requestId !== "string" || !SQUAD_REQUEST_ID.test(requestId)) {
    return { id: null, error: "Something went wrong. Try again" };
  }
  return { id: stableId("made", table, userId, requestId), error: null };
}

/** What the request made when it was sent before, if it was. */
export async function madeBefore<T extends Table>(
  db: Pick<ServerClient, "from">,
  table: T,
  id: string | null,
) {
  if (!id) return null;
  return answerOf(await db.from(table).select("*").eq("id", id).maybeSingle());
}

/** How often a request looks whether it is its turn; the app gives up after 30 s. */
const LOOK_AGAIN_MS = 300;
const WAIT_AT_MOST_MS = 20_000;

/**
 * Does `work` while no other request is at the same thing (`rpc/turns.ts`;
 * null: none can be). A second one waits for the first, and then finds what
 * that made.
 */
export async function inTurn<T>(
  db: Pick<ServerClient, "rpc">,
  what: string | null,
  work: () => Promise<T>,
): Promise<T> {
  if (!what) return work();
  const until = Date.now() + WAIT_AT_MOST_MS;
  for (;;) {
    const { data: mine, error } = await db.rpc<boolean>("take_turn", {
      p_what: what,
    });
    if (mine) break;
    if (error || Date.now() > until) {
      throw new Error(error?.message ?? `Another request is still at ${what}`);
    }
    await new Promise((done) => setTimeout(done, LOOK_AGAIN_MS));
  }
  try {
    return await work();
  } finally {
    const { error } = await db.rpc("end_turn", { p_what: what });
    if (error) console.error("A turn was not ended:", what, error.message);
  }
}
