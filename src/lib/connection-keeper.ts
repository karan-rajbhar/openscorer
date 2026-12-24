/**
 * How long this phone's connection to the server may sit idle, found for
 * the network it is on.
 *
 * On some mobile networks the first request after a quiet spell takes
 * seconds: the network dropped the idle connection, or the radio had gone
 * to sleep on a weak signal. Scoring does not wait for it (a ball shows at
 * once and is sent behind the screen), but the other scorer's phone and
 * everyone watching get the ball late. Touching the server every few
 * seconds prevents it, and costs a request each time and a radio that
 * never rests, on every network, including the many that need none of it.
 *
 * So the gap is measured, not assumed. The connection is touched only
 * when it has been idle for `limit`; a touch that came back fine after
 * that long is proof the gap is safe, and after two the limit lengthens to
 * the next rung. A request that woke slowly after a gap (and was followed
 * by a quick one, so it was the wake and not the signal) shortens the
 * limit to below that gap. A healthy network ends at the longest rung,
 * where the balls themselves keep the connection in use and almost nothing
 * is sent; one that drops idle connections gets the longest gap it
 * tolerates.
 *
 * One slow answer is not the network for the day, though: a weak moment
 * reads the same as a dropped connection, and believing it for good left a
 * phone touching the server every four seconds until the next morning. So
 * a slow wake is believed for half an hour, after which the longer gap is
 * tried again; each time it fails again it is believed for twice as long.
 * And only an answer late by seconds counts: a dropped connection costs
 * four and more, a radio waking up one or two.
 *
 * Pure but for the day's record in localStorage; `useKeepConnectionWarm`
 * does the touching.
 */

/** The gaps tried, shortest first. Each sits just under a common timeout. */
export const IDLE_LIMITS_MS = [4_000, 9_000, 25_000, 50_000] as const;

/** Touches after a full gap that came back fine before a longer one is tried. */
export const PASSES_TO_LENGTHEN = 2;

/**
 * A request that took this long after a gap may have had to wake the path.
 * The waits seen on phones were 3 to 14 s; a second or two is any phone
 * network on any day.
 */
export const SLOW_WAKE_MS = 2_500;

/** A slow wake is held against a gap this long; twice as long each time. */
export const FORGET_MS = 30 * 60 * 1000;

/** A morning's matches at one ground; a new day starts afresh. */
const REMEMBER_MS = 12 * 60 * 60 * 1000;

/** Gaps shorter than this say nothing about idling. */
export const MIN_IDLE_MS = 3_000;

export interface KeeperState {
  /** The connection is touched when it has been idle this long. */
  limit: number;
  /** The shortest gap that woke slowly; null: none has. */
  failedAt: number | null;
  /** When a gap last woke slowly (ms since the epoch); null: none has. */
  failedOn: number | null;
  /** How many times one has: each doubles how long it is believed. */
  confirmed: number;
  /** Touches after a full `limit` that came back fine. */
  passes: number;
}

/** Nothing known about the network yet. */
export function initialKeeper(): KeeperState {
  return {
    limit: IDLE_LIMITS_MS[1],
    failedAt: null,
    failedOn: null,
    confirmed: 0,
    passes: 0,
  };
}

/** A margin, so that a gap of 9.1 s failing does not leave 9 s in use. */
const below = (gap: number) => gap * 0.95;

/** The gap known to wake slowly, while that is still believed. */
function failing(state: KeeperState, now: number): number | null {
  if (state.failedAt === null || state.failedOn === null) return null;
  const believedFor = Math.min(
    REMEMBER_MS,
    FORGET_MS * 2 ** Math.max(0, state.confirmed - 1),
  );
  return now - state.failedOn <= believedFor ? state.failedAt : null;
}

/** A touch sent after `idleMs` came back fine. */
export function passed(
  state: KeeperState,
  idleMs: number,
  now: number = Date.now(),
): KeeperState {
  // Sent early (the screen came back, a save was close): no proof.
  if (idleMs < below(state.limit)) return state;
  const passes = state.passes + 1;
  const longer = IDLE_LIMITS_MS.find((l) => l > state.limit);
  const failedAt = failing(state, now);
  const untried =
    longer !== undefined && (failedAt === null || longer < below(failedAt));
  if (passes >= PASSES_TO_LENGTHEN && untried) {
    return { ...state, limit: longer, passes: 0 };
  }
  return { ...state, passes: Math.min(passes, PASSES_TO_LENGTHEN) };
}

/** A request after `idleMs` had to wake the path ({@link isSlowWake}). */
export function wokeSlowly(
  state: KeeperState,
  idleMs: number,
  now: number = Date.now(),
): KeeperState {
  const failedAt = Math.min(failing(state, now) ?? Infinity, idleMs);
  const safe = IDLE_LIMITS_MS.filter((l) => l < below(failedAt)).at(-1);
  return {
    // Never longer than it was: a long gap failing proves nothing about
    // the shorter ones not yet tried.
    limit: Math.min(state.limit, safe ?? IDLE_LIMITS_MS[0]),
    failedAt,
    failedOn: now,
    confirmed: state.confirmed + 1,
    passes: 0,
  };
}

/**
 * Whether a request that took `tookMs` after `idleMs` of quiet had to wake
 * the path, going by the request sent right behind it (`nextMs`): quick
 * behind a slow one is a wake; slow behind slow is a weak signal, which no
 * amount of touching helps.
 */
export function isSlowWake(
  slow: { idleMs: number; tookMs: number },
  nextMs: number,
): boolean {
  return (
    slow.idleMs >= MIN_IDLE_MS &&
    slow.tookMs >= SLOW_WAKE_MS &&
    nextMs * 3 <= slow.tookMs
  );
}

const STORAGE_KEY = "cric_idle_limit";

/** The kind of network (wifi, cellular), where the browser says. */
export function networkKind(): string {
  if (typeof navigator === "undefined") return "?";
  const connection = (navigator as { connection?: { type?: string } })
    .connection;
  return connection?.type ?? "?";
}

/** What was found earlier today on this kind of network, else a fresh start. */
export function loadKeeper(
  net: string = networkKind(),
  now: number = Date.now(),
): KeeperState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const saved = raw
      ? (JSON.parse(raw) as Partial<KeeperState> & {
          net?: string;
          at?: number;
        })
      : null;
    if (
      saved &&
      saved.net === net &&
      typeof saved.at === "number" &&
      now - saved.at <= REMEMBER_MS &&
      IDLE_LIMITS_MS.includes(saved.limit as (typeof IDLE_LIMITS_MS)[number]) &&
      (saved.failedAt === null || typeof saved.failedAt === "number")
    ) {
      const failedAt = saved.failedAt ?? null;
      return {
        limit: saved.limit as number,
        failedAt,
        // (A record from before these were kept: as of when it was saved.)
        failedOn:
          failedAt === null
            ? null
            : typeof saved.failedOn === "number"
              ? saved.failedOn
              : saved.at,
        confirmed:
          typeof saved.confirmed === "number"
            ? saved.confirmed
            : failedAt === null
              ? 0
              : 1,
        passes: typeof saved.passes === "number" ? saved.passes : 0,
      };
    }
  } catch {
    // Unreadable or no storage: start afresh.
  }
  return initialKeeper();
}

export function saveKeeper(
  state: KeeperState,
  net: string = networkKind(),
  now: number = Date.now(),
): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...state, net, at: now }),
    );
  } catch {
    // Not kept: found again next time.
  }
}

/** A request to the server that got an answer: when it left and came back. */
export interface RoundTrip {
  startedAt: number;
  endedAt: number;
}

const listeners = new Set<(trip: RoundTrip) => void>();

/**
 * Told by whatever talks to the server on a screen that keeps the
 * connection in use (the scoring queue's sends, an auction's commands): it
 * was used, and how long the answer took.
 */
export function noteRoundTrip(startedAt: number, endedAt: number): void {
  for (const listener of listeners) listener({ startedAt, endedAt });
}

/** Hears every {@link noteRoundTrip}; returns how to stop. */
export function onRoundTrip(listener: (trip: RoundTrip) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
