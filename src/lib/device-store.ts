/**
 * The scoring screen's copies of a match kept on this device (its display
 * cache, the server's last confirmed state, the undo history), in
 * IndexedDB.
 *
 * They were in localStorage, which a site gets about 5 million characters
 * of: every match scored on a phone left its copies there for good, until
 * on 12 Dec a scorer's storage was full and picks could no longer be
 * queued (they showed, and were never sent). IndexedDB gets a share of the
 * phone's disk instead (Chrome: up to 60% of it for one site), so the send
 * queue, which stays in localStorage (`~/lib/offline-queue`, read
 * synchronously everywhere), has that space to itself. Copies are still
 * pruned: older than a day, or past the few matches saved last.
 *
 * Every copy can be rebuilt from the server, so a failure here never stops
 * scoring: a write that fails is reported (`reportStorageFull`) and the
 * screen carries on; a read that fails reads as no copy. Values are stored
 * as JSON text, exactly as they were in localStorage (no structured-clone
 * surprises with what React state holds).
 */

import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
} from "idb";
import { reportClientError } from "~/lib/report-error";

export type CopyKind = "match" | "confirmed" | "undo";

interface CopyRecord {
  /** `${kind}:${matchId}` */
  key: string;
  kind: CopyKind;
  matchId: string;
  savedAt: number;
  /** The copy, as JSON. */
  json: string;
}

interface DeviceDb extends DBSchema {
  match_copies: {
    key: string;
    value: CopyRecord;
    indexes: { savedAt: number };
  };
}

const DB_NAME = "cricscore-device";
const STORE = "match_copies";

/** Copies older than this are not read (and are removed). */
export const COPY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Most other matches whose copies are kept: the ones saved last. */
export const MAX_KEPT_MATCHES = 3;

/**
 * Whether `error` is the browser refusing a write because the site's
 * storage is full.
 */
export function isQuotaError(error: unknown): boolean {
  const e = error as { name?: unknown; code?: unknown } | null;
  return (
    e?.name === "QuotaExceededError" ||
    e?.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    e?.code === 22 ||
    e?.code === 1014
  );
}

let opened: { factory: IDBFactory; db: Promise<IDBPDatabase<DeviceDb>> } | null =
  null;

/** The database, opened once per IndexedDB (tests swap it); null: none. */
function database(): Promise<IDBPDatabase<DeviceDb>> | null {
  if (typeof indexedDB === "undefined") return null;
  if (opened?.factory !== indexedDB) {
    const db = openDB<DeviceDb>(DB_NAME, 1, {
      upgrade(d) {
        const store = d.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("savedAt", "savedAt");
      },
      // A newer version opened in another tab: let it upgrade.
      blocking() {
        void db.then((d) => d.close());
        opened = null;
      },
    });
    const entry = { factory: indexedDB, db };
    opened = entry;
    // Not open (private mode, blocked): tried again on the next call.
    db.catch(() => {
      if (opened === entry) opened = null;
    });
  }
  return opened.db;
}

const keyOf = (kind: CopyKind, matchId: string) => `${kind}:${matchId}`;

function matchIdOf(key: string): string | null {
  const at = key.indexOf(":");
  return at > 0 ? key.slice(at + 1) : null;
}

/**
 * Saves a copy (as JSON). On a full storage, other matches' copies make
 * room and it is tried once more. False when it was not saved.
 */
export async function putCopy(
  kind: CopyKind,
  matchId: string,
  value: unknown,
  savedAt = Date.now(),
): Promise<boolean> {
  const db = database();
  if (!db) return false;
  let record: CopyRecord;
  try {
    record = { key: keyOf(kind, matchId), kind, matchId, savedAt, json: JSON.stringify(value) };
  } catch {
    return false;
  }
  try {
    await (await db).put(STORE, record);
    return true;
  } catch (err) {
    if (!isQuotaError(err)) return false;
  }
  try {
    await pruneCopies(new Set([matchId]), { all: true });
    await (await db).put(STORE, record);
    return true;
  } catch (err) {
    reportStorageFull("match copies", err);
    return false;
  }
}

/** A copy saved within `maxAgeMs` (default a day); null when none. */
export async function getCopy<T>(
  kind: CopyKind,
  matchId: string,
  maxAgeMs = COPY_MAX_AGE_MS,
): Promise<T | null> {
  const db = database();
  if (!db) return null;
  try {
    const record = await (await db).get(STORE, keyOf(kind, matchId));
    if (!record || Date.now() - record.savedAt > maxAgeMs) return null;
    return JSON.parse(record.json) as T;
  } catch {
    return null;
  }
}

export async function deleteCopy(kind: CopyKind, matchId: string): Promise<void> {
  const db = database();
  if (!db) return;
  try {
    await (await db).delete(STORE, keyOf(kind, matchId));
  } catch {
    // Gone or unreadable either way.
  }
}

export interface PruneOptions {
  /** Every other match's copies, however recent. */
  all?: boolean;
  /** Only undo histories (instant undo then waits for the server). */
  undoOnly?: boolean;
  now?: number;
}

/**
 * Removes the copies of matches other than those in `keep` (the match on
 * screen, matches with queued actions): older than a day, or past the
 * {@link MAX_KEPT_MATCHES} saved last; with `all`, however recent. Reads
 * only keys and dates, never the copies themselves. Returns how many went.
 */
export async function pruneCopies(
  keep: ReadonlySet<string>,
  options: PruneOptions = {},
): Promise<number> {
  const db = database();
  if (!db) return 0;
  try {
    const tx = (await db).transaction(STORE, "readwrite");
    const byMatch = await copiesByMatch(tx, keep, options.undoOnly === true);
    const kept = options.all
      ? new Set<string>()
      : recentMatches(byMatch, options.now ?? Date.now());
    const doomed = [...byMatch]
      .filter(([id]) => !kept.has(id))
      .flatMap(([, e]) => e.keys);
    await Promise.all([...doomed.map((k) => tx.store.delete(k)), tx.done]);
    return doomed.length;
  } catch {
    return 0;
  }
}

type CopiesByMatch = Map<string, { keys: string[]; savedAt: number }>;

/**
 * The copies of each match not in `keep` (`undoOnly`: undo histories
 * alone), with when the latest was saved: keys and dates only.
 */
async function copiesByMatch(
  tx: IDBPTransaction<DeviceDb, ["match_copies"], "readwrite">,
  keep: ReadonlySet<string>,
  undoOnly: boolean,
): Promise<CopiesByMatch> {
  const byMatch: CopiesByMatch = new Map();
  let cursor = await tx.store.index("savedAt").openKeyCursor();
  while (cursor) {
    const key = String(cursor.primaryKey);
    const matchId = matchIdOf(key);
    const wanted = !undoOnly || key.startsWith("undo:");
    if (matchId && wanted && !keep.has(matchId)) {
      const entry = byMatch.get(matchId) ?? { keys: [], savedAt: 0 };
      entry.keys.push(key);
      entry.savedAt = Math.max(entry.savedAt, Number(cursor.key));
      byMatch.set(matchId, entry);
    }
    cursor = await cursor.continue();
  }
  return byMatch;
}

/** The matches saved within a day, at most {@link MAX_KEPT_MATCHES}, latest first. */
function recentMatches(byMatch: CopiesByMatch, now: number): Set<string> {
  return new Set(
    [...byMatch]
      .filter(([, e]) => now - e.savedAt <= COPY_MAX_AGE_MS)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, MAX_KEPT_MATCHES)
      .map(([id]) => id),
  );
}

/**
 * Asks the browser to keep this site's storage when the phone runs low on
 * space (it may otherwise clear it without asking). Chrome decides on its
 * own, without a prompt (an installed app usually gets it); once per page.
 */
let persistAsked = false;
export function requestPersistentStorage(): void {
  if (persistAsked || typeof navigator === "undefined") return;
  persistAsked = true;
  const storage = navigator.storage;
  if (!storage?.persisted || !storage.persist) return;
  void storage
    .persisted()
    .then((already) => (already ? true : storage.persist()))
    .catch(() => false);
}

/** Characters this site keeps in localStorage (keys and values). */
function localStorageChars(): number | null {
  try {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? "";
      total += key.length + (localStorage.getItem(key)?.length ?? 0);
    }
    return total;
  } catch {
    return null;
  }
}

const reported = new Set<string>();

/**
 * Tells the server log that this device's storage refused a write even
 * after making room (once per page and `what`), with how full it is: on
 * 12 Dec a full phone was only found because its scorer said so.
 */
export function reportStorageFull(what: string, error: unknown): void {
  if (typeof window === "undefined" || reported.has(what)) return;
  reported.add(what);
  const name = (error as { name?: unknown } | null)?.name;
  const local = localStorageChars();
  const send = (usage?: number, quota?: number) =>
    reportClientError({
      kind: "error",
      message:
        `Storage full: ${what} not saved on this device (${String(name ?? "error")}; ` +
        `localStorage ${local ?? "?"} chars` +
        (quota ? `; site storage ${Math.round((usage ?? 0) / 1024)} of ${Math.round(quota / 1024)} KB` : "") +
        ")",
    });
  const estimate = navigator.storage?.estimate?.();
  if (!estimate) return send();
  void estimate.then(
    (e) => send(e.usage, e.quota),
    () => send(),
  );
}
