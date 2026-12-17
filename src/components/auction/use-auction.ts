"use client";

import {
  useCallback,
  useEffect,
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
import { sendAuctionCommand, type SendResult } from "./send-command";

export interface AuctionSnapshot extends AuctionData {
  /** Every document has answered once (some may not exist yet). */
  loaded: boolean;
  /** The live document's connection: what a "reconnecting" note follows. */
  status: DocWatchStatus | "idle";
}

/** A viewer's tab stops listening after a minute out of sight. */
const HIDDEN_PAUSE_MS = 60_000;
/** A silent listener is checked against the server after this long. */
const STALE_CHECK_MS = 3 * 60_000;

type Raw = Record<string, unknown>;
type Key = keyof AuctionData;

const TABLES: Array<[Key, string, (raw: unknown) => unknown]> = [
  ["auction", AUCTIONS, auctionOf],
  ["pool", AUCTION_POOL, poolOf],
  ["results", AUCTION_RESULTS, resultsOf],
  ["live", AUCTION_LIVE, liveOf],
];

/**
 * Follows a tournament's auction: one listener per document (a read when
 * it attaches and one per change, never a collection). `initial` is what
 * the server rendered, shown until the listeners answer.
 *
 * `keepAwake`: never pause while hidden (the auctioneer's screen, the big
 * screen: OBS reports a visible source as hidden). Viewers pause after a
 * minute out of sight and catch up when they come back.
 */
export function useAuction(
  id: string,
  initial: AuctionData,
  { keepAwake = false }: { keepAwake?: boolean } = {},
): AuctionSnapshot {
  const [snap, setSnap] = useState<AuctionSnapshot>({
    ...initial,
    loaded: false,
    status: "idle",
  });

  useEffect(() => {
    const db = getFirebaseDb();
    const heard = new Set<Key>();
    const stops = TABLES.map(([key, table, parse]) =>
      watchDoc<Raw>(
        db,
        table,
        id,
        {
          // Stored documents carry no id of their own.
          next: (data) => {
            heard.add(key);
            setSnap((s) => ({
              ...s,
              [key]: data ? parse({ ...data, id }) : null,
              loaded: heard.size === TABLES.length,
            }));
          },
          status:
            key === "live"
              ? (status) => setSnap((s) => ({ ...s, status }))
              : undefined,
        },
        {
          pauseWhenHiddenMs: keepAwake ? null : HIDDEN_PAUSE_MS,
          staleCheck: key === "live" ? { afterMs: STALE_CHECK_MS } : undefined,
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [id, keepAwake]);

  return snap;
}

/** How long a screen waits for the change it made to come back. */
const ECHO_WAIT_MS = 4_000;

export interface AuctionCommands {
  /** Sends an action; false when it was refused or did not get through. */
  send: (action: AuctionAction) => Promise<boolean>;
  /** The action on its way, if any: one at a time. */
  busy: AuctionAction["type"] | null;
}

/**
 * Sends commands against the state on screen (`live.rev`), one at a time.
 * A tap while one is on its way is dropped, and the next is held until the
 * change has come back through the listener: sent sooner it would carry
 * the old state and be refused as out of date. A refusal is shown as a
 * toast in the engine's own words.
 */
export function useAuctionCommands(
  id: string,
  live: LiveDoc | null,
  onRefused?: (result: Extract<SendResult, { ok: false }>) => void,
): AuctionCommands {
  const [busy, setBusy] = useState<AuctionAction["type"] | null>(null);
  const rev = useRef(live?.rev ?? 0);
  const inFlight = useRef(false);
  useEffect(() => {
    rev.current = live?.rev ?? 0;
  }, [live?.rev]);

  const send = useCallback(
    async (action: AuctionAction): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      setBusy(action.type);
      const sentAt = rev.current;
      try {
        const result = await sendAuctionCommand(id, action, sentAt);
        if (!result.ok) {
          if (onRefused) onRefused(result);
          else toast.error(result.message);
          return false;
        }
        // The big screen's view does not move the state.
        if (action.type !== "screen") {
          const until = Date.now() + ECHO_WAIT_MS;
          while (rev.current === sentAt && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 40));
          }
        }
        return true;
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [id, onRefused],
  );

  return { send, busy };
}

/**
 * Seconds left on the lot's clock, by the server's time (`offsetMs` is the
 * server's clock minus this device's, from the page's first render). Null
 * when no clock is running.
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

/**
 * Sells (or passes) by itself when the lot's clock runs out, where the
 * rules say so. Any screen that may (`enabled`: the auctioneer's, an
 * owner's) sends it; the server checks the clock itself and takes one.
 */
export function useAutoClose(
  auction: AuctionDoc | null,
  live: LiveDoc | null,
  seconds: number | null,
  send: (action: AuctionAction) => Promise<boolean>,
  enabled: boolean,
): void {
  const sent = useRef<string | null>(null);
  useEffect(() => {
    const lot = live?.lot;
    if (!enabled || !auction?.rules.auto_close) return;
    if (!lot || live.status !== "live" || seconds !== 0) return;
    const key = `${lot.seq}:${lot.bids}:${lot.deadline}`;
    if (sent.current === key) return;
    sent.current = key;
    void send({ type: "close" });
  }, [auction, live, seconds, send, enabled]);
}
