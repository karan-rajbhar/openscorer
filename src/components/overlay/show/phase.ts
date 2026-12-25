/**
 * Where a match is, for a stream that runs by itself. Finer than the score
 * bar's `overlayPhaseOf`: a break lasts until the next pair and the bowler are
 * named, and play stops for tea or rain too. Pure.
 */

import { overlayPhaseOf } from "../packages/shared/facts";
import type { LiveMatchState } from "../types";

export type ShowPhase = "pre" | "play" | "pause" | "break" | "done";

/** The pair (or a last batter alone) and the bowler are named. */
const everybodyNamed = (s: LiveMatchState) =>
  !!s.striker_id && (!!s.non_striker_id || !!s.bats_alone) && !!s.bowler_id;

/** `announced`: the producer has said that play has stopped (rain, drinks). */
export function showPhaseOf(state: LiveMatchState, announced = false): ShowPhase {
  const phase = overlayPhaseOf(state);
  if (phase === "done" || phase === "pre") return phase;
  if (state.innings_completed || state.status === "innings_break") return "break";
  const begun = !!state.total_balls || !!state.this_over_balls;
  if (!begun && !everybodyNamed(state)) {
    return (state.innings_number ?? 1) > 1 ? "break" : "pre";
  }
  return announced || state.play_break ? "pause" : "play";
}
