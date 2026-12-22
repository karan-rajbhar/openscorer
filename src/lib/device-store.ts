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
 *
 * Nor does it keep anyone waiting. IndexedDB can stop answering (an iPhone
 * back from the background, a phone short of space): opening it and every
 * read and write are given a few seconds, and after one that got no answer
 * the store reads as not there for a while (`COOL_OFF_MS`), so the next
 * calls come back at once instead of each waiting its turn.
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

const DB_NAME = "openscorer-device";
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

/** How long opening the database may take before the copies are done without. */
export const OPEN_TIMEOUT_MS = 3000;
/** How long a read or a write may take. */
export const OP_TIMEOUT_MS = 3000;
/** After no answer, how long the store is left alone before it is tried again. */
export const COOL_OFF_MS = 60_000;

/** The IndexedDB that did not answer, and until when it is left alone. */
let resting: { factory: IDBFactory; until: number } | null = null;

/** No answer from this IndexedDB: left alone for a while, opened afresh after. */
function rest(idb: IDBFactory): void {
  resting = { factory: idb, until: Date.now() + COOL_OFF_MS };
  if (opened?.factory === idb) opened = null;
}

class NoAnswer extends Error {
  constructor(what: string) {
    super(`${what} got no answer`);
    this.name = "NoAnswer";
  }
}

/** `work`, given up (a `NoAnswer`) when it has not settled within `ms`. */
function within<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new NoAnswer(what)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** This page's IndexedDB; null when there is none (or reading it throws). */
function factory(): IDBFactory | null {
  try {
    return typeof indexedDB === "undefined" ? null : (indexedDB ?? null);
  } catch {
    return null;
  }
}

/**
 * The database, opened once per IndexedDB (tests swap it). Null, or a
 * rejected promise, when it cannot be had: no IndexedDB (Firefox with site
 * data blocked, older private windows), an open that throws, or one that
 * has not answered within {@link OPEN_TIMEOUT_MS}. Never throws.
 */
function database(): Promise<IDBPDatabase<DeviceDb>> | null {
  const idb = factory();
  if (!idb) return null;
  if (resting?.factory === idb) {
    if (Date.now() < resting.until) return null;
    resting = null;
  }
  if (opened?.factory === idb) return opened.db;
  let db: Promise<IDBPDatabase<DeviceDb>>;
  try {
    const opening = openDB<DeviceDb>(DB_NAME, 1, {
      upgrade(d) {
        const store = d.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("savedAt", "savedAt");
      },
      // A newer version opened in another tab: let it upgrade.
      blocking() {
        void opening.then((d) => d.close());
        if (opened?.db === db) opened = null;
      },
      // Closed by the browser (site data cleared, a storage error): opened
      // again on the next call.
      terminated() {
        if (opened?.db === db) opened = null;
      },
    });
    db = within(opening, OPEN_TIMEOUT_MS, "opening the device store");
    // One that opens after it was given up is closed, not left open.
    db.catch(() => void opening.then((d) => d.close()).catch(() => undefined));
  } catch {
    return null;
  }
  const entry = { factory: idb, db };
  opened = entry;
  // Not open: left alone for a while, then tried again.
  db.catch(() => {
    if (opened === entry) opened = null;
    rest(idb);
  });
  return db;
}

/**
 * A read or a write on the open database, given {@link OP_TIMEOUT_MS}. One
 * that gets no answer has the store left alone for a while; one that fails
 * in a way that is not the storage being full (a connection the browser
 * dropped without saying) has it opened afresh by the next call.
 */
async function withDb<T>(
  what: string,
  work: (db: IDBPDatabase<DeviceDb>) => Promise<T>,
): Promise<T | null> {
  const idb = factory();
  const db = await database();
  if (!db || !idb) return null;
  try {
    return await within(work(db), OP_TIMEOUT_MS, what);
  } catch (err) {
    if (err instanceof NoAnswer) {
      // It stopped answering: left alone for a while.
      rest(idb);
      try {
        db.close();
      } catch {
        // Closed already.
      }
    } else if (!maybeFull(err) && opened?.factory === idb) {
      // A connection the browser dropped: opened afresh by the next call.
      opened = null;
    }
    throw err;
  }
}

/**
 * Whether a write may have failed for want of space: the browser said so,
 * or aborted it without a reason (a full storage found only as the write
 * was committed shows as a bare `AbortError` on some phones).
 */
function maybeFull(error: unknown): boolean {
  return (
    isQuotaError(error) ||
    (error as { name?: unknown } | null)?.name === "AbortError"
  );
}

/** Whether the device store can be used on this page (else the copies stay in localStorage). */
export async function deviceStoreReady(): Promise<boolean> {
  try {
    return Boolean(await database());
  } catch {
    return false;
  }
}

/**
 * Matches with actions queued on this device (`~/lib/offline-queue` keys,
 * read here directly: that module imports this one). Their copies are
 * what reopening them without signal needs, so making room never takes
 * them.
 */
export function queuedMatchIds(): Set<string> {
  const ids = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? "";
      const prefix = ["cric_pending_actions_", "cric_pending_balls_"].find((p) =>
        key.startsWith(p),
      );
      const value = prefix ? localStorage.getItem(key) : null;
      if (prefix && value && value !== "[]") ids.add(key.slice(prefix.length));
    }
  } catch {
    // No localStorage: nothing queued there.
  }
  return ids;
}

const keyOf = (kind: CopyKind, matchId: string) => `${kind}:${matchId}`;

function matchIdOf(key: string): string | null {
  const at = key.indexOf(":");
  return at > 0 ? key.slice(at + 1) : null;
}

/**
 * Writes `record`; with `onlyIfNewer`, not over a copy saved since (it
 * counts as written: a copy at least as new is there).
 */
async function writeRecord(
  db: IDBPDatabase<DeviceDb>,
  record: CopyRecord,
  onlyIfNewer: boolean,
): Promise<true> {
  const tx = db.transaction(STORE, "readwrite");
  const existing = onlyIfNewer ? await tx.store.get(record.key) : undefined;
  const writes: Array<Promise<unknown>> = [tx.done];
  if (!existing || existing.savedAt < record.savedAt) writes.push(tx.store.put(record));
  // Sooner on its way (a page closing right after keeps more).
  tx.commit?.();
  await Promise.all(writes);
  return true;
}

/**
 * Saves a copy (as JSON). On a full storage, other matches' copies make
 * room (never those of the match itself or of matches with queued
 * actions) and it is tried once more, not over a copy saved meanwhile.
 * False when it was not saved. Never throws.
 */
export async function putCopy(
  kind: CopyKind,
  matchId: string,
  value: unknown,
  savedAt = Date.now(),
  { onlyIfNewer = false }: { onlyIfNewer?: boolean } = {},
): Promise<boolean> {
  let record: CopyRecord;
  try {
    record = { key: keyOf(kind, matchId), kind, matchId, savedAt, json: JSON.stringify(value) };
  } catch {
    return false;
  }
  const write = (newerOnly: boolean) =>
    withDb("saving a match copy", (db) => writeRecord(db, record, newerOnly)).then(
      (done) => done !== null,
    );
  try {
    return await write(onlyIfNewer);
  } catch (err) {
    if (!maybeFull(err)) return false;
  }
  try {
    await pruneCopies(new Set([matchId, ...queuedMatchIds()]), { all: true });
    return await write(true);
  } catch (err) {
    if (maybeFull(err)) reportStorageFull("match copies", err);
    return false;
  }
}

/** A copy saved within `maxAgeMs` (default a day); null when none. */
export async function getCopy<T>(
  kind: CopyKind,
  matchId: string,
  maxAgeMs = COPY_MAX_AGE_MS,
): Promise<T | null> {
  return (await getDatedCopy<T>(kind, matchId, maxAgeMs))?.value ?? null;
}

/** {@link getCopy}'s copy with when it was saved. */
export async function getDatedCopy<T>(
  kind: CopyKind,
  matchId: string,
  maxAgeMs = COPY_MAX_AGE_MS,
): Promise<{ value: T; savedAt: number } | null> {
  try {
    const record = await withDb("reading a match copy", (db) =>
      db.get(STORE, keyOf(kind, matchId)),
    );
    if (!record || Date.now() - record.savedAt > maxAgeMs) return null;
    return { value: JSON.parse(record.json) as T, savedAt: record.savedAt };
  } catch {
    return null;
  }
}

export async function deleteCopy(kind: CopyKind, matchId: string): Promise<void> {
  try {
    await withDb("removing a match copy", (db) =>
      db.delete(STORE, keyOf(kind, matchId)),
    );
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
  try {
    const removed = await withDb("making room in the device store", async (db) => {
      const tx = db.transaction(STORE, "readwrite");
      const byMatch = await copiesByMatch(tx, keep, options.undoOnly === true);
      const kept = options.all
        ? new Set<string>()
        : recentMatches(byMatch, options.now ?? Date.now());
      const doomed = [...byMatch]
        .filter(([id]) => !kept.has(id))
        .flatMap(([, e]) => e.keys);
      await Promise.all([...doomed.map((k) => tx.store.delete(k)), tx.done]);
      return doomed.length;
    });
    return removed ?? 0;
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

/** A site gets about this many characters of localStorage (Chrome, Safari). */
const LOCAL_STORAGE_CHARS = 5_000_000;
/** Past this share of it, the server log is told what fills it. */
const FILLING_SHARE = 0.6;

/**
 * Tells the server log, once per page, when localStorage is filling up and
 * what with (characters by kind of key), while there is still room: on 12
 * Dec it was found full only after a scorer's picks had stopped being
 * kept. Only the send queue and small flags belong there now, so this
 * much of it means something is wrong before anyone has to notice.
 */
export function reportStorageFilling(): void {
  if (typeof window === "undefined" || reported.has("filling")) return;
  try {
    const byKind = new Map<string, number>();
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? "";
      const size = key.length + (localStorage.getItem(key)?.length ?? 0);
      total += size;
      // "cric_pending_actions_<match>" counts under "cric_pending_actions".
      const kind = key.replace(/[_:-]?[0-9a-f]{8}-[0-9a-f-]{20,}.*$/i, "").slice(0, 40);
      byKind.set(kind, (byKind.get(kind) ?? 0) + size);
    }
    if (total < LOCAL_STORAGE_CHARS * FILLING_SHARE) return;
    reported.add("filling");
    const largest = [...byKind]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([kind, size]) => `${kind} ${size}`)
      .join(", ");
    reportClientError({
      kind: "error",
      message: `Storage filling: localStorage holds ${total} chars (${largest})`,
    });
  } catch {
    // No localStorage: nothing to fill.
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
  const sendWithEstimate = () => {
    const estimate = navigator.storage?.estimate?.();
    if (!estimate) return send();
    void estimate.then(
      (e) => send(e.usage, e.quota),
      () => send(),
    );
  };
  // Without signal a report goes nowhere (sendBeacon still says yes): sent
  // once the phone is back online.
  if (navigator.onLine === false) {
    window.addEventListener("online", sendWithEstimate, { once: true });
  } else {
    sendWithEstimate();
  }
}
