"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  shortlistOf,
  shortlistSnapshot,
  toggleShortlisted,
  watchShortlists,
} from "~/lib/auction/shortlist";
import type { LiveLot } from "~/lib/auction/types";
import { triggerHaptic } from "~/lib/haptics";

/** Nothing on the server: the list is on the phone alone. */
const none = () => "";

/** The players this phone's owner marked in an auction, and the way to. */
export function useShortlist(auctionId: string): {
  players: ReadonlySet<string>;
  toggle: (playerId: string) => void;
} {
  const raw = useSyncExternalStore(watchShortlists, shortlistSnapshot, none);
  const players = useMemo(
    () => new Set(shortlistOf(auctionId, raw)),
    [auctionId, raw],
  );
  const toggle = useCallback(
    (playerId: string) => toggleShortlisted(auctionId, playerId),
    [auctionId],
  );
  return { players, toggle };
}

/**
 * One buzz as a player on the list comes up, for an owner looking away.
 * Not for the player already on the block when the board opens, nor for
 * one marked while they are up.
 */
export function useShortlistBuzz(
  lot: LiveLot | null,
  players: ReadonlySet<string>,
): void {
  const seq = lot?.seq ?? null;
  const wanted = lot !== null && players.has(lot.player_id);
  const last = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    const opened = last.current === undefined;
    const same = last.current === seq;
    last.current = seq;
    if (!opened && !same && wanted) triggerHaptic([60, 40, 60]);
  }, [seq, wanted]);
}
