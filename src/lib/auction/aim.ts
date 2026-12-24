/**
 * A key does what it said when the finger came down. In an auction what a
 * key does moves while one looks at it: somebody else's bid raises the price,
 * a sale brings the next player. A tap aimed at one price must never bid
 * another.
 */

/** A touch this soon after the key changed was aimed at what it said before. */
export const AIM_MS = 400;
/** The same after a sale and for a new player, when the whole page changes. */
export const AIM_NEW_PLAYER_MS = 700;

/** `moved`: it says something else than under the finger. `soon`: it had only just changed. */
export type Aim = "go" | "moved" | "soon";

/** A key as it stands. Times are in milliseconds, by a clock that is never set back. */
export interface AimKey {
  /** All that a tap would do, in one string: the player and the price. */
  what: string;
  /** Since when it says so; -Infinity for what it said from the start. */
  since: number;
  /** How long a change has to stand before a touch counts. */
  rest: number;
  /** The last change came from a tap on this very screen: no wait. */
  own: boolean;
}

/** A finger that came down on it. */
export interface Touch {
  what: string;
  /** What it said then had stood long enough to be what the eye was on. */
  read: boolean;
}

export const touchOn = (key: AimKey, at: number): Touch => ({
  what: key.what,
  read: key.own || at - key.since >= key.rest,
});

/** What becomes of the touch as it lifts. */
export function aimOf(key: AimKey, touch: Touch): Aim {
  if (touch.what !== key.what) return "moved";
  return touch.read ? "go" : "soon";
}
