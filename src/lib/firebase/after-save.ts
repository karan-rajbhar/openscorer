/**
 * Work that follows a save (the points table, the public scoreboard). The
 * save stands whatever happens to it, so it never fails the action: a
 * database that does not answer is asked again, then the failure is logged.
 * What is still undone then is done when the phone sends the same action
 * again (`settleMatch`) or, for the table, when the tournament's page is
 * opened (`~/lib/table-check`).
 */

import { isDatabaseFailure } from "~/lib/db-errors";

/** Waits before asking again, in milliseconds. */
const AGAIN_AFTER_MS = [150, 600];

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Runs `work`, again after a short wait while the database does not answer. */
export async function askingAgain<T>(work: () => Promise<T>): Promise<T> {
  for (const ms of AGAIN_AFTER_MS) {
    try {
      return await work();
    } catch (err) {
      if (!isDatabaseFailure(err instanceof Error ? err.message : String(err)))
        throw err;
      await wait(ms);
    }
  }
  return work();
}

/** {@link askingAgain}; `what` could not be done: logged, not thrown. */
export async function afterSave(
  what: string,
  work: () => Promise<unknown>,
): Promise<void> {
  try {
    await askingAgain(work);
  } catch (err) {
    console.error(`Saved, but not ${what}:`, err);
  }
}
