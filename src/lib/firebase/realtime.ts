/**
 * Realtime over Firestore listeners (browser only).
 *
 * - {@link watchDoc}: listen to one document (1 read for the first snapshot,
 *   1 per change). Live scores use `live_state/{matchId}` this way; see
 *   `~/lib/hooks/useLiveState`. So does the broadcast overlay for what the
 *   control room puts on air (`overlay_state/{matchId}`,
 *   `~/lib/overlay-state`).
 * - {@link readDoc}: one read of one document (the ball log re-reads the
 *   `overs` docs a live change touched).
 *
 * There is deliberately no collection-change listener: its first snapshot
 * bills a read for every matching document (the whole ball log).
 */

import "client-only";
import {
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  type DocumentData,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { isPageHidden, onPageVisibility } from "~/lib/page-visibility";

/** One read of a document; `null` when it does not exist. */
export async function readDoc<T = DocumentData>(
  db: Firestore,
  table: string,
  id: string,
): Promise<T | null> {
  const snap = await getDoc(doc(db, table, id));
  return snap.exists() ? ({ ...snap.data() } as T) : null;
}

/** Reference to a single document for ad-hoc listeners. */
export function docRef(db: Firestore, table: string, id: string) {
  return doc(db, table, id);
}

const WATCH_RETRY_MS = 30_000;
/** A healthy line answers within this: until then it is not called down. */
const ANSWER_MS = 3_000;

export type DocWatchStatus = "connecting" | "connected" | "error" | "paused";

export interface DocWatchHandlers<T> {
  /** The first snapshot and every change; `null` when the doc is missing. */
  next: (data: T | null) => void;
  /**
   * "connecting": the server does not answer, and what `next` gave may be
   * old. The SDK knows at once when the device says it is offline, half a
   * minute after a connection broke, and after minutes when it only fell
   * silent (the phone app asks for itself: `mobile/src/matches/line.ts`).
   */
  status?: (status: DocWatchStatus, err?: Error) => void;
}

export interface DocWatchOptions<T = DocumentData> {
  /**
   * Detach after the tab has been hidden this long and re-attach when it
   * is visible again (the fresh first snapshot brings the UI up to date).
   * `null` keeps the listener attached (OBS sources, the control room).
   */
  pauseWhenHiddenMs?: number | null;
  /**
   * Safety net for a listener that stops delivering without an error (a
   * connection a phone killed while the tab was frozen): after `afterMs`
   * with no snapshot while the tab is visible and `when(latest)` holds, read
   * the doc once from the server (1 read). If it differs from the last
   * snapshot the listener is stale: deliver the fresh data and re-attach.
   */
  staleCheck?: { afterMs: number; when?: (data: T | null) => boolean };
  /**
   * What to give in place of `copy`, the doc as this device has stored it
   * (null: not at all). That comes first, while the server is asked, and is
   * as old as the last listener to the doc. Undefined: something newer is
   * shown already, and only the server's answer is news.
   */
  stored?: (copy: T | null) => T | null | undefined;
}

/**
 * Listen to one document. Billing: 1 read for the first snapshot and 1 per
 * change, so prefer this over collection listeners, whose first snapshot
 * reads every matching document.
 */
export function watchDoc<T = DocumentData>(
  db: Firestore,
  table: string,
  id: string,
  handlers: DocWatchHandlers<T>,
  options: DocWatchOptions<T> = {},
): Unsubscribe {
  const pauseMs = options.pauseWhenHiddenMs ?? null;
  const staleCheck = options.staleCheck ?? null;
  const stored = options.stored ?? ((copy: T | null) => copy);
  const ref = doc(db, table, id);
  let stop: Unsubscribe | null = null;
  let pauseTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let staleTimer: ReturnType<typeof setTimeout> | null = null;
  let answerTimer: ReturnType<typeof setTimeout> | null = null;
  let hiddenAt: number | null = null;
  let closed = false;
  /** Last delivered data, serialised (for the stale check). */
  let latest: T | null = null;
  let latestKey: string | null = null;

  const deliver = (data: T | null) => {
    latest = data;
    latestKey = JSON.stringify(data);
    handlers.next(data);
  };

  const say = (...told: [DocWatchStatus, Error?]) => {
    if (answerTimer) clearTimeout(answerTimer);
    answerTimer = null;
    handlers.status?.(...told);
  };
  /** Down, unless the server answers in a moment. */
  const awaitServer = () => {
    answerTimer ??= setTimeout(() => say("connecting"), ANSWER_MS);
  };

  const armStaleCheck = () => {
    if (!staleCheck || closed) return;
    if (staleTimer) clearTimeout(staleTimer);
    staleTimer = setTimeout(() => {
      staleTimer = null;
      void checkStale();
    }, staleCheck.afterMs);
  };

  const checkStale = async () => {
    if (closed || !stop) return;
    if (isPageHidden() || (staleCheck?.when && !staleCheck.when(latest))) {
      armStaleCheck();
      return;
    }
    try {
      const snap = await getDocFromServer(ref);
      if (closed || !stop) return;
      const fresh = snap.exists() ? ({ ...snap.data() } as T) : null;
      if (JSON.stringify(fresh) !== latestKey) {
        console.warn(
          `[realtime] doc listener went stale (${table}/${id}); re-attaching`,
        );
        deliver(fresh);
        detach();
        attach();
        return;
      }
    } catch {
      // Offline or slow: the SDK reconnects on its own; check again later.
    }
    armStaleCheck();
  };

  const attach = () => {
    if (stop || closed) return;
    // With something to show, the server has its moment first.
    if (latestKey === null && stored(null) === null) say("connecting");
    awaitServer();
    stop = onSnapshot(
      ref,
      // Without it nobody is told that the connection went, nor that a
      // snapshot is only this device's copy.
      { includeMetadataChanges: true },
      (snap) => {
        const { fromCache } = snap.metadata;
        const copy = snap.exists() ? ({ ...snap.data() } as T) : null;
        const data = fromCache ? stored(copy) : copy;
        // A page opened again shows its copy while the server is asked.
        if (!fromCache || (latestKey === null && data)) say("connected");
        if (fromCache) awaitServer();
        if (data !== undefined && JSON.stringify(data) !== latestKey) {
          deliver(data);
        }
        armStaleCheck();
      },
      (err) => {
        console.error(`[realtime] doc listener failed (${table}/${id}):`, err);
        stop = null;
        say("error", err);
        // Listeners end on error; try again later (callers poll meanwhile).
        retryTimer ??= setTimeout(() => {
          retryTimer = null;
          say("connecting");
          attach();
        }, WATCH_RETRY_MS);
      },
    );
    armStaleCheck();
  };
  const detach = () => {
    stop?.();
    stop = null;
  };
  /** Replace the listener: its first snapshot is current (1 read). */
  const reattach = () => {
    detach();
    attach();
  };

  const onVisibility = () => {
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
    if (isPageHidden()) {
      hiddenAt = Date.now();
      pauseTimer = setTimeout(() => {
        pauseTimer = null;
        if (!stop) return;
        detach();
        say("paused");
      }, pauseMs!);
    } else {
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      // Mobile browsers freeze timers in background tabs, so the pause may
      // never have run while the OS dropped the connection underneath a
      // listener that reports nothing. Start over after a long absence, and
      // say "paused" as the timer would have: what is on show is old.
      if (stop && away >= pauseMs!) {
        say("paused");
        reattach();
      } else attach();
    }
  };
  /** Restored from the back/forward cache: its connections are gone. */
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted && !isPageHidden()) reattach();
  };

  const watchVisibility = pauseMs !== null && typeof window !== "undefined";
  let stopWatching: (() => void) | null = null;
  if (watchVisibility) {
    stopWatching = onPageVisibility(onVisibility);
    window.addEventListener("pageshow", onPageShow);
  }
  attach();

  return () => {
    closed = true;
    if (pauseTimer) clearTimeout(pauseTimer);
    if (retryTimer) clearTimeout(retryTimer);
    if (staleTimer) clearTimeout(staleTimer);
    if (answerTimer) clearTimeout(answerTimer);
    if (watchVisibility) {
      stopWatching?.();
      window.removeEventListener("pageshow", onPageShow);
    }
    detach();
  };
}
