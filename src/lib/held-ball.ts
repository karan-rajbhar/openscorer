/**
 * The ball a scoring page holds back from being sent for some seconds, while
 * it asks where the shot went. The ball counts and is in the queue on the
 * device (`~/lib/offline-queue`) before it is held, and nothing written says
 * that it is: an app that was closed or killed meanwhile sends it like any
 * other. Whatever is queued after it ends the hold, so it is always the last,
 * and nothing passes it.
 */

import type { QueuedRecordBall } from "./offline-queue";
import { ownerOf } from "./queue-owner";

/** How long it waits for an answer: a question nobody has time for goes by itself. */
export const HOLD_MS = 10_000;

/** The balls held back now, by match. */
const held = new Map<string, { ball: QueuedRecordBall; timer: ReturnType<typeof setTimeout> }>();
const watching = new Set<() => void>();
const tell = () => watching.forEach((hear) => hear());

/** The ball of `matchId` that is held back; null: none. */
export const heldBall = (matchId: string): QueuedRecordBall | null =>
  held.get(matchId)?.ball ?? null;

/**
 * Holds back `ball`, just put at the end of its queue. Not with its page
 * closed by then: nobody is asked, and nobody would let it go.
 */
export function holdBack(ball: QueuedRecordBall): void {
  const { matchId } = ball;
  if (!ownerOf(matchId)) return;
  clearTimeout(held.get(matchId)?.timer);
  held.set(matchId, { ball, timer: setTimeout(() => letGo(matchId), HOLD_MS) });
  tell();
}

/** Held back no longer: it goes with the next send, which is the caller's to start. */
export function endHold(matchId: string): void {
  const now = held.get(matchId);
  if (!now) return;
  clearTimeout(now.timer);
  held.delete(matchId);
  tell();
}

/** {@link endHold}, and the open scoring page sends it now. */
export function letGo(matchId: string): void {
  if (!held.has(matchId)) return;
  endHold(matchId);
  void ownerOf(matchId)?.();
}

/** Calls `listener` whenever a ball is held back or no longer is. */
export function onHold(listener: () => void): () => void {
  watching.add(listener);
  return () => void watching.delete(listener);
}
