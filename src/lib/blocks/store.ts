/**
 * Whom each person blocked: one server-only document for each who blocked
 * anybody, `blocks/{uid}` = { user_id, ids, updated_at }, the first blocked
 * first. Nobody but its owner is told of it: rules deny every client, and
 * what is refused because of it says {@link CANNOT_BE_ADDED}, never why.
 *
 * Asked only where a person is added to something or named for it. A squad as
 * it is, and all that is scored with it, never asks.
 */

import type { DataSource } from "~/lib/firebase/datasource";
import { DbQueryError } from "~/lib/firebase/query-builder";
import { runScoringTransaction, type ScoringTx } from "~/lib/firebase/scoring/tx";

export const BLOCKS = "blocks";
export const MAX_BLOCKS = 500;

/** Said to whoever they blocked, by every place that would have added them. */
export const CANNOT_BE_ADDED = "This player cannot be added.";

/** A data source, or a transaction on one. */
type Reader = Pick<DataSource, "getById">;

export class BlockLimitError extends Error {
  constructor() {
    super(`You can block up to ${MAX_BLOCKS} people`);
    this.name = "BlockLimitError";
  }
}

/** 1 read. */
export async function readBlocks(ds: Reader, uid: string): Promise<string[]> {
  const ids = (await ds.getById(BLOCKS, uid))?.ids;
  return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
}

/** Whether `who` blocked `whom` (1 read). */
export const hasBlocked = async (ds: Reader, who: string, whom: string): Promise<boolean> =>
  (await readBlocks(ds, who)).includes(whom);

/** `by` adds or names `whom`: refused when they blocked them (1 read, none for oneself). */
export async function assertMayAdd(ds: Reader, by: string, whom: string): Promise<void> {
  if (by !== whom && (await hasBlocked(ds, whom, by))) throw new DbQueryError(CANNOT_BE_ADDED, "42501");
}

/** Everybody who blocked `uid`: 1 read when nobody did, for as many as are asked about. */
export async function blockersOf(ds: DataSource, uid: string): Promise<Set<string>> {
  const docs = await ds.query(BLOCKS, [{ field: "ids", op: "array-contains", value: uid }]);
  return new Set(docs.map((d) => d.id));
}

function keep(t: ScoringTx, uid: string, ids: string[]): void {
  if (ids.length) t.put(BLOCKS, uid, { user_id: uid, ids, updated_at: new Date().toISOString() });
  else t.delete(BLOCKS, uid);
}

/** Blocks somebody, or no longer; whom they block then. In a transaction, so two taps cannot lose one. */
export async function setBlock(ds: DataSource, uid: string, id: string, blocked: boolean): Promise<string[]> {
  return runScoringTransaction({ ds }, async (t) => {
    const before = await readBlocks(t, uid);
    if (before.includes(id) === blocked) return before;
    const ids = blocked ? [...before, id] : before.filter((other) => other !== id);
    if (ids.length > MAX_BLOCKS) throw new BlockLimitError();
    keep(t, uid, ids);
    return ids;
  });
}

/** A player who is somebody else now (claimed, or two made one) stays blocked. 1 query, 1 write each. */
export async function renameInBlocks(ds: DataSource, from: string, to: string): Promise<void> {
  for (const uid of await blockersOf(ds, from)) {
    await runScoringTransaction({ ds }, async (t) => {
      const ids = (await readBlocks(t, uid)).map((id) => (id === from ? to : id));
      // Who blocked a player and turns out to be them blocks nobody by that.
      keep(t, uid, [...new Set(ids)].filter((id) => id !== uid));
    });
  }
}
