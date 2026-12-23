/** Putting an action in the phone's queue (`~/lib/offline-queue`) from the scoring screen. */

import {
  enqueueAction,
  getPendingActions,
  isQueued,
  type AddSquadPlayerPayload,
  type QueuedAction,
} from "~/lib/offline-queue";
import { scoringPosition } from "~/lib/scoring-delta";
import { scoreBasisOf, type ScoreBasis } from "~/lib/score-basis";
import type { Snapshot, Player } from "./shown-state";

/**
 * The score `snapshot` shows: an action made on it is sent with it, and the
 * server refuses the action once the score has moved on (another phone
 * scored meanwhile), instead of recording a delivery twice.
 */
export function basisOf(snapshot: Snapshot | null | undefined): ScoreBasis | null {
  return snapshot ? scoreBasisOf(scoringPosition(snapshot.match).current) : null;
}

/** `action` entered against the score `snapshot` shows. */
export function withBasis(
  action: QueuedAction,
  snapshot: Snapshot | null | undefined,
): QueuedAction {
  const basis = basisOf(snapshot);
  return basis ? { ...action, basis } : action;
}

/** The server refused the action by its rules (sending it again cannot work). */
export function isRefused(result: { code?: string } | undefined): boolean {
  return result?.code === "action_refused";
}

/**
 * Said when the phone could not keep an action to send later: the site's
 * storage is full even after the copies of matches made room
 * (`~/lib/offline-queue`). Without it the action showed as entered and was
 * silently never sent.
 */
export const NOT_KEPT_ON_PHONE =
  "Not saved: this phone's storage for OpenScorer is full, so it could not keep that to send. Once you have signal, check the score and enter what is missing. If it happens again, free some space on the phone.";

/**
 * {@link enqueueAction}, or null when the phone could not keep it (its
 * storage full even after making room): the caller then neither shows it
 * nor reports it queued, and the scorer is told {@link NOT_KEPT_ON_PHONE}
 * (by the caller, or by the screen showing the error it returns).
 */
export function queueAction(
  ...args: Parameters<typeof enqueueAction>
): ReturnType<typeof enqueueAction> | null {
  const action = enqueueAction(...args);
  return isQueued(args[0], action.queueId) ? action : null;
}

/** A player put in a squad from this screen (`addSquadPlayer`): not a scoring action. */
export const isSquadAddition = (a: QueuedAction): boolean =>
  a.type === "addSquadPlayer";

/**
 * The players of `teamId` whose addition is still queued for this match:
 * not on the server yet, so no read of its squads has them.
 */
export function queuedAdditions(matchId: string, teamId: string): Player[] {
  return getPendingActions(matchId)
    .filter(isSquadAddition)
    .map((a) => a.payload as AddSquadPlayerPayload)
    .filter((p) => p.teamId === teamId)
    .map((p) => ({
      id: p.userId,
      team_id: p.teamId,
      user_id: p.userId,
      user: { id: p.userId, full_name: p.name },
    }));
}
