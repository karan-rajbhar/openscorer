/**
 * What this device remembers of "This is me", for each account used on it:
 * just enough to ask the server only when there is something to ask about
 * (a read is paid for). Blocked or full storage remembers nothing, and then
 * nothing is asked unasked; nothing else depends on it.
 */

import { getStartedKey } from "~/app/dashboard/onboarding";
import type { ClaimToAnswer } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
/** So long an account counts as new. */
const NEW_FOR_MS = 14 * DAY_MS;

const keyOf = (what: string, uid: string) => `openscorer:${what}:${uid}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not remembered.
  }
}

/** The server said this account was made just now (`fresh`). */
export const noteNewAccount = (uid: string, now = Date.now()): void =>
  write(keyOf("new-account", uid), String(now));

export function isNewAccount(uid: string, now = Date.now()): boolean {
  const since = Number(read(keyOf("new-account", uid)));
  return since > 0 && now - since < NEW_FOR_MS;
}

/**
 * "Is one of these you?" is not asked by itself again: for a day where nobody
 * was found (each time costs reads), for good after "None of these".
 */
export const putAway = (uid: string, days = Infinity, now = Date.now()): void =>
  write(keyOf("none-of-these", uid), String(now + days * DAY_MS));

export const isPutAway = (uid: string, now = Date.now()): boolean =>
  Number(read(keyOf("none-of-these", uid))) > now;

/** Seen running a team or an auction, or in a squad and so maybe its captain: Home asks what waits for their answer. */
export const noteRunsTeam = (uid: string): void =>
  write(keyOf("runs-team", uid), "1");

/** Who is through with the set-up has made a team, before this was noted too. */
export const runsTeam = (uid: string): boolean =>
  read(keyOf("runs-team", uid)) !== null || read(getStartedKey(uid)) === "done";

/** A claim of theirs that is open, or whose end they have still to be told. */
export interface RememberedClaim {
  id: string;
  /** After a no, their link asks it anew under the same id. */
  askedAt: string;
  /** When they were told how it ended: said once, and not on the next page. */
  told?: number;
}

function readList<T>(
  key: string,
  isOne: (item: Partial<T> | null) => boolean,
): T[] {
  try {
    const kept: unknown = JSON.parse(read(key) ?? "[]");
    return Array.isArray(kept) ? (kept as T[]).filter(isOne) : [];
  } catch {
    return [];
  }
}

const writeList = (key: string, list: readonly unknown[]): void =>
  write(key, list.length ? JSON.stringify(list) : null);

export const rememberedClaims = (uid: string): RememberedClaim[] =>
  readList<RememberedClaim>(
    keyOf("claims", uid),
    (c) => typeof c?.id === "string" && typeof c.askedAt === "string",
  );

export const rememberClaims = (
  uid: string,
  claims: readonly RememberedClaim[],
): void => writeList(keyOf("claims", uid), claims);

/** A yes of theirs whose matches were still on the way when they left. */
export interface HalfWay {
  claim: ClaimToAnswer;
  moved: number;
}

export const halfWay = (uid: string): HalfWay[] =>
  readList<HalfWay>(keyOf("half-way", uid), (h) =>
    Boolean(h?.claim?.id && h.claim.who && h.claim.player && h.claim.teams),
  );

export const rememberHalfWay = (uid: string, list: readonly HalfWay[]): void =>
  writeList(keyOf("half-way", uid), list);
