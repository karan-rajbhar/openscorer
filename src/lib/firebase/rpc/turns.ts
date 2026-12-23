/**
 * One request at a time for the same thing. On a weak signal a second tap
 * arrives while the first is still being served: both look, find nothing
 * and make it. `turns/{what}` (server only) says that somebody is at it and
 * until when that counts, as a server can stop half way; it goes when they
 * are done. Actions take theirs with `inTurn` (`~/lib/made-once`).
 */

import type { DataSource } from "../datasource";
import { runScoringTransaction, type TxContext } from "../scoring/tx";

export const TURNS = "turns";

/** Several times what the slowest takes: 190 matches, one after the other. */
const COUNTS_FOR_MS = 60_000;

/** Whether it is this request's turn now; if not, somebody else is at it. */
export function takeTurn(ctx: TxContext, what: string): Promise<boolean> {
  return runScoringTransaction(ctx, async (t) => {
    const turn = await t.doc<{ until: number }>(TURNS, what);
    if (turn && turn.until > Date.now()) return false;
    t.put(TURNS, what, { until: Date.now() + COUNTS_FOR_MS });
    return true;
  });
}

export const endTurn = (ds: DataSource, what: string): Promise<void> =>
  ds.delete(TURNS, what);
