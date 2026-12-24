"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  latestLiveVersion,
  liveChangesBetween,
  onlyOwnChanges,
  useLiveState,
  useOnLiveChange,
} from "~/lib/hooks/useLiveState";
import { sentFromHere } from "~/lib/offline-queue";
import { sameScoreBasis, scoreBasisOf, type ScoreBasis } from "~/lib/score-basis";
import type { LiveChanges } from "~/lib/scoring-delta";

/** A read without an answer is tried again after this, then less and less often. */
const AGAIN_MS = 10_000;
const AT_LEAST_EVERY_MS = 5 * 60_000;

/**
 * Keeps the scoring screen current with changes made elsewhere: spectators
 * who opened the scoring link, and a scorer whose co-scorer (or other
 * device) records a ball. Follows the shared `live_state/{matchId}`
 * listener (1 read per change). Per change (debounced) it hands
 * `syncLive` what changed since the version the screen last caught up
 * with (the `innings` / `overs` docs named by `live_state`, see
 * `liveChangesBetween`), which reads just those; it re-reads the whole
 * scoring state (`sync`) when that fails or the versions in between were
 * not all seen. Never while this screen is busy with its own action or
 * holds queued offline actions; a change seen meanwhile is applied once it
 * is idle again.
 *
 * What this screen sent itself is no news: the server's reply brought it.
 * Each version names the action behind it, so only those are passed over,
 * never a co-scorer's batter that came in seconds after this screen's wicket.
 */
export function useLiveResync({
  matchId,
  busy,
  shown = null,
  behind = false,
  sync,
  syncLive,
}: {
  matchId: string;
  /** Scoring in flight or actions queued offline. */
  busy: boolean;
  /** The score on the screen, once its own first read is over. */
  shown?: ScoreBasis | null;
  /** It is this device's copy, from before the page was opened. */
  behind?: boolean;
  /** Resolves to false when the state could not be read. */
  sync: () => Promise<unknown>;
  /** Apply `changes` from the documents they name; false: re-read instead. */
  syncLive?: (changes: LiveChanges) => Promise<boolean>;
}) {
  const live = useLiveState(matchId);
  const syncRef = useRef(sync);
  const syncLiveRef = useRef(syncLive);
  /** live_state version the screen has caught up with (null: unknown). */
  const synced = useRef<number | null>(null);
  /** The version whose change was last followed or passed over. */
  const looked = useRef<number | null>(null);
  const busyRef = useRef(busy);
  /** Bumped by each own action, to spot one that overlapped a resync. */
  const ownActions = useRef(0);
  const dirty = useRef(false);
  const running = useRef(false);
  const again = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Reads without an answer, one after the other. */
  const failed = useRef(0);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      clearTimeout(again.current);
    };
  }, []);

  useEffect(() => {
    // The first one seen is where the screen began, not a change.
    looked.current ??= live.version;
    syncRef.current = sync;
    syncLiveRef.current = syncLive;
  });

  /**
   * Catch up with the latest live_state version: from the changed docs,
   * else (or when `full`) a re-read. False when that got no answer.
   */
  const catchUp = useCallback(
    async (full: boolean) => {
      const to = latestLiveVersion(matchId);
      const from = synced.current;
      let done = false;
      if (!full && to !== null && from !== null && syncLiveRef.current) {
        if (to === from) done = true;
        else {
          const changes = liveChangesBetween(matchId, from, to);
          if (changes) {
            try {
              done = await syncLiveRef.current(changes);
            } catch {
              done = false;
            }
          }
        }
      }
      if (!done && (await syncRef.current()) === false) return false;
      synced.current = to;
      return true;
    },
    [matchId],
  );

  const run = useCallback(async function follow() {
    if (busyRef.current || running.current) {
      dirty.current = true;
      return;
    }
    clearTimeout(again.current);
    running.current = true;
    let read = true;
    try {
      let full = false;
      do {
        dirty.current = false;
        const before = ownActions.current;
        // Without an answer what is shown stays, and it is asked again: after
        // the last ball of a match no other change comes.
        read = await catchUp(full).catch(() => false);
        // An own action started while this read was in flight: its reply
        // may have been overwritten by the older read, so read it all once
        // more (its own live_state change is an echo, not a change to follow).
        full = ownActions.current !== before;
        if (full) dirty.current = true;
      } while (dirty.current && !busyRef.current);
    } finally {
      running.current = false;
    }
    failed.current = read ? 0 : failed.current + 1;
    // (Closed while it was read: nobody looks at it any more.)
    if (read || closed.current) return;
    const wait = Math.min(AGAIN_MS * 2 ** (failed.current - 1), AT_LEAST_EVERY_MS);
    again.current = setTimeout(() => void follow(), wait);
  }, [catchUp]);

  // The first score heard: the screen may have begun with this device's
  // copy, or with a read that a ball overtook.
  const compared = useRef(false);
  useEffect(() => {
    const now = live.status === "connected" ? scoreBasisOf(live.state) : null;
    if (compared.current || busy || !shown || !now) return;
    compared.current = true;
    if (!sameScoreBasis(shown, now)) void run();
  });

  useEffect(() => {
    busyRef.current = busy;
    if (busy) ownActions.current += 1;
    else if (dirty.current) void run();
  }, [busy, run]);

  // This device's copy may be old where no score tells: the overs cut, the
  // match called off. Read at once, and again when a line comes. (After the
  // effect above: not while this screen's own balls wait.)
  useEffect(() => {
    if (behind) void run();
  }, [behind, live.status, run]);

  useOnLiveChange(live, () => {
    const from = looked.current;
    const to = latestLiveVersion(matchId);
    looked.current = to;
    const own =
      from !== null &&
      to !== null &&
      onlyOwnChanges(matchId, from, to, sentFromHere);
    if (!own) void run();
  });
}
