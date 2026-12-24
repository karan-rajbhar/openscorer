/**
 * `~/lib/device-store` for the app: the copies the scoring screen reopens
 * from without signal (the match, its confirmed state, the undo history), in
 * SQLite. Written in the background, so a tap never waits for a whole match
 * to be saved. The queue of balls not sent yet is small and stays in
 * `localStorage` (SQLite too, but written before the tap is over): losing a
 * copy costs a wait for signal, losing the queue would cost the ball.
 */

import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { reportClientError } from "~/lib/report-error";

export type CopyKind = "match" | "confirmed" | "undo";

export const COPY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const MAX_KEPT_MATCHES = 3;

/** The phone itself is full (SQLite's own words). */
export function isQuotaError(error: unknown): boolean {
  return /database or disk is full|SQLITE_FULL/i.test(String(error));
}

let opening: Promise<SQLiteDatabase> | null = null;

function database(): Promise<SQLiteDatabase> {
  opening ??= openDatabaseAsync("match-copies.db").then(async (db) => {
    await db.execAsync(
      `PRAGMA journal_mode = WAL;
       CREATE TABLE IF NOT EXISTS copies (
         kind TEXT NOT NULL, match_id TEXT NOT NULL,
         saved_at INTEGER NOT NULL, json TEXT NOT NULL,
         PRIMARY KEY (kind, match_id)
       );`,
    );
    return db;
  });
  // Not open: tried afresh by the next call.
  opening.catch(() => (opening = null));
  return opening;
}

export async function deviceStoreReady(): Promise<boolean> {
  return database().then(
    () => true,
    () => false,
  );
}

const turns = new Map<string, Promise<unknown>>();

/**
 * What is done with one copy, in the order it was asked for. SQLite runs its
 * calls side by side: of two copies saved right after one another the older
 * one landed last now and then, and the match, opened again without a signal,
 * was a ball behind.
 */
function inTurn<T>(kind: CopyKind, matchId: string, work: () => Promise<T>): Promise<T> {
  const key = `${kind} ${matchId}`;
  const mine = (turns.get(key) ?? Promise.resolve()).then(work);
  turns.set(key, mine.catch(() => undefined));
  return mine;
}

/** Matches with actions waiting to be sent: their copies always stay. */
export function queuedMatchIds(): Set<string> {
  const ids = new Set<string>();
  const prefix = "cric_pending_actions_";
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i) ?? "";
    const value = key.startsWith(prefix) ? localStorage.getItem(key) : null;
    if (value && value !== "[]") ids.add(key.slice(prefix.length));
  }
  return ids;
}

export function putCopy(
  kind: CopyKind,
  matchId: string,
  value: unknown,
  savedAt = Date.now(),
  { onlyIfNewer = false }: { onlyIfNewer?: boolean } = {},
): Promise<boolean> {
  return inTurn(kind, matchId, async () => {
    try {
      const db = await database();
      await db.runAsync(
        `INSERT INTO copies (kind, match_id, saved_at, json) VALUES (?, ?, ?, ?)
         ON CONFLICT (kind, match_id) DO UPDATE
         SET saved_at = excluded.saved_at, json = excluded.json
         ${onlyIfNewer ? "WHERE copies.saved_at < excluded.saved_at" : ""}`,
        [kind, matchId, savedAt, JSON.stringify(value)],
      );
      return true;
    } catch (err) {
      if (isQuotaError(err)) reportStorageFull("match copies", err);
      return false;
    }
  });
}

export function getDatedCopy<T>(
  kind: CopyKind,
  matchId: string,
  maxAgeMs = COPY_MAX_AGE_MS,
): Promise<{ value: T; savedAt: number } | null> {
  return inTurn(kind, matchId, async () => {
    try {
      const db = await database();
      const row = await db.getFirstAsync<{ saved_at: number; json: string }>(
        "SELECT saved_at, json FROM copies WHERE kind = ? AND match_id = ?",
        [kind, matchId],
      );
      if (!row || Date.now() - row.saved_at > maxAgeMs) return null;
      return { value: JSON.parse(row.json) as T, savedAt: row.saved_at };
    } catch {
      return null;
    }
  });
}

export async function getCopy<T>(
  kind: CopyKind,
  matchId: string,
  maxAgeMs = COPY_MAX_AGE_MS,
): Promise<T | null> {
  return (await getDatedCopy<T>(kind, matchId, maxAgeMs))?.value ?? null;
}

export function deleteCopy(kind: CopyKind, matchId: string): Promise<void> {
  return inTurn(kind, matchId, async () => {
    try {
      const db = await database();
      await db.runAsync("DELETE FROM copies WHERE kind = ? AND match_id = ?", [kind, matchId]);
    } catch {
      // Gone or unreadable either way.
    }
  });
}

export interface PruneOptions {
  all?: boolean;
  undoOnly?: boolean;
  now?: number;
}

/** Removes the copies of matches no longer needed; how many went. */
export async function pruneCopies(
  keep: ReadonlySet<string>,
  { all = false, undoOnly = false, now = Date.now() }: PruneOptions = {},
): Promise<number> {
  try {
    const db = await database();
    const rows = await db.getAllAsync<{ match_id: string; saved_at: number }>(
      `SELECT match_id, MAX(saved_at) AS saved_at FROM copies
       ${undoOnly ? "WHERE kind = 'undo'" : ""}
       GROUP BY match_id ORDER BY saved_at DESC`,
    );
    const others = rows.filter((r) => !keep.has(r.match_id));
    const recent = all
      ? []
      : others.filter((r) => now - r.saved_at <= COPY_MAX_AGE_MS).slice(0, MAX_KEPT_MATCHES);
    const doomed = others.filter((r) => !recent.includes(r));
    let gone = 0;
    for (const { match_id } of doomed) {
      const { changes } = await db.runAsync(
        `DELETE FROM copies WHERE match_id = ? ${undoOnly ? "AND kind = 'undo'" : ""}`,
        [match_id],
      );
      gone += changes;
    }
    return gone;
  } catch {
    return 0;
  }
}

/** Only a browser clears what an app has saved. */
export const requestPersistentStorage = (): void => undefined;
/** Only a browser gives a site so little room. */
export const reportStorageFilling = (): void => undefined;

export function reportStorageFull(what: string, error: unknown): void {
  reportClientError({ kind: "error", message: `Phone full: ${what} not saved (${String(error).slice(0, 120)})` });
}
