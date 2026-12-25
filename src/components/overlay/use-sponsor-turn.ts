"use client";

import { useEffect, useState } from "react";
import type { SponsorItem } from "./types";

/** How long each sponsor has the corner. */
export const SPONSOR_TURN_MS = 20_000;

/**
 * The sponsor whose turn it is: each for {@link SPONSOR_TURN_MS}, round and
 * round. `from` moves on by one when the producer asks for the next one: that
 * one is shown at once, for its whole turn.
 */
export function useSponsorTurn(
  sponsors: readonly SponsorItem[],
  from: number,
): SponsorItem | null {
  const count = sponsors.length;
  const [turns, setTurns] = useState(0);
  useEffect(() => {
    if (count < 2) return;
    const id = setInterval(() => setTurns((n) => n + 1), SPONSOR_TURN_MS);
    return () => clearInterval(id);
  }, [count, from]);
  return sponsors[(from + turns) % count] ?? null;
}
