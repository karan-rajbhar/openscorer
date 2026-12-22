import type { Innings, Match } from "~/lib/match-types";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { inningsHeading, isTwoInningsMatch } from "~/lib/multi-innings";

/**
 * "1st innings", "2nd innings", "Super over 1" (as the overlays name them);
 * a Test's third and fourth innings are each side's 2nd, "(f/o)" marked.
 */
export function inningsName(
  match: Pick<Match, "innings_per_side">,
  innings: Pick<Innings, "innings_number" | "follow_on">,
): string {
  const n = innings.innings_number;
  if (isSuperOverInnings(match, n) && !isTwoInningsMatch(match)) {
    return `Super over ${Math.ceil((n - 2) / 2)}`;
  }
  return inningsHeading(match, innings);
}
