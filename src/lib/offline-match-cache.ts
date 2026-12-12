import type { Match, TeamPlayer } from '~/lib/match-types';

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
const CACHE_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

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
 * Cache match data for offline use. Called after every successful syncFromDb.
 * @param matchId - The ID of the match to cache.
 * @param data - The match data to cache.
 */
export function cacheMatchData(matchId: string, data: Omit<CachedMatchData, 'cachedAt'>): void {
  if (!isLocalStorageAvailable()) return;

  const key = getStorageKey(matchId);
  const cacheData: CachedMatchData = {
    ...data,
    cachedAt: Date.now(),
  };

  try {
    window.localStorage.setItem(key, JSON.stringify(cacheData));
  } catch (error) {
    const errName = error instanceof Error ? error.name : (error as { name?: string })?.name;
    if (
      errName === 'QuotaExceededError' ||
      errName === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      (error as { code?: number })?.code === 22
    ) {
      console.warn('localStorage quota exceeded. Unable to cache match data.');
    } else {
      console.error('Error caching match data:', error);
    }
  }
}

/**
 * Retrieve cached match data. Returns null if not found or expired (>24h).
 * @param matchId - The ID of the match to retrieve.
 * @returns The cached match data, or null if not found or expired.
 */
export function getCachedMatchData(matchId: string): CachedMatchData | null {
  if (!isLocalStorageAvailable()) return null;

  const key = getStorageKey(matchId);
  try {
    const item = window.localStorage.getItem(key);
    if (!item) return null;

    const data = JSON.parse(item) as CachedMatchData;
    
    // Check expiration
    if (Date.now() - data.cachedAt > CACHE_EXPIRY_MS) {
      clearMatchCache(matchId);
      return null;
    }

    return data;
  } catch (error) {
    console.error('Error reading match cache:', error);
    return null;
  }
}

/**
 * Clear cached data for a match (e.g., when match completes).
 * @param matchId - The ID of the match to clear from cache.
 */
export function clearMatchCache(matchId: string): void {
  if (!isLocalStorageAvailable()) return;
  
  try {
    window.localStorage.removeItem(getStorageKey(matchId));
  } catch (error) {
    console.error('Error clearing match cache:', error);
  }
}

/**
 * Check if we have cached data for a match.
 * @param matchId - The ID of the match to check.
 * @returns true if unexpired cache data exists.
 */
export function hasMatchCache(matchId: string): boolean {
  // getCachedMatchData already handles localStorage availability and expiration checks
  return getCachedMatchData(matchId) !== null;
}

const SCORER_KEY_PREFIX = 'cric_scorer_';

/**
 * Remember that this user may score this match, so the scoring screen can
 * open offline (the permission check needs the network). The server still
 * checks every queued action when it syncs.
 */
export function rememberScorer(matchId: string, userId: string): void {
  if (!isLocalStorageAvailable()) return;
  try {
    window.localStorage.setItem(`${SCORER_KEY_PREFIX}${matchId}`, userId);
  } catch {
    // Storage full or blocked: offline access is then unavailable.
  }
}

export function forgetScorer(matchId: string): void {
  if (!isLocalStorageAvailable()) return;
  try {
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
 * offline predicts from it as it does online. Its own key: the display
 * cache above is rewritten on every render without it.
 */
export function cacheConfirmedState<S>(matchId: string, state: S): void {
  if (!isLocalStorageAvailable()) return;
  try {
    window.localStorage.setItem(
      `${CONFIRMED_KEY_PREFIX}${matchId}`,
      JSON.stringify({ state, cachedAt: Date.now() }),
    );
  } catch {
    // Storage full: offline reopening falls back to the display cache.
  }
}

/** {@link cacheConfirmedState}'s state, unless missing or older than a day. */
export function getConfirmedState<S>(matchId: string): S | null {
  if (!isLocalStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(`${CONFIRMED_KEY_PREFIX}${matchId}`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { state: S; cachedAt: number };
    if (Date.now() - saved.cachedAt > CACHE_EXPIRY_MS) return null;
    return saved.state;
  } catch {
    return null;
  }
}

/** Instant-undo history of a match (`useScoring`). */
export const UNDO_KEY_PREFIX = 'cric_undo_history_';

/**
 * Whether `error` is the browser refusing a write because the site's
 * storage is full (about 5 million characters a site on Chrome).
 */
export function isQuotaError(error: unknown): boolean {
  const e = error as { name?: unknown; code?: unknown } | null;
  return (
    e?.name === 'QuotaExceededError' ||
    e?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e?.code === 22 ||
    e?.code === 1014
  );
}

/**
 * The scoring screen's copies of a match (display cache, confirmed state,
 * undo history), by key prefix. Rebuilt from the server whenever needed;
 * never the queued or not-saved actions, which only this device has.
 */
const MATCH_COPY_PREFIXES = [CACHE_KEY_PREFIX, CONFIRMED_KEY_PREFIX, UNDO_KEY_PREFIX];

/** Most other matches whose copies are kept: the ones saved last. */
export const MAX_KEPT_MATCHES = 3;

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
  /** Only undo histories (instant undo then waits for the server). */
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
  UNDO_KEY_PREFIX,
];

/**
 * On sign-out: forget the scored matches this device kept (display cache,
 * confirmed state, scorer flag, undo history), except those in
 * `keepMatchIds`: matches whose queued actions still need them to be sent.
 */
export function clearScorerData(keepMatchIds: ReadonlySet<string>): void {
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
