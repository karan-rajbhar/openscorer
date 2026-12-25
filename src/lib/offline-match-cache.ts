import {
  COPY_MAX_AGE_MS,
  deleteCopy,
  deviceStoreReady,
  getDatedCopy,
  isQuotaError,
  MAX_KEPT_MATCHES,
  pruneCopies,
  putCopy,
  queuedMatchIds,
  type CopyKind,
} from '~/lib/device-store';
import type { Match, TeamPlayer } from '~/lib/match-types';

export { isQuotaError, MAX_KEPT_MATCHES };

/*
 * The scoring screen's copies of a match (display cache, confirmed state,
 * undo history) live in IndexedDB (`~/lib/device-store`): on 12 Dec a
 * phone's localStorage was full of them and the send queue could no longer
 * be written there. Copies still found in localStorage (saved before) are
 * moved or removed by `moveLegacyCopies` when the scoring screen opens.
 */

export interface CachedMatchData {
  match: Match;
  battingTeamPlayers: TeamPlayer[];
  bowlingTeamPlayers: TeamPlayer[];
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  lastOverBowlerId: string | null;
  /** Labels of the current over's balls, for the "this over" strip. */
  lastBalls?: string[];
  /** Deliveries of the current over so far (`max_balls_per_over`). */
  deliveriesInOver?: number;
  cachedAt: number; // Date.now()
}

const CACHE_KEY_PREFIX = 'cric_match_cache_';
const CACHE_EXPIRY_MS = COPY_MAX_AGE_MS;

function getStorageKey(matchId: string): string {
  return `${CACHE_KEY_PREFIX}${matchId}`;
}

function isLocalStorageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * Cache match data for offline use (written in the background; a failure
 * only means the screen cannot reopen from it without signal).
 */
export function cacheMatchData(matchId: string, data: Omit<CachedMatchData, 'cachedAt'>): void {
  const cachedAt = Date.now();
  void saveCopy('match', matchId, { ...data, cachedAt }, cachedAt);
}

/** The cached match data, or null if not found or older than a day. */
export function getCachedMatchData(matchId: string): Promise<CachedMatchData | null> {
  return readCopy<CachedMatchData>('match', matchId);
}

/** Clear cached data for a match (e.g., when match completes). */
export async function clearMatchCache(matchId: string): Promise<void> {
  try {
    window.localStorage.removeItem(getStorageKey(matchId));
  } catch {
    // No localStorage: nothing there.
  }
  await deleteCopy('match', matchId);
}

/** Whether unexpired cached data exists for a match. */
export async function hasMatchCache(matchId: string): Promise<boolean> {
  return (await getCachedMatchData(matchId)) !== null;
}

const SCORER_KEY_PREFIX = 'cric_scorer_';
const LAST_SCORED_KEY = 'cric_last_scored';

/**
 * Remember that this user may score this match, so the scoring screen can
 * open offline (the permission check needs the network). The server still
 * checks every queued action when it syncs. It is the last one they made or
 * scored here too ({@link lastScored}).
 */
export function rememberScorer(matchId: string, userId: string): void {
  if (!isLocalStorageAvailable()) return;
  try {
    window.localStorage.setItem(`${SCORER_KEY_PREFIX}${matchId}`, userId);
    window.localStorage.setItem(LAST_SCORED_KEY, JSON.stringify({ matchId, userId }));
  } catch {
    // Storage full or blocked: offline access is then unavailable.
  }
}

/** The match this user made or scored last on this device: New match goes on from it. */
export function lastScored(userId: string): string | null {
  try {
    const last = JSON.parse(window.localStorage.getItem(LAST_SCORED_KEY) ?? '{}') as { matchId?: string; userId?: string };
    return (last.userId === userId && last.matchId) || null;
  } catch {
    return null;
  }
}

export function forgetScorer(matchId: string): void {
  if (!isLocalStorageAvailable()) return;
  try {
    const user = window.localStorage.getItem(`${SCORER_KEY_PREFIX}${matchId}`);
    if (user && lastScored(user) === matchId) window.localStorage.removeItem(LAST_SCORED_KEY);
    window.localStorage.removeItem(`${SCORER_KEY_PREFIX}${matchId}`);
  } catch {
    // Ignore.
  }
}

/** Whether this user was confirmed as a scorer of this match on this device. */
export function wasScorer(matchId: string, userId: string | null | undefined): boolean {
  if (!userId || !isLocalStorageAvailable()) return false;
  try {
    return window.localStorage.getItem(`${SCORER_KEY_PREFIX}${matchId}`) === userId;
  } catch {
    return false;
  }
}

const CONFIRMED_KEY_PREFIX = 'cric_confirmed_state_';

/**
 * The server's last confirmed scoring state and the stored documents behind
 * it (instant scoring's base), kept on the device so that a screen opened
 * offline predicts from it as it does online. Its own copy: the display
 * cache above is rewritten on every render without it.
 */
export function cacheConfirmedState<S>(matchId: string, state: S): void {
  void saveCopy('confirmed', matchId, state, Date.now());
}

/**
 * {@link cacheConfirmedState}'s state, unless missing, older than a day, or
 * from before the queue was sent without the scoring screen
 * ({@link noteSentElsewhere}).
 */
export function getConfirmedState<S>(matchId: string): Promise<S | null> {
  return readCopy<S>('confirmed', matchId, COPY_MAX_AGE_MS, sentElsewhereAt()[matchId]);
}

const SENT_ELSEWHERE_KEY = 'cric_sent_elsewhere';

/** When each match's queue was last sent without its screen, by match. */
function sentElsewhereAt(): Record<string, number> {
  try {
    const kept = JSON.parse(window.localStorage.getItem(SENT_ELSEWHERE_KEY) ?? '{}') as unknown;
    return kept && typeof kept === 'object' ? (kept as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * The server has applied queued actions of a match whose scoring screen is
 * not open (the phone app sends in the background: `mobile/src/sending`).
 * They are about to leave the queue, so the confirmed state kept until now
 * plus the queue is no longer the score: opened without signal, the screen
 * would show the match without those balls. Written before they leave, and
 * at once, so that it holds however the app ends.
 */
export function noteSentElsewhere(matchId: string, now: number = Date.now()): void {
  // One from more than a day ago has no copy left to speak of.
  const recent = Object.entries(sentElsewhereAt()).filter(([, at]) => now - at <= COPY_MAX_AGE_MS);
  try {
    window.localStorage.setItem(
      SENT_ELSEWHERE_KEY,
      JSON.stringify({ ...Object.fromEntries(recent), [matchId]: now }),
    );
  } catch {
    // Storage full: the copy itself goes instead.
    void deleteCopy('confirmed', matchId);
  }
}

/** Saves a match's instant-undo history (`useScoring`). */
export function saveUndoHistory(matchId: string, history: unknown): void {
  void saveCopy('undo', matchId, history, Date.now());
}

/**
 * {@link saveUndoHistory}'s history, however old (a match carried on the
 * next day keeps it; each entry is checked against the ball log anyway).
 */
export function loadUndoHistory(matchId: string): Promise<unknown> {
  return readCopy<unknown>('undo', matchId, Infinity);
}

/**
 * Saves a copy in the device store or, on a page that cannot use it (no
 * IndexedDB: Firefox with site data blocked, older private windows), in
 * localStorage as before, in the same format (`offline.html` reads the
 * match's title from it). Never throws.
 */
async function saveCopy(
  kind: CopyKind,
  matchId: string,
  value: unknown,
  savedAt: number,
): Promise<void> {
  if (await deviceStoreReady()) {
    await putCopy(kind, matchId, value, savedAt);
    return;
  }
  const write = () =>
    window.localStorage.setItem(legacyKey(kind, matchId), JSON.stringify(legacyValue(kind, value, savedAt)));
  try {
    write();
  } catch (err) {
    if (!isQuotaError(err)) return;
    // Full: other matches' copies here make room, and it is tried once
    // more. Still full or blocked: the screen reads the server again.
    try {
      // Never those of a match with actions still to send.
      const keep = new Set([matchId, ...queuedMatchIds()]);
      if (pruneScorerData(keep, { all: true }) > 0) write();
    } catch {
      // Not kept.
    }
  }
}

/**
 * {@link saveCopy}'s copy, the newer of the device store's and
 * localStorage's; null when none. Both are looked at: a copy is in
 * localStorage when it was saved while the device store did not answer, or
 * before copies moved out of it and not moved yet (`moveLegacyCopies` runs
 * in the background).
 */
async function readCopy<T>(
  kind: CopyKind,
  matchId: string,
  maxAgeMs = COPY_MAX_AGE_MS,
  /** Never one saved before this (ms since the epoch). */
  since = 0,
): Promise<T | null> {
  const stored = (await deviceStoreReady())
    ? await getDatedCopy<T>(kind, matchId, maxAgeMs)
    : null;
  let local: { value: unknown; savedAt: number } | null = null;
  try {
    // One without a date (saved before copies had one) is as old as can
    // be: read when it is all there is, never ahead of a dated copy.
    local = legacyCopy(kind, window.localStorage.getItem(legacyKey(kind, matchId)) ?? '', 0);
    if (local && Date.now() - local.savedAt > maxAgeMs) local = null;
  } catch {
    local = null;
  }
  if (local && local.savedAt < since) local = null;
  if (local && (!stored || local.savedAt > stored.savedAt)) return local.value as T;
  return stored && stored.savedAt >= since ? stored.value : null;
}

/**
 * Removes the device's copies of other matches (older than a day, or past
 * the few saved last), never those in `keep` (`pruneCopies`).
 */
export function pruneDeviceCopies(keep: ReadonlySet<string>): Promise<number> {
  return pruneCopies(keep);
}

/** Instant-undo history of a match (`useScoring`). */
export const UNDO_KEY_PREFIX = 'cric_undo_history_';

/**
 * The scoring screen's copies of a match (display cache, confirmed state,
 * undo history), by key prefix. Rebuilt from the server whenever needed;
 * never the queued or not-saved actions, which only this device has.
 */
const MATCH_COPY_PREFIXES = [CACHE_KEY_PREFIX, CONFIRMED_KEY_PREFIX, UNDO_KEY_PREFIX];

/**
 * When a copy was saved (`cachedAt`, or the undo history's `savedAt`).
 * Read from the end or the start, where each copy writes it, before parsing
 * the whole copy: a full phone holds megabytes of them.
 */
function savedAtOf(raw: string | null): number {
  if (!raw) return 0;
  const at =
    /"cachedAt":(\d+)\}$/.exec(raw.slice(-40)) ??
    /^\{"v":1,"savedAt":(\d+)[,}]/.exec(raw.slice(0, 40));
  if (at) return Number(at[1]);
  try {
    const v = JSON.parse(raw) as { cachedAt?: unknown; savedAt?: unknown };
    if (typeof v.cachedAt === 'number') return v.cachedAt;
    if (typeof v.savedAt === 'number') return v.savedAt;
  } catch {
    // Unreadable: as old as can be.
  }
  return 0;
}

/**
 * Removes the scoring screen's copies of matches other than those in
 * `keep` (the match on screen, matches with queued actions), and returns
 * how many entries went.
 *
 * Every match scored on a phone left its copies behind for good (undo
 * history alone holds several full screen states), until the site's
 * storage was full: the queue could then no longer be written, and a
 * scorer's picks showed but were never sent (12 Dec). So copies older than
 * a day go (they are not read past {@link CACHE_EXPIRY_MS} anyway), and
 * only the {@link MAX_KEPT_MATCHES} matches saved last keep theirs.
 * `all`: every other match's copies, however recent (storage is full).
 */
export function pruneScorerData(
  keep: ReadonlySet<string>,
  options: PruneOptions = {},
): number {
  if (!isLocalStorageAvailable()) return 0;
  try {
    const storage = window.localStorage;
    const byMatch = copiesByMatch(storage, keep, options);
    const kept = options.all
      ? new Set<string>()
      : recentMatches(byMatch, options.now ?? Date.now());
    let removed = 0;
    for (const [matchId, entry] of byMatch) {
      if (kept.has(matchId)) continue;
      for (const key of entry.keys) storage.removeItem(key);
      removed += entry.keys.length;
    }
    return removed;
  } catch {
    return 0;
  }
}

interface PruneOptions {
  /** Every other match's copies, however recent (storage is full). */
  all?: boolean;
  /** Only undo histories (undo then goes by the documents). */
  undoOnly?: boolean;
  now?: number;
}

type MatchCopies = Map<string, { keys: string[]; savedAt: number }>;

/** The copies of each match not in `keep` (unless `all`, with when they were saved). */
function copiesByMatch(
  storage: Storage,
  keep: ReadonlySet<string>,
  { all, undoOnly }: PruneOptions,
): MatchCopies {
  const prefixes = undoOnly ? [UNDO_KEY_PREFIX] : MATCH_COPY_PREFIXES;
  const dated = !all;
  const byMatch: MatchCopies = new Map();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i) ?? '';
    const prefix = prefixes.find((p) => key.startsWith(p));
    const matchId = prefix ? key.slice(prefix.length) : null;
    if (!matchId || keep.has(matchId)) continue;
    const entry = byMatch.get(matchId) ?? { keys: [], savedAt: 0 };
    entry.keys.push(key);
    if (dated) entry.savedAt = Math.max(entry.savedAt, savedAtOf(storage.getItem(key)));
    byMatch.set(matchId, entry);
  }
  return byMatch;
}

/** The matches saved within a day, at most {@link MAX_KEPT_MATCHES}, latest first. */
function recentMatches(byMatch: MatchCopies, now: number): Set<string> {
  return new Set(
    [...byMatch]
      .filter(([, e]) => now - e.savedAt <= CACHE_EXPIRY_MS)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, MAX_KEPT_MATCHES)
      .map(([id]) => id),
  );
}

/** What this device keeps of the matches its user scored, by key prefix. */
const SCORER_DATA_PREFIXES = [
  CACHE_KEY_PREFIX,
  CONFIRMED_KEY_PREFIX,
  SCORER_KEY_PREFIX,
  LAST_SCORED_KEY,
  UNDO_KEY_PREFIX,
];

/**
 * On sign-out: forget the scored matches this device kept (display cache,
 * confirmed state, scorer flag, undo history), except those in
 * `keepMatchIds`: matches whose queued actions still need them to be sent.
 */
export async function clearScorerData(
  keepMatchIds: ReadonlySet<string>,
): Promise<void> {
  clearLocalScorerData(keepMatchIds);
  // Never throws: sign-out goes on whatever the device store does.
  await pruneCopies(keepMatchIds, { all: true });
}

function clearLocalScorerData(keepMatchIds: ReadonlySet<string>): void {
  if (!isLocalStorageAvailable()) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key) keys.push(key);
    }
    for (const key of keys) {
      const prefix = SCORER_DATA_PREFIXES.find((p) => key.startsWith(p));
      if (prefix && !keepMatchIds.has(key.slice(prefix.length))) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage unavailable: nothing kept.
  }
}

/** The legacy localStorage key prefix of each kind of copy. */
const LEGACY_PREFIXES: Array<[string, CopyKind]> = [
  [CACHE_KEY_PREFIX, 'match'],
  [CONFIRMED_KEY_PREFIX, 'confirmed'],
  [UNDO_KEY_PREFIX, 'undo'],
];

/** The scoring screen's copies still in localStorage. */
function legacyCopyKeys(): Array<{ key: string; kind: CopyKind; matchId: string }> {
  const found: Array<{ key: string; kind: CopyKind; matchId: string }> = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i) ?? '';
      const legacy = LEGACY_PREFIXES.find(([p]) => key.startsWith(p));
      if (legacy) found.push({ key, kind: legacy[1], matchId: key.slice(legacy[0].length) });
    }
  } catch {
    // Storage unavailable: nothing there.
  }
  return found;
}

function legacyKey(kind: CopyKind, matchId: string): string {
  const prefix = LEGACY_PREFIXES.find(([, k]) => k === kind)![0];
  return `${prefix}${matchId}`;
}

/** A copy as localStorage kept it (the display cache carries its own `cachedAt`). */
function legacyValue(kind: CopyKind, value: unknown, savedAt: number): unknown {
  if (kind === 'confirmed') return { state: value, cachedAt: savedAt };
  if (kind === 'undo') return { ...(value as object), savedAt };
  return value;
}

/** A legacy copy as the device store keeps it, with when it was saved. */
function legacyCopy(
  kind: CopyKind,
  raw: string,
  /** When a copy without a date counts as saved (default: now). */
  undated: number = Date.now(),
): { value: unknown; savedAt: number } | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const at = (k: string) => (typeof parsed[k] === 'number' ? (parsed[k] as number) : null);
    if (kind === 'confirmed') {
      return { value: parsed.state, savedAt: at('cachedAt') ?? undated };
    }
    return { value: parsed, savedAt: at('cachedAt') ?? at('savedAt') ?? undated };
  } catch {
    return null;
  }
}

/**
 * Empties localStorage of the scoring screen's copies saved there before
 * they moved to IndexedDB. Those older than a day or past the few matches
 * saved last are removed (`pruneScorerData`, never those of `keep`: the
 * match on screen, matches with queued actions); the rest move to the
 * device store first. One that could not be moved stays when its match is
 * in `keep` (reopening offline needs it), and goes otherwise (it can be
 * rebuilt from the server). Returns how many entries left localStorage.
 */
export async function moveLegacyCopies(keep: ReadonlySet<string>): Promise<number> {
  if (!isLocalStorageAvailable()) return 0;
  let moved = pruneScorerData(keep);
  // Nothing left to move (every phone, after its first visit): the device
  // store is not even asked.
  if (legacyCopyKeys().length === 0) return moved;
  // No device store on this page: the copies stay where they are read.
  if (!(await deviceStoreReady())) return moved;
  for (const { key, kind, matchId } of legacyCopyKeys()) {
    const copy = legacyCopy(kind, window.localStorage.getItem(key) ?? '');
    // Never over a newer copy (one saved there after a move that failed).
    const saved =
      copy !== null &&
      (await putCopy(kind, matchId, copy.value, copy.savedAt, { onlyIfNewer: true }));
    if (!saved && keep.has(matchId)) continue;
    window.localStorage.removeItem(key);
    moved++;
  }
  return moved;
}
