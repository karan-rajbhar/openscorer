import type { OverlaySnapshots } from "~/components/overlay/types";
import { snapshotsOf } from "~/lib/overlay-state";

/**
 * A tournament match's table, leaders and next match, as the stream reads them
 * for itself: whoever runs its graphics asks only to know which of them have
 * something to show, and sends nothing. Refused: not known, so they are offered.
 */
export async function readTables(matchId: string): Promise<OverlaySnapshots | null> {
  const answer = await fetch(`/api/overlay/match/${matchId}/tables`);
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return snapshotsOf(((await answer.json()) as { snapshots?: unknown }).snapshots) ?? null;
}
