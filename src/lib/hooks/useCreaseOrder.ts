"use client";

import { useState } from "react";
import { creaseOrder, type Faced, type Id, type Known, type Seats } from "~/lib/crease-order";

/**
 * `creaseOrder` for a screen that is scored on: once two are shown, whoever
 * stays in keeps their row, whatever is known of the innings by then.
 */
export function useCreaseOrder(
  innings: (Known & { id?: string }) | null | undefined,
  strikerId: Id,
  nonStrikerId: Id,
  thisOver?: readonly Faced[],
): Seats {
  const [last, setLast] = useState<{ innings?: string; seats: Seats }>({ seats: [null, null] });
  const stays = (id: string | null) => id !== null && (id === strikerId || id === nonStrikerId);
  const shown = last.innings === innings?.id && last.seats.some(stays) ? last.seats : null;
  const seats = creaseOrder(innings, strikerId, nonStrikerId, thisOver, shown);
  if (last.innings !== innings?.id || last.seats[0] !== seats[0] || last.seats[1] !== seats[1]) {
    setLast({ innings: innings?.id, seats });
  }
  return seats;
}
