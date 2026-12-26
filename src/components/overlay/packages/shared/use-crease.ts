"use client";

import { useCreaseOrder } from "~/lib/hooks/useCreaseOrder";
import type { Match } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";
import { batterNow, inningsNo, type BatterNow } from "./derive";

/**
 * The two at the crease, each in their own row for as long as they are in:
 * after a single only the mark of the strike moves, not the names. A row is
 * null while a batter is still to come, and under one who bats on alone.
 */
export function useCrease(
  state: LiveMatchState,
  match: Match | null,
): readonly [BatterNow | null, BatterNow | null] {
  const striker = batterNow(state, "striker");
  const other = batterNow(state, "non_striker");
  const innings = inningsNo(match?.innings ?? [], state.innings_number ?? 1);
  const [first, second] = useCreaseOrder(
    innings ?? { id: `innings-${state.innings_number ?? 0}` },
    striker?.id,
    other?.id,
  );
  // A live row from before ids were kept: as it comes.
  if ((striker && !striker.id) || (other && !other.id)) return [striker, other];
  const at = (id: string | null) =>
    id === null ? null : id === striker?.id ? striker : id === other?.id ? other : null;
  return state.bats_alone ? [striker, null] : [at(first), at(second)];
}
