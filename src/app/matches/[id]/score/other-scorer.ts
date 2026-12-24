import type { LiveLastChange } from "~/lib/hooks/useLiveState";

/** How long after another scorer's last change the notice stays up. */
export const OTHER_SCORER_WINDOW_MS = 2 * 60 * 1000;

/**
 * How long another scorer's correction stays up: longer than a ball, as it
 * changes what this screen showed before (docs/scoring-corrections.md, 1.5).
 */
export const CORRECTION_WINDOW_MS = 10 * 60 * 1000;

export const windowOf = (change: LiveLastChange | null) =>
  change?.correction ? CORRECTION_WINDOW_MS : OTHER_SCORER_WINDOW_MS;

/**
 * The latest ball-log change when it was made by someone other than
 * `userId` within its window before `now` (two minutes; ten for a
 * correction), else null.
 */
export function otherScorerChange(
  change: LiveLastChange | null,
  userId: string | null | undefined,
  now: number,
  windowMs: number = windowOf(change),
): LiveLastChange | null {
  if (!change || !userId || change.uid === userId) return null;
  const at = Date.parse(change.at);
  if (!Number.isFinite(at) || now - at >= windowMs) return null;
  return change;
}
