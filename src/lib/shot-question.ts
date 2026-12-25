/**
 * "Where did it go?": after which ball a scorer is asked, the same on the site
 * and in the app, and what the app does with the answer. (The site asks before
 * the ball counts. In the app it counts first, and is held back from being
 * sent while the question stands: `./held-ball`.)
 */

import { heldBall, letGo } from "./held-ball";
import { getPendingActions, updateAction } from "./offline-queue";
import type { PreferencesStoreState } from "./stores/usePreferencesStore";

/**
 * Whether a ball went somewhere worth asking for. `offTheBat`: its runs as
 * `keypadBall` has them (`effectiveRuns`), so none of a wide, of byes or of leg
 * byes, and those hit off a no-ball. "boundaries": only fours and sixes.
 */
export function asksWhere(
  mode: PreferencesStoreState["wagonWheelMode"],
  offTheBat: number,
): boolean {
  if (mode === "boundaries") return offTheBat === 4 || offTheBat === 6;
  return mode === "all" && offTheBat > 0;
}

/**
 * The answer, for the ball `queueId` that is held back: it goes with the ball,
 * at once. Too late (the ball is on its way, or a later one is held back by
 * now), or for a second time, it is dropped: a shot without a place is no loss.
 */
export function sayWhere(matchId: string, queueId: string, zone: string): void {
  if (heldBall(matchId)?.queueId !== queueId) return;
  const ball = getPendingActions(matchId).find((a) => a.queueId === queueId);
  if (ball?.type === "recordBall" && !ball.sentAt) {
    const event = { ...ball.payload.event, shotZone: zone };
    updateAction(matchId, { ...ball, payload: { ...ball.payload, event } });
  }
  letGo(matchId);
}
