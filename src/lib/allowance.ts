import {
  BAD_COUNT_MESSAGE,
  isCount,
  type AllowanceKind,
} from "~/lib/firebase/rpc/allowance";
import type { ServerClient } from "~/lib/firebase/server-client";

/**
 * For server actions, just before they create something: takes it from the
 * signed-in account's allowance for today (`rpc/allowance.ts`). Why not, or
 * null when they may. When counting fails (a script's many requests at once
 * can make it) nothing is created, except players: a scorer adds those in
 * the middle of a match.
 */
export async function allowanceRefusal(
  db: Pick<ServerClient, "rpc">,
  kind: AllowanceKind,
  count = 1,
): Promise<string | null> {
  // Before the call: a player is let through when that fails.
  if (!isCount(count)) return BAD_COUNT_MESSAGE;
  try {
    const { data, error } = await db.rpc<string | null>("spend_allowance", {
      p_kind: kind,
      p_count: count,
    });
    if (!error) return data;
    console.error("Counting an allowance failed:", kind, error.message);
  } catch (err) {
    console.error("Counting an allowance failed:", kind, err);
  }
  return kind === "player" ? null : "Something went wrong. Try again";
}
