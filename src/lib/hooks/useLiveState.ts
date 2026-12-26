"use client";

/**
 * Realtime scoreboard from the single `live_state/{matchId}` document.
 *
 * Firestore bills one read for a listener's first snapshot of a document
 * and one per change, so this is the cheapest live signal the app has:
 * every scoring mutation (and every server action that changes what viewers
 * see) rewrites the doc and bumps its `version`.
 *
 * - {@link useLiveState} returns the latest row plus its version and the
 *   listener status. Components on the same page share one listener.
 * - {@link useOnLiveChange} runs a debounced callback when the version
 *   moves, which pages use to refetch heavier data at most once per change.
 * - {@link applyLiveState} patches a fetched match with the live totals so
 *   headers stay current without refetching the scorecard.
 * - {@link useLiveScorecard} follows `live_scorecard/{matchId}` (every
 *   innings' scorecard, ~5 KB) on the tabs that render it. That doc
 *   carries a copy of the live_state written in the same commit (`live`),
 *   so while a spectator page follows it the live_state listener is
 *   dropped and fed from the copy: one read per change, not two. Pages
 *   that keep their listener when hidden (overlay, control room) always
 *   follow live_state itself.
 * - {@link overChangesBetween} lists the `overs` docs changed between two
 *   versions (from each snapshot's `overs_changed`), so the ball log can
 *   re-read just those; {@link liveChangesBetween} adds the `innings` docs
 *   and whether the change was structural, for a co-scorer's resync.
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import {
  correctionNoteOf,
  type CorrectionNote,
} from "~/lib/scoring-correction";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { getFirebaseDb } from "~/lib/firebase/client";
import {
  watchDoc,
  type DocWatchOptions,
  type DocWatchStatus,
} from "~/lib/firebase/realtime";
import {
  LIVE_SCORECARD_COLLECTION,
  liveScorecardView,
  type LiveScorecardDoc,
  type LiveScorecardView,
} from "~/lib/firebase/live-scorecard";
import type { LiveMatchState } from "~/components/overlay/types";
import type { Innings, Match } from "~/lib/match-types";
import {
  liveChangesOf,
  liveJournalEntry,
  type LiveChanges,
  type LiveJournalEntry,
} from "~/lib/scoring-delta";

/** Mirrors `LIVE_STATE_COLLECTION` in `~/lib/firebase/live-state` (server). */
const LIVE_STATE_COLLECTION = "live_state";

/** Spectator pages drop the listener after this long in a hidden tab. */
export const SPECTATOR_PAUSE_MS = 60_000;

/**
 * A live match's listener that has delivered nothing for this long (tab
 * visible) is checked against one server read and re-attached if stale.
 */
export const LIVE_STALE_CHECK_MS = 3 * 60_000;

/** Trailing debounce for refetching heavier data after a live change. */
export const LIVE_REFETCH_DELAY_MS = 1500;

export type LiveStatus = DocWatchStatus | "idle";

export interface LiveSnapshot {
  /** Latest scoreboard row; `null` until loaded or when no doc exists. */
  state: LiveMatchState | null;
  /** `live_state.version`, `null` before the first snapshot or when missing. */
  version: number | null;
  /** Whether the first snapshot has arrived. */
  loaded: boolean;
  status: LiveStatus;
  /** `live_state.match_rev`: changes with settings / toss / result, not balls. */
  matchRev: string | null;
  /** `live_state.last_change`: who made the latest ball-log change, when. */
  lastChange: LiveLastChange | null;
  /** `live_state.updated_at` (ISO): when the scoreboard last changed. */
  updatedAt: string | null;
}

/** Mirrors `LiveStateLastChange` in `~/lib/firebase/live-state` (server). */
export interface LiveLastChange {
  uid: string;
  name: string | null;
  /** ISO timestamp. */
  at: string;
  /** Set by a correction: what it did. */
  correction?: CorrectionNote | null;
}

function lastChangeOf(value: unknown): LiveLastChange | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.uid !== "string" || typeof v.at !== "string") return null;
  return {
    uid: v.uid,
    name: typeof v.name === "string" ? v.name : null,
    at: v.at,
    correction: correctionNoteOf(v.correction),
  };
}

const IDLE: LiveSnapshot = {
  state: null,
  version: null,
  loaded: false,
  status: "idle",
  matchRev: null,
  lastChange: null,
  updatedAt: null,
};

const CONNECTING: LiveSnapshot = { ...IDLE, status: "connecting" };

/** Let a StrictMode remount or quick re-render reuse the listener. */
const RELEASE_DELAY_MS = 2000;

interface Entry<S> {
  snap: S;
  listeners: Set<() => void>;
  stop: (() => void) | null;
  releaseTimer: ReturnType<typeof setTimeout> | null;
}

interface LiveEntry extends Entry<LiveSnapshot> {
  /** Start this entry's own live_state listener (no-op when running). */
  watch: () => void;
  /** Stop it (the entry stays, fed from a followed scorecard). */
  unwatch: () => void;
  /** Take a live_state doc from the scorecard's copy. */
  feed: (data: Record<string, unknown>, status: LiveStatus) => void;
}

const entries = new Map<string, LiveEntry>();

/**
 * The latest `live` copy of each followed live scorecard (spectator pages):
 * what a live_state entry of that match shows instead of listening.
 */
const cardCopies = new Map<
  string,
  { data: Record<string, unknown>; status: LiveStatus }
>();

/**
 * The newest live_state seen of each match. What the device has stored of the
 * doc is older once a scorecard was followed in its place.
 */
const newest = new Map<string, Record<string, unknown>>();

const versionOf = (doc: unknown): number =>
  (doc as { version?: number } | null | undefined)?.version ?? -1;

/** live_state's doc-only fields (not part of the scoreboard row). */
const DOC_ONLY_FIELDS = [
  "version",
  "refs",
  "overs_changed",
  "innings_changed",
  "match_rev",
  "last_change",
  "client_action",
] as const;

function rowOf(doc: Record<string, unknown>): LiveMatchState {
  const row: Record<string, unknown> = {
    ...doc,
    last_change_at: lastChangeOf(doc.last_change)?.at ?? null,
  };
  for (const k of DOC_ONLY_FIELDS) delete row[k];
  return row as unknown as LiveMatchState;
}

function keyOf(matchId: string, pause: boolean): string {
  return `${matchId}|${pause ? "pause" : "keep"}`;
}

// ---- over changes per live_state version (for the ball log) ----

const JOURNAL_SIZE = 64;
/** matchId -> version -> what that version says it changed. */
const journals = new Map<string, Map<number, LiveJournalEntry>>();

function record(matchId: string, data: Record<string, unknown> | null): void {
  const version = data?.version;
  if (typeof version !== "number") return;
  let journal = journals.get(matchId);
  if (!journal) {
    journal = new Map();
    journals.set(matchId, journal);
  }
  journal.set(version, liveJournalEntry(data));
  while (journal.size > JOURNAL_SIZE) {
    journal.delete(journal.keys().next().value!);
  }
}

/**
 * The `overs` / `innings` docs changed by versions `from + 1 .. to` of a
 * match's live_state and whether the match itself changed (status, current
 * innings, `match_rev`), or null when any of those versions (or `from`)
 * was not observed or did not say.
 */
export function liveChangesBetween(
  matchId: string,
  from: number,
  to: number,
): LiveChanges | null {
  const journal = journals.get(matchId);
  return journal ? liveChangesOf(journal, from, to) : null;
}

/**
 * Whether each of versions `from + 1 .. to` of a match's live_state was seen
 * and written by an action that is `mine`: then nothing changed elsewhere.
 */
export function onlyOwnChanges(
  matchId: string,
  from: number,
  to: number,
  mine: (action: string) => boolean,
): boolean {
  const journal = journals.get(matchId);
  for (let v = from + 1; v <= to; v += 1) {
    const action = journal?.get(v)?.action;
    if (!action || !mine(action)) return false;
  }
  return to >= from;
}

/**
 * The `overs` doc ids changed by versions `from + 1 .. to` of a match's
 * live_state, or null when any of those versions was not observed (paused
 * listener, coalesced snapshots) or did not say.
 */
export function overChangesBetween(
  matchId: string,
  from: number,
  to: number,
): string[] | null {
  if (to < from) return null;
  const journal = journals.get(matchId);
  const out = new Set<string>();
  for (let v = from + 1; v <= to; v += 1) {
    const changed = journal?.get(v)?.overs;
    if (!changed) return null;
    for (const id of changed) out.add(id);
  }
  return [...out];
}

/** The latest live_state version any listener on this page has seen. */
export function latestLiveVersion(matchId: string): number | null {
  let best: number | null = null;
  for (const pause of [true, false]) {
    const v = entries.get(keyOf(matchId, pause))?.snap.version ?? null;
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best;
}

/** A shared listener on `collection/{id}`, started on first subscribe. */
function startEntry<S>(
  map: Map<string, Entry<S>>,
  key: string,
  initial: S,
  collection: string,
  id: string,
  pause: boolean,
  onData: (data: Record<string, unknown> | null) => Partial<S>,
  statusOf: (snap: S) => LiveStatus,
  options: Pick<
    DocWatchOptions<Record<string, unknown>>,
    "staleCheck" | "stored"
  > = {},
  hooks: {
    onStatus?: (status: LiveStatus) => void;
    onStop?: () => void;
  } = {},
): Entry<S> {
  const existing = map.get(key);
  if (existing) return existing;
  const entry: Entry<S> = {
    snap: initial,
    listeners: new Set(),
    stop: null,
    releaseTimer: null,
  };
  map.set(key, entry);
  const emit = (patch: Partial<S>) => {
    entry.snap = { ...entry.snap, ...patch };
    for (const listener of entry.listeners) listener();
  };
  const stop = watchDoc<Record<string, unknown>>(
    getFirebaseDb(),
    collection,
    id,
    {
      next: (data) => emit(onData(data)),
      status: (status) => {
        if (status !== statusOf(entry.snap))
          emit({ status } as unknown as Partial<S>);
        hooks.onStatus?.(status);
      },
    },
    { pauseWhenHiddenMs: pause ? SPECTATOR_PAUSE_MS : null, ...options },
  );
  entry.stop = () => {
    stop();
    map.delete(key);
    hooks.onStop?.();
  };
  return entry;
}

/** A live_state doc as snapshot fields (recorded in the change journal). */
function liveFieldsOf(
  matchId: string,
  data: Record<string, unknown> | null,
): Partial<LiveSnapshot> {
  record(matchId, data);
  if (data) newest.set(matchId, data);
  else newest.delete(matchId);
  return {
    state: data ? rowOf(data) : null,
    version: typeof data?.version === "number" ? data.version : null,
    matchRev: typeof data?.match_rev === "string" ? data.match_rev : null,
    lastChange: lastChangeOf(data?.last_change),
    updatedAt: typeof data?.updated_at === "string" ? data.updated_at : null,
    loaded: true,
  };
}

/**
 * Get or start the shared live_state entry for a match. Called from
 * subscribe only. A spectator entry whose match's scorecard is followed
 * takes the scorecard's copy instead of listening itself.
 */
function entryFor(matchId: string, pause: boolean): LiveEntry {
  const key = keyOf(matchId, pause);
  const existing = entries.get(key);
  if (existing) return existing;
  let stopWatch: (() => void) | null = null;
  const emit = (patch: Partial<LiveSnapshot>) => {
    entry.snap = { ...entry.snap, ...patch };
    for (const listener of entry.listeners) listener();
  };
  const entry: LiveEntry = {
    snap: CONNECTING,
    listeners: new Set(),
    stop: null,
    releaseTimer: null,
    watch: () => {
      if (stopWatch) return;
      stopWatch = watchDoc<Record<string, unknown>>(
        getFirebaseDb(),
        LIVE_STATE_COLLECTION,
        matchId,
        {
          next: (data) => emit(liveFieldsOf(matchId, data)),
          status: (status) => {
            if (status !== entry.snap.status) emit({ status });
          },
        },
        {
          pauseWhenHiddenMs: pause ? SPECTATOR_PAUSE_MS : null,
          staleCheck: {
            afterMs: LIVE_STALE_CHECK_MS,
            when: () => entry.snap.state?.status === "live",
          },
          stored: (copy) => {
            // The overlay's page came with the server's own.
            if (!pause || entry.snap.version !== null) return undefined;
            const seen = newest.get(matchId);
            return seen && versionOf(seen) > versionOf(copy) ? seen : copy;
          },
        },
      );
    },
    unwatch: () => {
      stopWatch?.();
      stopWatch = null;
    },
    feed: (data, status) => {
      // Listener deliveries of two docs may cross: never go back.
      const version = typeof data.version === "number" ? data.version : null;
      const current = entry.snap.version;
      if (version !== null && current !== null && version < current) {
        if (status !== entry.snap.status) emit({ status });
        return;
      }
      emit({ ...liveFieldsOf(matchId, data), status });
    },
  };
  entries.set(key, entry);
  entry.stop = () => {
    entry.unwatch();
    entries.delete(key);
  };
  const copy = pause ? cardCopies.get(matchId) : undefined;
  if (copy) entry.feed(copy.data, copy.status);
  else entry.watch();
  return entry;
}

/**
 * A followed scorecard's snapshot (or status): its `live` copy feeds the
 * match's spectator live_state entry, whose own listener stops; without a
 * copy (a doc that predates it, an error) the entry listens again.
 */
function followCard(
  matchId: string,
  data: Record<string, unknown> | null | undefined,
  status: LiveStatus,
): void {
  const entry = entries.get(keyOf(matchId, true));
  const live =
    status !== "error" && data && data.live && typeof data.live === "object"
      ? (data.live as Record<string, unknown>)
      : null;
  if (!live) {
    cardCopies.delete(matchId);
    entry?.watch();
    return;
  }
  cardCopies.set(matchId, { data: live, status });
  if (entry) {
    entry.unwatch();
    entry.feed(live, status);
  }
}

/** The scorecard is no longer followed: its live_state entry listens. */
function unfollowCard(matchId: string): void {
  cardCopies.delete(matchId);
  entries.get(keyOf(matchId, true))?.watch();
}

function subscribe<S>(entry: Entry<S>, listener: () => void): () => void {
  if (entry.releaseTimer) {
    clearTimeout(entry.releaseTimer);
    entry.releaseTimer = null;
  }
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size > 0) return;
    entry.releaseTimer = setTimeout(() => {
      entry.releaseTimer = null;
      if (entry.listeners.size === 0) entry.stop?.();
    }, RELEASE_DELAY_MS);
  };
}

export interface LiveStateOptions {
  /** Default true. When false no listener is attached. */
  enabled?: boolean;
  /**
   * Default true: drop the listener after the tab has been hidden for
   * {@link SPECTATOR_PAUSE_MS} and resume (with a fresh snapshot) when it is
   * shown again. Turn off for OBS sources and the control room.
   */
  pauseWhenHidden?: boolean;
}

/** Subscribe to `live_state/{matchId}` (1 read + 1 per change). */
export function useLiveState(
  matchId: string | null | undefined,
  options: LiveStateOptions = {},
): LiveSnapshot {
  const enabled = (options.enabled ?? true) && Boolean(matchId);
  const pause = options.pauseWhenHidden ?? true;
  const id = enabled ? matchId! : null;

  return useSyncExternalStore(
    useCallback(
      (listener: () => void) =>
        id ? subscribe(entryFor(id, pause), listener) : () => {},
      [id, pause],
    ),
    () => (id ? (entries.get(keyOf(id, pause))?.snap ?? CONNECTING) : IDLE),
    () => IDLE,
  );
}

export interface LiveScorecardSnapshot {
  /** Latest doc; `null` until loaded or when no doc exists. */
  doc: LiveScorecardDoc | null;
  loaded: boolean;
  status: LiveStatus;
}

const SCORECARD_IDLE: LiveScorecardSnapshot = {
  doc: null,
  loaded: false,
  status: "idle",
};
const SCORECARD_CONNECTING: LiveScorecardSnapshot = {
  ...SCORECARD_IDLE,
  status: "connecting",
};

const scorecards = new Map<string, Entry<LiveScorecardSnapshot>>();

/**
 * Subscribe to `live_scorecard/{matchId}` (1 read + 1 per change, ~4 KB).
 * Shared between components; paused in hidden tabs like spectator pages.
 * `stored: false`: nothing until the server answers, rather than the one this
 * device has from the last time.
 */
export function useLiveScorecard(
  matchId: string | null | undefined,
  options: { enabled?: boolean; stored?: boolean } = {},
): LiveScorecardSnapshot {
  const id = (options.enabled ?? true) && matchId ? matchId : null;
  const onlyServer = options.stored === false;
  return useSyncExternalStore(
    useCallback(
      (listener: () => void) =>
        id
          ? subscribe(
              startEntry(
                scorecards,
                id,
                SCORECARD_CONNECTING,
                LIVE_SCORECARD_COLLECTION,
                id,
                true,
                (data) => {
                  followCard(id, data, "connected");
                  return {
                    doc: data as unknown as LiveScorecardDoc | null,
                    loaded: true,
                  };
                },
                (snap) => snap.status,
                {
                  staleCheck: {
                    afterMs: LIVE_STALE_CHECK_MS,
                    when: (data) =>
                      (data?.live as { status?: unknown } | undefined)
                        ?.status === "live",
                  },
                  ...(onlyServer && { stored: () => undefined }),
                },
                {
                  // The entry it feeds shows its status too.
                  onStatus: (status) =>
                    followCard(
                      id,
                      (scorecards.get(id)?.snap.doc ?? null) as unknown as
                        | Record<string, unknown>
                        | null,
                      status,
                    ),
                  onStop: () => unfollowCard(id),
                },
              ),
              listener,
            )
          : () => {},
      [id, onlyServer],
    ),
    () => (id ? (scorecards.get(id)?.snap ?? SCORECARD_CONNECTING) : SCORECARD_IDLE),
    () => SCORECARD_IDLE,
  );
}

/**
 * Run `onChange` (trailing-debounced) whenever the live version moves after
 * the first snapshot. Includes the catch-up after a paused tab resumes.
 */
export function useOnLiveChange(
  live: Pick<LiveSnapshot, "version" | "state">,
  onChange: (state: LiveMatchState | null) => void,
  delayMs: number = LIVE_REFETCH_DELAY_MS,
): void {
  const callback = useRef(onChange);
  const prevVersion = useRef<number | null | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(live.state);

  useEffect(() => {
    callback.current = onChange;
  });

  useEffect(() => {
    latest.current = live.state;
    const prev = prevVersion.current;
    prevVersion.current = live.version;
    // First snapshot (or no doc yet) is the baseline, not a change.
    if (prev === undefined || prev === null || live.version === null) return;
    if (live.version === prev) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      callback.current(latest.current);
    }, delayMs);
  }, [live.version, live.state, delayMs]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
}

const pendingInvalidations = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Invalidate `queryKey` once per burst, however many mounted components ask
 * (the ball log is read by five charts on one tab). Only active queries
 * refetch, and an in-flight fetch is reused rather than cancelled.
 */
export function scheduleInvalidate(
  queryClient: QueryClient,
  queryKey: QueryKey,
  delayMs: number = 0,
): void {
  const hash = JSON.stringify(queryKey);
  if (pendingInvalidations.has(hash)) return;
  pendingInvalidations.set(
    hash,
    setTimeout(() => {
      pendingInvalidations.delete(hash);
      void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
    }, delayMs),
  );
}

/**
 * Patch a fetched match with the live totals for the current innings and
 * the match status, so headers and summaries move with every ball without
 * refetching the full scorecard.
 */
export function applyLiveState(
  match: Match,
  live: LiveMatchState | null,
): Match {
  if (!live || live.match_id !== match.id) return match;
  const patched: Match = {
    ...match,
    status: live.status ?? match.status,
    current_innings: live.current_innings ?? match.current_innings,
    current_over: live.current_over ?? match.current_over,
    current_ball: live.current_ball ?? match.current_ball,
    result_type: live.result_type ?? match.result_type,
    result_description: live.result_description ?? match.result_description,
    // Whom the organisers put through belongs to the result it was said of:
    // with another one there may be a winner.
    through:
      live.result_description &&
      live.result_description !== match.result_description
        ? null
        : match.through,
  };
  // A Test's day and break (lists may not carry the fields).
  if (live.innings_per_side === 2) {
    patched.innings_per_side = 2;
    patched.current_day = live.day ?? match.current_day;
    patched.play_break = live.play_break ?? null;
  }
  // A DLS revision of the innings in play (lists may not carry the field).
  // Who set it, and that rain ended the chase, only the match says.
  if (
    live.dls_overs != null &&
    live.innings_number != null &&
    live.target_runs != null
  ) {
    patched.dls_revision = {
      ...match.dls_revision,
      innings_number: live.innings_number,
      target_runs: live.target_runs,
      overs: live.dls_overs,
    };
  }
  if (live.innings_number == null || !match.innings) return patched;
  let changed = false;
  const innings = match.innings.map((inn) => {
    if (inn.innings_number !== live.innings_number) return inn;
    changed = true;
    return {
      ...inn,
      total_runs: live.total_runs ?? inn.total_runs,
      total_wickets: live.total_wickets ?? inn.total_wickets,
      total_balls: live.total_balls ?? inn.total_balls,
      total_overs: live.total_overs ?? inn.total_overs,
      extras_total: live.extras_total ?? inn.extras_total,
      target_runs: live.target_runs ?? inn.target_runs,
      is_completed: live.innings_completed ?? inn.is_completed,
    };
  });
  return changed ? { ...patched, innings } : patched;
}

const views = new WeakMap<LiveScorecardDoc, LiveScorecardView>();

/** {@link liveScorecardView}, computed once per snapshot. */
export function liveScorecardViewOf(doc: LiveScorecardDoc): LiveScorecardView {
  let view = views.get(doc);
  if (!view) {
    view = liveScorecardView(doc);
    views.set(doc, view);
  }
  return view;
}

/**
 * Replace a fetched match's innings with the live scorecard's (same rows
 * `getMatch` returns), keeping any other fields of the fetched innings.
 *
 * On a page opened again the scorecard is at first the one stored when it
 * was last open. Its tables are the newest there are of the innings in play;
 * the score, and an innings that ended or began since, are known better.
 */
export function applyLiveScorecard(
  match: Match,
  doc: LiveScorecardDoc | null,
): Match {
  if (!doc || doc.match_id !== match.id) return match;
  const shown = entries.get(keyOf(match.id, true))?.snap;
  const newer =
    shown && doc.live && versionOf(doc.live) < versionOf(shown)
      ? shown.state
      : null;
  const fetched = new Map((match.innings ?? []).map((i) => [i.id, i]));
  const innings = liveScorecardViewOf(doc).innings.map((inn) => {
    const was = fetched.get(inn.id as string);
    fetched.delete(inn.id as string);
    return (newer && was?.is_completed
      ? was
      : { ...was, ...inn }) as unknown as Innings;
  });
  if (!newer) return { ...match, innings };
  return applyLiveState(
    { ...match, innings: [...innings, ...fetched.values()] },
    newer,
  );
}
