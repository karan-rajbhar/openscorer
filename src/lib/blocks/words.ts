/** Blocking somebody, in the same words on the website and in the app. */

export interface Whom {
  id: string;
  name: string;
}

export const blockTitle = ({ name }: Whom) => `Block ${name || "this player"}?`;

/** Said before it is done. */
export const BLOCK_DOES = [
  "You no longer see them, or what they made, in searches, lists and on Home. Your own matches stay.",
  "They can no longer add you to a team, or make you a scorer, streamer or owner. Their questions do not reach you.",
  "Only whoever scores a match can still put you in it, so that the game goes on. Its scorecard stays whole.",
  "They are not told. You can unblock them at any time.",
] as const;

export const blockedNow = ({ name }: Whom) => `${name || "This player"} is blocked`;
export const unblockedNow = ({ name }: Whom) => `${name || "This player"} is no longer blocked`;

/** On the page with their names. */
export const BLOCKED_NOTE =
  "You do not see them, or what they made, in searches and lists. They cannot add you to anything but a match they score. They are not told.";
export const NOBODY_BLOCKED = "You blocked nobody";
export const NOBODY_BLOCKED_NOTE = "To block somebody, open their player page and tap the three dots.";
