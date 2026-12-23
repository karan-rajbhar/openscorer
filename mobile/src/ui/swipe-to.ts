/** Where a finger that moved sideways over a tab's page takes it. No phone code: tested with the site. */

/** Less is a finger that is not quite still. */
export const START_PX = 12;
/** A slow drag turns the page past this much of it; a flick, sooner. */
const FAR = 0.25;
const FLICK = 0.4;
const FLICK_PX = 30;
/** Past the first or last tab the page gives a little, and comes back. */
const GIVE = 0.2;

/** The tab a finger to the left (dx below 0) or right would bring, or none. */
const nextOf = (at: number, count: number, dx: number): number | null => {
  "worklet";
  const next = at + (dx < 0 ? 1 : -1);
  return next >= 0 && next < count ? next : null;
};

/** How far the page has moved with it: from nothing, not with a jump. */
export function followed(at: number, count: number, dx: number): number {
  "worklet";
  const past = Math.sign(dx) * Math.max(0, Math.abs(dx) - START_PX);
  return nextOf(at, count, dx) === null ? past * GIVE : past;
}

/** The tab to open when the finger is lifted (`vx` in px per ms); null: stay. */
export function turnedTo(at: number, count: number, dx: number, vx: number, width: number): number | null {
  "worklet";
  const flicked = Math.abs(dx) > FLICK_PX && Math.abs(vx) > FLICK && Math.sign(vx) === Math.sign(dx);
  // Brought back before it was lifted: they changed their mind.
  const back = Math.abs(vx) > FLICK && Math.sign(vx) !== Math.sign(dx);
  if (back || (!flicked && Math.abs(dx) < width * FAR)) return null;
  return nextOf(at, count, dx);
}
