import { useState } from "react";
import type { MatchMove, PlannedMatch } from "~/lib/timetable-moves";

/**
 * Sends new times, and keeps the matches as they stood then. Where only some
 * of them went, or the answer was lost, the same is sent when it is tried
 * again: from the times the page has by then they would be moved twice. One
 * that has begun meanwhile is left out.
 */
export function useAsSent<M extends PlannedMatch>(
  now: readonly M[],
  send: (moves: MatchMove[]) => void,
) {
  const [sent, setSent] = useState<readonly M[] | null>(null);
  const toCome = now.filter((m) => m.status === "scheduled").map((m) => m.id);
  const matches = sent?.filter((m) => toCome.includes(m.id)) ?? now;
  const save = (moves: MatchMove[]) => {
    setSent(matches);
    send(moves);
  };
  return { matches, save };
}
