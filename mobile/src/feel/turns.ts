import { lengthOf, type Feel } from "./patterns";

const PAUSE_MS = 160;

/**
 * One thing at a time in the hand: a moment waits for the ball's own feel to
 * end. The last ball of a match ends the innings and then the match while the
 * first still waits: only the later one is played.
 */
export function takeTurns(start: (feel: Feel) => void) {
  let busyUntil = 0;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const now = (feel: Feel) => {
    clearTimeout(waiting);
    busyUntil = Date.now() + lengthOf(feel);
    start(feel);
  };
  const next = (feel: Feel) => {
    clearTimeout(waiting);
    waiting = setTimeout(() => now(feel), Math.max(0, busyUntil - Date.now()) + PAUSE_MS);
  };
  return { now, next };
}
