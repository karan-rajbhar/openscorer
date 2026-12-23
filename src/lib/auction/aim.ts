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
