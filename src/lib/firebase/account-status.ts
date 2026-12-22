/**
 * Whether an account was blocked: disabled (or deleted) in the Firebase
 * console, Authentication. A session cookie stays valid for up to 14 days
 * and does not say so, so everything that trusts one asks here
 * (`getUserFromSessionCookie`): a blocked person is signed out everywhere
 * within `RECHECK_MS`.
 *
 * The answer is kept for that long per server instance: asking Firebase
 * takes a round trip, which a scorer must not wait for on every ball.
 */

import "server-only";
import { getAdminAuth } from "./admin";

export const RECHECK_MS = 60_000;

/** After this long without an answer the person is let through. */
export const GIVE_UP_MS = 2_000;

/** Accounts remembered at most, so a busy instance cannot fill its memory. */
const REMEMBERED = 5_000;

const seen = new Map<string, { at: number; blocked: Promise<boolean> }>();

/** Null: Firebase could not say. */
async function lookUp(uid: string): Promise<boolean | null> {
  try {
    return (await getAdminAuth().getUser(uid)).disabled;
  } catch (err) {
    if ((err as { code?: string }).code === "auth/user-not-found") return true;
    console.error("Looking an account up failed:", err);
    return null;
  }
}

async function lookUpInTime(uid: string): Promise<boolean | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), GIVE_UP_MS);
  });
  try {
    return await Promise.race([lookUp(uid), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `maxAgeMs`: how old an answer may be (0 asks again). When Firebase cannot
 * say, the last answer stands; with none, the person is not blocked, so an
 * outage there never stops a match.
 */
export function isAccountBlocked(
  uid: string,
  maxAgeMs = RECHECK_MS,
): Promise<boolean> {
  const last = seen.get(uid);
  const now = Date.now();
  if (last && now - last.at < maxAgeMs) return last.blocked;
  const blocked = lookUpInTime(uid).then(
    async (answer) => answer ?? (await last?.blocked) ?? false,
  );
  if (!last && seen.size >= REMEMBERED) seen.clear();
  seen.set(uid, { at: now, blocked });
  return blocked;
}
