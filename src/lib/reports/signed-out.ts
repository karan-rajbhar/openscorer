/**
 * Reports from people who are not signed in: nobody to count them for, so a
 * script is stopped by where it comes from, by how many come in at once, and
 * by a day's worth from everybody together. Nothing of this is kept with the
 * report.
 */

import { headers } from "next/headers";
import type { DataSource } from "~/lib/firebase/datasource";
import { spendAllowance } from "~/lib/firebase/rpc/allowance";
import { RateLimiter } from "~/lib/overlay/rate-limit";

const WINDOW_MS = 60_000;
/** A minute from one address, which a whole ground's Wi-Fi may share. */
const PER_ADDRESS = 10;
/**
 * A minute from everybody, per server instance: the address is the first hop
 * of `X-Forwarded-For`, which the sender can write, so this one holds.
 */
const PER_INSTANCE = 30;
const EVERYONE = "everyone";
const byAddress = new RateLimiter(PER_ADDRESS, WINDOW_MS, 5_000);
const byInstance = new RateLimiter(PER_INSTANCE, WINDOW_MS);

/** Why nothing is taken from them just now, or null. Asked before the first read. */
export async function tooManyAtOnce(): Promise<string | null> {
  const first = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = first ? first.slice(0, 64) : "unknown";
  return byAddress.allow(address) && byInstance.allow(EVERYONE)
    ? null
    : "Too many reports just now. Wait a minute and try again.";
}

/** Counts one more for today, as an account's are (`account_usage/signed-out`). */
export async function tooManyToday(ds: DataSource): Promise<string | null> {
  const refused = await spendAllowance({ ds, db: null }, "signed-out", "report_signed_out");
  return refused && "Too many reports came in today. Sign in to send yours.";
}

/** Whether one more picture goes off at once for one of them today: a script is not to take down all there are. */
export const mayHide = async (ds: DataSource): Promise<boolean> =>
  (await spendAllowance({ ds, db: null }, "signed-out", "hidden_signed_out")) === null;

/** Tests. */
export function forgetWhoAsked(): void {
  byAddress.reset();
  byInstance.reset();
}
