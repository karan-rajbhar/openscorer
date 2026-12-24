"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { auctionOf, liveOf, poolOf, resultsOf } from "~/lib/auction/parse";
import {
  AUCTION_LIVE,
  AUCTION_POOL,
  AUCTION_RESULTS,
  AUCTIONS,
  type AuctionAction,
  type AuctionData,
  type AuctionDoc,
  type LiveDoc,
} from "~/lib/auction/types";
import { getFirebaseDb } from "~/lib/firebase/client";
import { watchDoc, type DocWatchStatus } from "~/lib/firebase/realtime";
import { sendAuctionCommand } from "./send-command";

export interface AuctionSnapshot extends AuctionData {
  /** Every document has answered once (some may not exist yet). */
  loaded: boolean;
  /**
   * The live document's connection, for a "reconnecting" note: "idle" until
   * it first answers, "connecting" once it has not for some seconds.
   */
  status: DocWatchStatus | "idle";
  /**
   * The server's clock minus this device's, in milliseconds: what the
   * lot's countdown is told by. Corrected with every live change.
   */
  offset: number;
  /** Reads everything again (a screen that suspects it is behind). */
  refresh: () => void;
}

/** A viewer's tab stops listening after a minute out of sight. */
const HIDDEN_PAUSE_MS = 60_000;
/** A silent listener is checked against the server after this long. */
const STALE_CHECK_MS = 3 * 60_000;
/** The longest the lot and the results are held for each other. */
const PAIR_WAIT_MS = 4_000;
/** A screen that never sleeps reads again at most this often on waking. */
const WAKE_REFRESH_MS = 10_000;

type Raw = Record<string, unknown>;
type Key = keyof AuctionData;

const TABLES: Array<[Key, string, (raw: unknown) => unknown]> = [
  ["auction", AUCTIONS, auctionOf],
  ["pool", AUCTION_POOL, poolOf],
  ["results", AUCTION_RESULTS, resultsOf],
  ["live", AUCTION_LIVE, liveOf],
];

/**
 * Whether the lot and the results belong together. They arrive through
 * separate listeners: right after a sale one of them is a moment ahead,
 * and shown together they would put the sold player back in "to come".
 * `results_version` 0 is a live document from before it was kept;
 * `givenUp` the results version this screen stopped waiting for.
 */
function paired(data: AuctionData, givenUp: number | null): boolean {
  const { live, results } = data;
  if (!live || !results || live.results_version === 0) return true;
  if (live.results_version === givenUp) return true;
  return results.version === live.results_version;
}

interface State {
  /** As last heard, document by document. */
  latest: AuctionData;
  /** As shown: the last lot and results that belonged together. */
  shown: AuctionData;
  loaded: boolean;
  status: DocWatchStatus | "idle";
  offset: number;
  /**
   * The results version waited for and never heard (a write this screen
   * missed): lots that name it are shown without it, as holding every
   * bid for it would leave the screen on an old lot.
   */
  givenUp: number | null;
}

function heard(state: State, key: Key, value: unknown, all: boolean): State {
  const latest = { ...state.latest, [key]: value } as AuctionData;
  const shown = paired(latest, state.givenUp)
    ? latest
    : { ...state.shown, auction: latest.auction, pool: latest.pool };
  // The server stamped this change: its clock cannot be behind that. A
  // slow arrival only makes the difference smaller, so the largest seen
  // is the best estimate (and a wrong phone clock is corrected too).
  const stamp =
    key === "live" ? Date.parse(latest.live?.updated_at ?? "") : Number.NaN;
  const offset = Number.isFinite(stamp)
    ? Math.max(state.offset, stamp - Date.now())
    : state.offset;
  return { ...state, latest, shown, offset, loaded: state.loaded || all };
}

/**
 * Follows a tournament's auction: one listener per document (a read when
 * it attaches and one per change, never a collection). `initial` is what
 * the server rendered, shown until the listeners answer; `serverNow` its
 * clock at that moment.
 *
 * `keepAwake`: never pause while hidden (the auctioneer's screen, the big
 * screen: OBS reports a visible source as hidden). Such a screen reads
 * again when it comes back to the front, as a phone that slept may have
 * lost its listeners without a word. Viewers pause after a minute out of
 * sight and catch up when they come back.
 */
export function useAuction(
  id: string,
  initial: AuctionData,
  {
    keepAwake = false,
    serverNow,
  }: { keepAwake?: boolean; serverNow?: number } = {},
): AuctionSnapshot {
  const [state, setState] = useState<State>(() => ({
    latest: initial,
    shown: initial,
    loaded: false,
    status: "idle",
    offset: serverNow === undefined ? 0 : serverNow - Date.now(),
    givenUp: null,
  }));
  const rendered = useRef(initial);
  /** Bumped to attach the listeners afresh. */
  const [round, setRound] = useState(0);
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const db = getFirebaseDb();
    const answered = new Set<Key>();
    /**
     * As this device last had them, not shown: a price of the last visit
     * would look like today's. Where nothing is shown they stand in once the
     * server is found not to answer, and the line is called down with it.
     */
    const kept = new Map<Key, () => void>();
    // Each listener says "connecting" as it starts. That is no lost line,
    // above all not when a refused tap has everything read again.
    let starting = true;
    const stops = TABLES.map(([key, table, parse]) => {
      const show = (data: Raw | null, over = true) => {
        kept.delete(key);
        answered.add(key);
        // Stored documents carry no id of their own.
        const value = data ? parse({ ...data, id }) : null;
        setState((s) =>
          heard(
            s,
            key,
            over ? value : (s.latest[key] ?? value),
            answered.size === TABLES.length,
          ),
        );
      };
      return watchDoc<Raw>(
        db,
        table,
        id,
        {
          next: (data) => show(data),
          status:
            key === "live"
              ? (status) => {
                  if (starting) return;
                  if (status === "connecting") [...kept.values()].forEach((stand) => stand());
                  setState((s) => ({ ...s, status }));
                }
              : undefined,
        },
        {
          pauseWhenHiddenMs: keepAwake ? null : HIDDEN_PAUSE_MS,
          staleCheck: key === "live" ? { afterMs: STALE_CHECK_MS } : undefined,
          stored: (copy) => {
            // Never had here, but the page came with it: that stays.
            if (!copy) return rendered.current[key] ? undefined : null;
            kept.set(key, () => show(copy, false));
            return undefined;
          },
        },
      );
    });
    starting = false;
    return () => stops.forEach((stop) => stop());
  }, [id, keepAwake, round]);

  // A pair that never completes (a write this screen missed) is not held
  // for ever: after a few seconds what was last heard is shown. The wait
  // runs from when it began, not from the last bid: bids arriving all the
  // while must not put it off.
  const waiting =
    state.latest !== state.shown && !paired(state.latest, state.givenUp);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(
      () =>
        setState((s) => ({
          ...s,
          shown: s.latest,
          givenUp: s.latest.live?.results_version ?? null,
        })),
      PAIR_WAIT_MS,
    );
    return () => clearTimeout(timer);
  }, [waiting]);

  // `serverNow` is as old as the page: seconds where that came slowly, a minute
  // where the router had kept it. The clock would show so much too much until
  // the next bid, so the server is asked for its time, once.
  const timed =
    serverNow !== undefined &&
    state.latest.auction?.rules.timer_seconds != null;
  useEffect(() => {
    if (!timed) return;
    let gone = false;
    void fetch("/api/health", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ timestamp: string }>)
      .then(({ timestamp }) => {
        const ahead = Date.parse(timestamp) - Date.now();
        if (gone || !Number.isFinite(ahead)) return;
        setState((s) => ({ ...s, offset: Math.max(s.offset, ahead) }));
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [timed]);

  useEffect(() => {
    if (!keepAwake) return;
    let last = 0;
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < WAKE_REFRESH_MS) return;
      last = Date.now();
      refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [keepAwake, refresh]);

  return {
    ...state.shown,
    loaded: state.loaded,
    status: state.status,
    offset: state.offset,
    refresh,
  };
}

/** How long a screen waits for the change it made to come back. */
const ECHO_WAIT_MS = 4_000;

export interface SendOptions {
  /**
   * Say nothing when it is refused or dropped: for what the screen sends
   * by itself (the clock running out), where a refusal only means another
   * screen got there first.
   */
  quiet?: boolean;
  /** Say it beside the buttons (`notice`), not in a toast: see `useAuctionCommands`. */
  inline?: boolean;
  /**
   * Told why, by its name (as `CommandNotice.code`), just before `send`
   * gives false, `quiet` or not. "busy": nothing was sent, as another one
   * is on its way (`AuctionCommands.busy`).
   */
  refused?: (code: string) => void;
}

export type Send = (
  action: AuctionAction,
  options?: SendOptions,
) => Promise<boolean>;

export interface AuctionCommands {
  /** Sends an action; false when it was refused or did not get through. */
  send: Send;
  /**
   * The action on its way, if any: one at a time. No longer once the auction
   * has moved on, answered or not: it is part of that, or will be refused.
   */
  busy: AuctionAction["type"] | null;
  /**
   * What this screen's own last tap did, for as long as nobody has changed
   * the auction since: a price that moved by it is no surprise (`useAim`).
   */
  own: AuctionAction["type"] | null;
  /**
   * With `inline`: what to say beside the buttons (`CommandNotice`): a tap
   * slow to get through, or why the last one was refused. Null otherwise.
   */
  notice: CommandNotice | null;
}

export interface CommandNotice {
  tone: "slow" | "error";
  text: string;
  /** Why it was refused, by its name (`errors.ts`, the route, `send-command.ts`). */
  code?: string;
}

/** How long a tap is on its way before the screen says the signal is weak. */
export const SLOW_SEND_MS = 2_500;

const SLOW_TEXT =
  "Still sending: the signal is weak. Your tap counts once, however long it takes.";
/** A tap dropped while the screen's own change (the clock's close) is out. */
const WAIT_TEXT = "One moment: the last change is still on its way. Tap again.";

/** A command without an answer yet, and what the screen showed as it went. */
interface Out {
  type: AuctionAction["type"];
  rev: number;
  lot: number | null;
  /** The screen sent it by itself. */
  quiet: boolean;
}

/**
 * Sends commands against the state on screen (`live.rev`), one at a time.
 * A tap while one is on its way is dropped, with a word saying so, and the
 * next is held until the change has come back through the listener: sent
 * sooner it would carry the old state and be refused as out of date. Once
 * the state has moved nothing is held, answered or not: a command counts only
 * against the state it was sent against, so one still out is part of the new
 * one or will be refused. A refusal is shown as a toast in the engine's own
 * words; one that says the screen is behind (`stale`) also makes it read
 * everything again.
 *
 * With `inline`, for screens whose buttons are docked at the bottom (the
 * auctioneer's, an owner's Bid): the refusal, and a tap slow to get
 * through on a weak signal, are said beside the buttons (`notice`), where
 * the eye is, rather than in a toast at the top.
 */
export function useAuctionCommands(
  id: string,
  live: LiveDoc | null,
  refresh?: () => void,
  { inline = false }: { inline?: boolean } = {},
): AuctionCommands {
  const [out, setOut] = useState<Out | null>(null);
  const [made, setMade] = useState<{
    rev: number;
    type: AuctionAction["type"];
  } | null>(null);
  // Said for the player it was about: the next one up starts clean.
  const [said, setSaid] = useState<
    (CommandNotice & { lot: number | null }) | null
  >(null);
  const lotNow = live?.lot?.seq ?? null;
  const lotRef = useRef(lotNow);
  const rev = useRef(live?.rev ?? 0);
  const inFlight = useRef<Out | null>(null);
  // Before any effect of the parts below, which may send on what they see.
  useLayoutEffect(() => {
    rev.current = live?.rev ?? 0;
    lotRef.current = lotNow;
  }, [live?.rev, lotNow]);
  const setNotice = useCallback((next: CommandNotice | null) => {
    setSaid(next && { ...next, lot: lotRef.current });
  }, []);

  const send = useCallback<Send>(
    async (action, { quiet = false, inline: here = inline, refused } = {}) => {
      const sentAt = rev.current;
      if (inFlight.current?.rev === sentAt) {
        refused?.("busy");
        if (quiet) return false;
        if (here) {
          setNotice({
            tone: "slow",
            text: inFlight.current.quiet ? WAIT_TEXT : SLOW_TEXT,
          });
        } else toast.message("Still sending the last change");
        return false;
      }
      const mine: Out = {
        type: action.type,
        rev: sentAt,
        lot: lotRef.current,
        quiet,
      };
      inFlight.current = mine;
      setOut(mine);
      // Beside the buttons only while the same player is up, and nothing
      // sent since has the word.
      const say = (next: CommandNotice | null) => {
        if (inFlight.current === mine && lotRef.current === mine.lot) {
          setNotice(next);
        }
      };
      if (!quiet) setNotice(null);
      const slow =
        here && !quiet
          ? setTimeout(() => say({ tone: "slow", text: SLOW_TEXT }), SLOW_SEND_MS)
          : undefined;
      try {
        const result = await sendAuctionCommand(id, action, sentAt);
        clearTimeout(slow);
        if (!result.ok) {
          // The screen is behind, unless it has moved since.
          if (result.code === "stale" && rev.current === sentAt) refresh?.();
          if (!quiet) {
            const { code, message: text } = result;
            if (here) say({ tone: "error", text, code });
            else toast.error(text);
          }
          refused?.(result.code);
          return false;
        }
        if (!quiet) say(null);
        // The big screen's view does not move the state.
        if (action.type !== "screen") {
          // It was applied to the state it was sent against, so the next
          // one is its own.
          if (inFlight.current === mine) {
            setMade({ rev: sentAt + 1, type: action.type });
          }
          const until = Date.now() + ECHO_WAIT_MS;
          while (rev.current === sentAt && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 40));
          }
          // Nothing came back: the listeners may have gone quiet.
          if (rev.current === sentAt) refresh?.();
        }
        return true;
      } finally {
        clearTimeout(slow);
        if (inFlight.current === mine) {
          inFlight.current = null;
          setOut(null);
        }
      }
    },
    [id, inline, refresh, setNotice],
  );

  const busy = out && out.rev === (live?.rev ?? 0) ? out.type : null;
  const notice =
    said && said.lot === lotNow && (busy || said.tone === "error")
      ? { tone: said.tone, text: said.text, code: said.code }
      : null;
  const own = made && made.rev === live?.rev ? made.type : null;
  return { send, busy, own, notice };
}

/**
 * Seconds left on the lot's clock, by the server's time (`offsetMs` is the
 * server's clock minus this device's, `AuctionSnapshot.offset`). Null when
 * no clock is running.
 */
export function useCountdown(
  deadline: string | null | undefined,
  offsetMs: number,
): number | null {
  // The clock is outside React: it ticks, and the seconds left are read
  // from it. Nothing is shown while the server's HTML is taken over, so
  // the two never disagree about the second.
  const subscribe = useCallback(
    (tick: () => void) => {
      if (!deadline) return () => undefined;
      const timer = setInterval(tick, 250);
      return () => clearInterval(timer);
    },
    [deadline],
  );
  const secondsLeft = useCallback(() => {
    if (!deadline) return null;
    const ms = Date.parse(deadline) - (Date.now() + offsetMs);
    return Math.max(0, Math.ceil(ms / 1_000));
  }, [deadline, offsetMs]);
  return useSyncExternalStore(subscribe, secondsLeft, () => null);
}

/** How long a failed try to close a lot waits before the next. */
const CLOSE_RETRY_MS = 2_000;

/**
 * Sells (or passes) by itself when the lot's clock runs out, where the
 * rules say so. The auctioneer's screen sends it at once (`delayMs` 0); an
 * owner's phone waits a little first, so it only steps in when the
 * auctioneer's has not. The server checks the clock itself and takes one:
 * the rest are refused, which is said to nobody. While the lot stays open
 * at zero it is tried again.
 */
export function useAutoClose(
  auction: AuctionDoc | null,
  live: LiveDoc | null,
  seconds: number | null,
  send: Send,
  enabled: boolean,
  delayMs = 0,
): void {
  const lot = live?.lot ?? null;
  const due =
    enabled &&
    auction?.rules.auto_close === true &&
    live?.status === "live" &&
    lot !== null &&
    seconds === 0;
  // The lot as it stands: a bid or an undo is another clock.
  const key = lot ? `${lot.seq}:${lot.bids}:${lot.deadline}` : null;
  useEffect(() => {
    if (!due || key === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = (wait: number) => {
      timer = setTimeout(() => {
        void send({ type: "close" }, { quiet: true }).then((closed) => {
          if (!closed && !cancelled) attempt(CLOSE_RETRY_MS);
        });
      }, wait);
    };
    attempt(delayMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [due, key, send, delayMs]);
}
