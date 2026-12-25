"use client";

import { useEffect, useState } from "react";
import type { SponsorItem } from "./types";

/** How long each sponsor has the corner. */
export const SPONSOR_TURN_MS = 20_000;

/**
 * The sponsor whose turn it is: each for {@link SPONSOR_TURN_MS}, round and
 * round. `from` moves on when the producer asks for the next one: that one
 * is shown at once, for its whole turn.
 */
export function useSponsorTurn(
  sponsors: readonly SponsorItem[],
  from: number,
): SponsorItem | null {
  const count = sponsors.length;
  const [turn, setTurn] = useState({ from, at: 0 });
  if (turn.from !== from) setTurn({ from, at: 0 });
  useEffect(() => {
    if (count < 2) return;
    const id = setInterval(
      () => setTurn((t) => ({ ...t, at: t.at + 1 })),
      SPONSOR_TURN_MS,
    );
    return () => clearInterval(id);
  }, [count, from]);
  if (!count) return null;
  const now = turn.from === from ? turn.at : 0;
  return sponsors[(from + now) % count] ?? null;
}
