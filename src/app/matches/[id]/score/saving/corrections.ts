/**
 * Corrections made here, on the balls as they were read before the server
 * had them. Shown without, a ball has its old runs: corrected again from
 * there (only its bowler, say), it would get those back.
 */

import { editedBall } from "~/lib/firebase/scoring/ball-docs";
import type { BallByBallRow } from "~/lib/firebase/types";
import type {
  QueuedAction,
  SwapBattersPayload,
  UpdateBallPayload,
} from "~/lib/offline-queue";
import {
  laterBallsTo,
  overBowlerFixes,
  swapBattersFixes,
  withFixes,
} from "~/lib/scoring-correction";
import type { LoggedBall } from "../ball-correction";
import { inningsLog } from "../fix-mistake";

const CORRECTIONS: ReadonlySet<QueuedAction["type"]> = new Set([
  "updateBall",
  "swapBatters",
  "correctOverBowler",
  "undoLastBall",
]);

/** It changes balls that were there before it, or takes one away. */
export const isCorrection = (a: QueuedAction): boolean =>
  CORRECTIONS.has(a.type);

/** It changes balls that were there before it. */
export const changesBalls = (a: QueuedAction): boolean =>
  isCorrection(a) && a.type !== "undoLastBall";

/**
 * `balls` with `actions` made on them, as the server makes them; one they
 * hold already changes nothing.
 */
export const withCorrections = <T extends LoggedBall>(
  balls: T[],
  actions: readonly QueuedAction[],
): T[] => actions.reduce(corrected, balls);

function corrected<T extends LoggedBall>(balls: T[], a: QueuedAction): T[] {
  switch (a.type) {
    case "updateBall":
      return edited(balls, a.payload);
    case "swapBatters":
      return swapped(balls, a.payload);
    case "correctOverBowler": {
      const { inningsId, overNumber, bowlerId } = a.payload;
      const fix = overBowlerFixes(
        inningsLog(balls, inningsId),
        overNumber,
        bowlerId,
      );
      return withFixes(balls, fix?.fixes ?? []);
    }
    case "undoLastBall":
      return balls.filter((b) => b.id !== a.payload.ballId);
    default:
      return balls;
  }
}

function edited<T extends LoggedBall>(
  balls: T[],
  edit: UpdateBallPayload,
): T[] {
  const was = balls.find((b) => b.id === edit.ballId);
  if (!was) return balls;
  const now = editedBall(was as unknown as BallByBallRow, edit) as unknown as T;
  const next = balls.map((b) => (b === was ? now : b));
  const outId = now.dismissed_player_id;
  if (!edit.laterBatterId || !outId) return next;
  const later = laterBallsTo(
    inningsLog(next, was.innings_id!),
    now.id,
    outId,
    edit.laterBatterId,
  );
  const byId = new Map(later.map((b) => [b.id, b as T]));
  return next.map((b) => byId.get(b.id) ?? b);
}

function swapped<T extends LoggedBall>(
  balls: T[],
  swap: SwapBattersPayload,
): T[] {
  const { inningsId, fromBallId, toBallId, strikerId } = swap;
  const fix = swapBattersFixes(
    inningsLog(balls, inningsId),
    fromBallId,
    toBallId,
  );
  // The other one faces already: twice would be not at all.
  if (!fix || (strikerId && fix.a !== strikerId)) return balls;
  return withFixes(balls, fix.fixes);
}
