/**
 * What one account may create in a day. Anyone can sign in, and what they
 * make is public at once, so a script or a spammer is stopped here; the
 * limits are several times what a busy organiser needs. Counted in
 * `account_usage/{uid}` (server only), one document per account, starting
 * again each day (UTC: 5.30 in the morning in India).
 *
 * An account disabled (or deleted) in Firebase Authentication may create
 * nothing at once, although its session cookie lasts up to 14 days.
 */

import type { Firestore } from "firebase-admin/firestore";
import type { DataSource } from "../datasource";
import { runScoringTransaction } from "../scoring/tx";

export const ACCOUNT_USAGE = "account_usage";

export const DAILY_LIMITS = {
  club: 3,
  tournament: 5,
  team: 30,
  match: 30,
  /** Matches made at once from a tournament's draw (20 teams: 190). */
  fixture: 200,
  /** Seasons, honours, stream channels, auctions, teams put in tournaments. */
  entry: 100,
  /**
   * New names, in squads and auction pools. High on purpose: a refusal
   * while scoring holds up every ball queued behind it on the phone, so no
   * real match day (or an auction's pasted lists) may come near it.
   */
  player: 1000,
  club_join: 10,
  /** Invites by email: each can say who has an address. */
  invite: 50,
  /** Email addresses looked up in the scorer search, found or not. */
  email_lookup: 50,
  /** Photos, logos and banners. */
  upload: 40,
  /** Name, details and username changes. */
  profile: 30,
  /** "This is me", each asked of whoever runs the player's team. */
  claim: 10,
  /** What somebody finds does not belong here. */
  report: 30,
  /** The same from everybody who is not signed in, together. */
  report_signed_out: 200,
  /** Pictures that those hide at once with it: beyond that a report only comes in. */
  hidden_signed_out: 20,
} as const;

export type AllowanceKind = keyof typeof DAILY_LIMITS;

const NAMES: Record<AllowanceKind, string> = {
  club: "new clubs",
  tournament: "new tournaments",
  team: "new teams",
  match: "new matches",
  fixture: "new fixtures",
  entry: "new entries",
  player: "new players",
  club_join: "clubs joined",
  invite: "invites",
  email_lookup: "searches by email",
  upload: "uploads",
  profile: "profile changes",
  claim: `"That's me"`,
  report: "reports",
  report_signed_out: "reports without an account",
  hidden_signed_out: "pictures hidden without an account",
};

export const BLOCKED_MESSAGE = "This account has been blocked";

export const limitMessage = (kind: AllowanceKind) =>
  `You have reached today's limit for ${NAMES[kind]}. Try again tomorrow`;

/** The refusal when what is asked for is not a number of things. */
export const BAD_COUNT_MESSAGE = "Something went wrong. Try again";

/** A whole number of things: less than none would give allowance back. */
export const isCount = (count: unknown): count is number =>
  Number.isInteger(count) && (count as number) >= 0;

export function isAllowanceKind(value: string): value is AllowanceKind {
  return Object.keys(DAILY_LIMITS).includes(value);
}

interface Usage {
  day?: string;
  counts?: Partial<Record<AllowanceKind, number>>;
}

/**
 * Takes `count` from the account's allowance for today. Why not, in words
 * for the person, or null when they may (then it is counted).
 */
export async function spendAllowance(
  ctx: {
    ds: DataSource;
    db: Firestore | null;
    isBlocked?: (uid: string) => Promise<boolean>;
  },
  uid: string,
  kind: AllowanceKind,
  count = 1,
  now = new Date(),
): Promise<string | null> {
  if (!isCount(count)) return BAD_COUNT_MESSAGE;
  const day = now.toISOString().slice(0, 10);
  // Settled, not all: a blocked account is refused even when counting fails.
  const [blocked, refused] = await Promise.allSettled([
    ctx.isBlocked?.(uid) ?? false,
    runScoringTransaction({ ds: ctx.ds, db: ctx.db }, async (t) => {
      const usage = await t.doc<Usage>(ACCOUNT_USAGE, uid);
      const counts = usage?.day === day ? (usage.counts ?? {}) : {};
      const before = counts[kind];
      const used = (isCount(before) ? before : 0) + count;
      if (used > DAILY_LIMITS[kind]) return true;
      t.put(ACCOUNT_USAGE, uid, { day, counts: { ...counts, [kind]: used } });
      return false;
    }),
  ]);
  if (blocked.status === "fulfilled" && blocked.value) return BLOCKED_MESSAGE;
  if (refused.status === "rejected") throw refused.reason;
  return refused.value ? limitMessage(kind) : null;
}
