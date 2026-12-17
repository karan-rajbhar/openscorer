"use client";

import { useEffect } from "react";

/**
 * How often the scoring screen touches the server while a match is on.
 * Under the 10 s after which Chrome questions an idle HTTP/2 connection,
 * and under the shortest quiet spell that lost a save on a real phone
 * (an innings break of about 10 s, 12 Dec 2026).
 */
export const KEEP_WARM_MS = 4_000;

/** A request that gets no answer for this long is given up. */
const KEEP_WARM_TIMEOUT_MS = 15_000;

/**
 * Keeps the phone's connection to the server in use while a scorer has the
 * scoring screen open: a tiny request every few seconds, while the screen
 * is visible and the phone online, and one at once when either comes back.
 *
 * Why: a phone's connection can die silently while nothing is sent (a
 * mobile network dropping an idle connection). The next save then goes out
 * on the dead connection and gets no answer until the browser gives up on
 * it (about 10 s in Chrome) or the app does (`replayTimeoutMs`), and every
 * ball scored meanwhile waits behind it. On 12 Dec 2026 the first saves
 * after the toss, the innings break and a pause waited 3 to 14 s, while
 * balls scored in quick succession were saved in about 0.3 s. Kept in use,
 * the connection does not go idle. It also keeps a server instance running
 * during play, so a save does not wait for one to start.
 *
 * The request is `/api/health` (no database read), sent the way the
 * scoring requests are (same origin, with credentials), so it goes over the
 * same connection. One at a time: on a connection that does not answer they
 * would only pile up.
 */
export function useKeepConnectionWarm(
  enabled: boolean,
  intervalMs: number = KEEP_WARM_MS,
): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let inFlight = false;
    let stopped = false;

    const touch = () => {
      if (stopped || inFlight) return;
      if (document.visibilityState !== "visible") return;
      if (navigator.onLine === false) return;
      inFlight = true;
      const controller = new AbortController();
      const timer = window.setTimeout(
        () => controller.abort(),
        KEEP_WARM_TIMEOUT_MS,
      );
      void fetch("/api/health", {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      })
        .then((res) => res.body?.cancel())
        .catch(() => undefined)
        .finally(() => {
          window.clearTimeout(timer);
          inFlight = false;
        });
    };

    const interval = window.setInterval(touch, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") touch();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", touch);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", touch);
    };
  }, [enabled, intervalMs]);
}
