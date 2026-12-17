"use client";

import { useEffect } from "react";
import {
  isSlowWake,
  loadKeeper,
  MIN_IDLE_MS,
  networkKind,
  onRoundTrip,
  passed,
  saveKeeper,
  SLOW_WAKE_MS,
  wokeSlowly,
  type KeeperState,
} from "~/lib/connection-keeper";
import { reportClientError } from "~/lib/report-error";

/**
 * A touch that gets no answer for this long did not wake the path: it is
 * given up and sent again (a browser finds a dead connection only by
 * being asked to use it).
 */
const TOUCH_TIMEOUT_MS = 5_000;
/**
 * Between tries while the path does not answer: this, then twice as long
 * each time. A second apart for as long as it lasted was a request a
 * second on a phone that shows signal and has no data.
 */
const RETRY_MS = 1_000;
const RETRY_MAX_MS = 8_000;
/** A path that has not answered for this long is let be. */
const WAKE_GIVE_UP_MS = 45_000;
/**
 * A path let be is looked at again after this long, once, and twice as
 * long each time it still does not answer.
 */
const REST_MS = 60_000;
const REST_MAX_MS = 5 * 60_000;
/** Slow answers behind a slow one after which it is the signal, not the wake. */
const SLOW_BEHIND = 2;

/** A request that got its answer, and how long the path had been quiet. */
interface Heard {
  startedAt: number;
  endedAt: number;
  idleMs: number;
  tookMs: number;
  what: "save" | "touch";
}

/**
 * Gaps past this are not worth a line in the server log: a phone put down
 * for minutes wakes slowly on any network, and no limit here is that long.
 */
const REPORT_GAP_MS = 2 * 60_000;

/**
 * Where a slow request's time went, from the browser's own record of it:
 * the protocol, how long connecting and waiting took, and how long the
 * server itself took by its front end's count (`Server-Timing`). A wait far
 * longer than the server's own time was spent on the way to it (the
 * phone's network); one that matches it was spent in the server.
 */
function timingOf(what: Heard["what"]): string {
  try {
    const path = what === "save" ? "/api/scoring/replay" : "/api/health";
    const entries = performance
      .getEntriesByType("resource")
      .filter((e) => e.name.endsWith(path)) as PerformanceResourceTiming[];
    // The slow one: a touch's is the one before the quick one behind it.
    const entry = entries.sort((a, b) => b.duration - a.duration)[0];
    if (!entry) return "no timing";
    const connecting = Math.round(entry.connectEnd - entry.connectStart);
    const waiting = Math.round(entry.responseStart - entry.requestStart);
    const server = (entry.serverTiming ?? [])
      .map((t) => Math.round(t.duration))
      .filter((ms) => ms > 0);
    return (
      `${entry.nextHopProtocol || "?"}; connecting ${connecting} ms, waiting ${waiting} ms` +
      (server.length ? `, of which the server ${Math.max(...server)} ms` : "")
    );
  } catch {
    return "no timing";
  }
}

/**
 * Keeps the phone's connection to the server from sitting idle for longer
 * than its network tolerates, while a scorer has the scoring screen open
 * (visible, online): `/api/health` is touched only when nothing has been
 * sent for the limit `~/lib/connection-keeper` has found for this network,
 * so while balls are being scored nothing is sent at all.
 *
 * Why: on some mobile networks the first request after a quiet spell takes
 * seconds (an idle connection dropped without a word, a radio asleep on a
 * weak signal). On 12 and 17 Dec 2026 the first saves after the toss, the
 * innings break and a pause waited 3 to 14 s on a real phone, and about
 * 10 s in a reproduction, while saves in quick succession took a fraction
 * of a second. Scoring does not wait for a save, but the other scorer's
 * phone and everyone watching do.
 *
 * A touch every four seconds prevented it at the cost of some 900 requests
 * an hour and a radio that never rests, on every network. Now the gap is
 * measured: touches after a full gap that come back fine lengthen it (to a
 * touch a minute at most, which the balls themselves usually replace); a
 * request that had to wake the path shortens it. That is one that came
 * back slowly or not at all after a gap, with a quick one behind it once
 * the path answered again; a touch that gets no answer is sent again until
 * it does, since a browser finds a dead connection only by being asked to
 * use it. What is found is kept for the day, and the first slow wake of a
 * page is told to the server log with where its time went, so the next
 * report of slow saves starts from what a phone really saw.
 *
 * The touch is sent the way the scoring requests are (same origin, with
 * credentials), so it goes over the same connection. One at a time.
 */
export function useKeepConnectionWarm(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let net = networkKind();
    let state: KeeperState = loadKeeper(net);
    // The page itself just came over the connection.
    let lastAnswer = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let stopped = false;
    /**
     * A request after a gap came back slowly, or not at all: the path is
     * touched again until it answers, and the answer behind that one says
     * what it was (quick: the path had to be woken; slow: a weak signal).
     */
    let waking: {
      idleMs: number;
      what: Heard["what"];
      since: number;
      /** How long it took to get an answer again (so far, until it does). */
      tookMs: number;
      /** When the path first answered again; null: not yet. */
      answeredAt: number | null;
      slowBehind: number;
      /** The wait before the next try, while it does not answer. */
      retryMs: number;
      /**
       * Whether the gap before it says anything about the network: not
       * when the screen was off or the phone offline for part of it
       * (nothing is sent then, and a phone lets a locked page's
       * connections go).
       */
      learn: boolean;
    } | null = null;
    let reported = false;
    /** Times in a row the path was let be without having answered. */
    let rests = 0;
    /** When the screen last came back, or the phone back online. */
    let resumedAt = 0;

    const usable = () =>
      document.visibilityState === "visible" && navigator.onLine !== false;

    const learn = (next: KeeperState) => {
      const changed =
        next.limit !== state.limit ||
        next.failedAt !== state.failedAt ||
        next.failedOn !== state.failedOn;
      state = next;
      if (changed) saveKeeper(state, net);
    };

    const after = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      if (stopped || !usable()) return;
      timer = setTimeout(() => void touch(), ms);
    };
    /** The next touch: when the connection has been idle for the limit. */
    const schedule = () =>
      after(Math.max(0, lastAnswer + state.limit - Date.now()));

    /** A request got its answer. */
    const heard = (trip: Heard) => {
      rests = 0;
      if (!waking) {
        if (trip.idleMs >= MIN_IDLE_MS && trip.tookMs >= SLOW_WAKE_MS) {
          waking = {
            idleMs: trip.idleMs,
            what: trip.what,
            since: trip.startedAt,
            tookMs: trip.tookMs,
            answeredAt: trip.endedAt,
            slowBehind: 0,
            retryMs: RETRY_MS,
            learn: true,
          };
          // Straight behind it: this one says what it was.
          after(0);
          return;
        }
        if (trip.what === "touch") learn(passed(state, trip.idleMs));
        schedule();
        return;
      }
      if (!waking.learn) {
        // Warm again after the screen was off: nothing to find out.
        waking = null;
        schedule();
        return;
      }
      if (waking.answeredAt === null) {
        // The path answers again; this one rode out the wait.
        waking.answeredAt = trip.endedAt;
        waking.tookMs = trip.endedAt - waking.since;
        after(0);
        return;
      }
      // One that was waiting beside the slow one says nothing.
      if (trip.startedAt < waking.answeredAt) return;
      const slow = waking;
      if (isSlowWake(slow, trip.tookMs)) {
        waking = null;
        learn(wokeSlowly(state, slow.idleMs));
        if (!reported && slow.idleMs <= REPORT_GAP_MS) {
          reported = true;
          reportClientError({
            kind: "error",
            message:
              `Slow after idle: a ${slow.what} took ${slow.tookMs} ms after ` +
              `${Math.round(slow.idleMs / 1000)} s of quiet, the next ${trip.tookMs} ms ` +
              `(${timingOf(slow.what)}; network ${net}); ` +
              `idle limit now ${state.limit / 1000} s`,
          });
        }
        schedule();
        return;
      }
      slow.slowBehind += 1;
      if (slow.slowBehind >= SLOW_BEHIND) {
        // Slow all along: touching more often would not help.
        waking = null;
        schedule();
        return;
      }
      after(0);
    };

    /** The path is let be: one look after a rest that doubles. */
    const rest = () => {
      waking = null;
      rests += 1;
      after(
        Math.max(
          state.limit,
          Math.min(REST_MAX_MS, REST_MS * 2 ** (rests - 1)),
        ),
      );
    };

    /**
     * A touch sent after `idleMs` of quiet got no answer. `evidence`: the
     * gap before it was spent on screen and online.
     */
    const unanswered = (
      startedAt: number,
      idleMs: number,
      evidence: boolean,
    ) => {
      const now = Date.now();
      if (!waking) {
        // Still no way through since it was let be: let be again.
        if (rests > 0) return rest();
        // No gap before it: it says nothing about idling.
        if (evidence && idleMs < MIN_IDLE_MS) return schedule();
        waking = {
          idleMs,
          what: "touch",
          since: startedAt,
          tookMs: now - startedAt,
          answeredAt: null,
          slowBehind: 0,
          retryMs: RETRY_MS,
          learn: evidence,
        };
      }
      // No way through for now.
      if (now - waking.since > WAKE_GIVE_UP_MS) return rest();
      const wait = waking.retryMs;
      waking.retryMs = Math.min(RETRY_MAX_MS, wait * 2);
      after(wait);
    };

    const touch = async () => {
      if (stopped || inFlight || !usable()) return;
      inFlight = true;
      const startedAt = Date.now();
      // A gap with the screen off or the phone offline in it is no gap.
      const evidence = resumedAt <= lastAnswer;
      const idleMs = evidence ? startedAt - lastAnswer : 0;
      const controller = new AbortController();
      const giveUp = setTimeout(() => controller.abort(), TOUCH_TIMEOUT_MS);
      let answered = false;
      try {
        const res = await fetch("/api/health", {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        });
        await res.body?.cancel();
        answered = true;
      } catch {
        // No answer.
      } finally {
        clearTimeout(giveUp);
        inFlight = false;
      }
      if (stopped) return;
      const endedAt = Date.now();
      // Either way the next gap is counted from here.
      lastAnswer = endedAt;
      if (answered) {
        heard({
          startedAt,
          endedAt,
          idleMs,
          tookMs: endedAt - startedAt,
          what: "touch",
        });
      } else {
        unanswered(startedAt, idleMs, evidence);
      }
    };

    const stopHearing = onRoundTrip(({ startedAt, endedAt }) => {
      const idleMs =
        resumedAt <= lastAnswer ? Math.max(0, startedAt - lastAnswer) : 0;
      lastAnswer = Math.max(lastAnswer, endedAt);
      // With a touch on its way the two say the same thing: the touch tells.
      if (inFlight) return;
      heard({
        startedAt,
        endedAt,
        idleMs,
        tookMs: endedAt - startedAt,
        what: "save",
      });
    });

    /**
     * Back on screen, or online again: whatever was being found is
     * dropped, and the time away is not a gap the network was tried on.
     * The connection is touched at once if it sat past the limit, to have
     * it warm before the next ball.
     */
    const resume = () => {
      waking = null;
      rests = 0;
      resumedAt = Date.now();
      schedule();
    };
    // Another kind of network (wifi at home, the ground's cellular): what
    // was found for the other one says nothing about this one.
    const connection = (navigator as { connection?: EventTarget }).connection;
    const onNetwork = () => {
      const kind = networkKind();
      if (kind === net) return;
      net = kind;
      state = loadKeeper(net);
      resume();
    };

    schedule();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    connection?.addEventListener?.("change", onNetwork);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stopHearing();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      connection?.removeEventListener?.("change", onNetwork);
    };
  }, [enabled]);
}
