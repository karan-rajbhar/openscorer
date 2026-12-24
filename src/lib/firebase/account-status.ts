/**
 * Whether an account was blocked (disabled or deleted in the Firebase
 * console, Authentication), and when it was last signed out on all its
 * devices. A session cookie stays valid for up to 14 days
 * and says neither, so everything that trusts one asks here
 * (`getUserFromSessionCookie`): a blocked person, or a copied session after
 * "Sign out on all devices", is out everywhere within `RECHECK_MS`. The
 * cookie's name and photo are as old as it is, so those come from here too.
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

interface AccountStatus {
  blocked: boolean;
  /** Sign-ins from before this moment (ms) are over. */
  validAfter: number;
  /** Absent: Firebase did not say. */
  face?: AccountFace;
}

/** The account's copy of the profile's name and photo, as in its tokens. */
export interface AccountFace {
  name: string | undefined;
  picture: string | undefined;
}

const FINE: AccountStatus = { blocked: false, validAfter: 0 };

/** One for pages and routes, which are built with a copy of this module each: the phone app saves through a route. */
const instance = globalThis as { __openscorerAccounts?: Map<string, { at: number; status: Promise<AccountStatus> }> };
const seen = (instance.__openscorerAccounts ??= new Map());

/** Null: Firebase could not say. */
async function lookUp(uid: string): Promise<AccountStatus | null> {
  try {
    const account = await getAdminAuth().getUser(uid);
    return {
      blocked: account.disabled,
      validAfter: Date.parse(account.tokensValidAfterTime ?? "") || 0,
      face: { name: account.displayName, picture: account.photoURL },
    };
  } catch (err) {
    if ((err as { code?: string }).code === "auth/user-not-found") {
      return { ...FINE, blocked: true };
    }
    console.error("Looking an account up failed:", err);
    return null;
  }
}

async function lookUpInTime(uid: string): Promise<AccountStatus | null> {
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
function accountStatus(
  uid: string,
  maxAgeMs = RECHECK_MS,
): Promise<AccountStatus> {
  const last = seen.get(uid);
  const now = Date.now();
  if (last && now - last.at < maxAgeMs) return last.status;
  const status = lookUpInTime(uid).then(
    async (answer) => answer ?? (await last?.status) ?? FINE,
  );
  if (!last && seen.size >= REMEMBERED) seen.clear();
  seen.set(uid, { at: now, status });
  return status;
}

export async function isAccountBlocked(
  uid: string,
  maxAgeMs?: number,
): Promise<boolean> {
  return (await accountStatus(uid, maxAgeMs)).blocked;
}

/** Blocks an account, as "Disable account" in the console does: out everywhere, and not let in again. */
export async function blockAccount(uid: string): Promise<void> {
  await getAdminAuth().updateUser(uid, { disabled: true });
  await signOutEverywhere(uid);
}

/** Whether a sign-in no longer counts (`auth_time`: when it was made, s). */
export async function isSessionOver(session: {
  uid: string;
  auth_time: number;
}): Promise<boolean> {
  const { blocked, validAfter } = await accountStatus(session.uid);
  return blocked || session.auth_time * 1000 < validAfter;
}

/** The account's name and photo now; null when Firebase could not say. */
export async function accountFace(uid: string): Promise<AccountFace | null> {
  return (await accountStatus(uid)).face ?? null;
}

/** Changes the account's copy of a name or photo; here it counts at once. */
export async function tellAccount(
  uid: string,
  face: { displayName?: string; photoURL?: string | null },
): Promise<void> {
  await getAdminAuth().updateUser(uid, face);
  seen.delete(uid);
}

/**
 * Brings the account's copy in step with the profile, which is what everyone
 * else sees: Google's own name and photo are there after a first sign-in, and
 * stay when the profile came from elsewhere.
 */
export async function keepFace(
  uid: string,
  profile: { full_name: string; avatar_url: string | null },
): Promise<void> {
  const now = await accountFace(uid);
  const photo = profile.avatar_url ?? undefined;
  if (!now || (now.name === profile.full_name && now.picture === photo)) return;
  await tellAccount(uid, {
    displayName: profile.full_name,
    photoURL: photo ?? null,
  });
}

/** Ends every session of an account, on all its devices. */
export async function signOutEverywhere(uid: string): Promise<void> {
  await getAdminAuth().revokeRefreshTokens(uid);
  seen.delete(uid);
}

/** Deletes the sign-in itself, for good. Gone already is as good. */
export async function deleteSignIn(uid: string): Promise<void> {
  try {
    await getAdminAuth().deleteUser(uid);
  } catch (err) {
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }
  seen.delete(uid);
}
