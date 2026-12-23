/**
 * What a finger means on a sheet, a message or a button, and when a sheet's
 * window comes and goes. No phone code: tested with the site.
 */

/**
 * How what was let go of comes to rest: in about 300 ms and never past its
 * place (damping² = 4 × stiffness). It takes over the speed of the finger.
 */
export const REST = { mass: 1, stiffness: 484, damping: 44, overshootClamping: true } as const;

/** A sheet that closes is a little quicker, and goes to somewhat more than its own height: the end of a spring is slow. */
export const AWAY = { ...REST, stiffness: 576, damping: 48 } as const;
export const BELOW = 1.1;
/** By then it is out of sight. */
export const DOWN_MS = 200;

/** Pulled down past this, or past a third of a low one, a sheet closes. */
const FAR_PX = 90;
/** Thrown (px a second), it closes sooner. */
const THROWN_PX = 20;
const THROWN = 500;
/** On its way back up: they changed their mind. */
const BACK = 200;

/** How far down a sheet leans while a finger goes back (0 to 1): most of it at once, and never so far that it looks closed. */
export const leaning = (progress: number): number => 0.16 * (1 - (1 - Math.min(1, Math.max(0, progress))) ** 2);

/** Whether a sheet of this height, pulled down so far and let go at this speed, closes. */
export function closes(pulled: number, speed: number, height: number): boolean {
  "worklet";
  if (speed < -BACK) return false;
  return pulled > Math.min(FAR_PX, height / 3) || (pulled > THROWN_PX && speed > THROWN);
}

/**
 * Takes a sheet's window where `open` wants it, and returns what calls that
 * off. It comes two frames later: what changed with it is on screen first.
 * The last ball of an over changes the score and asks for the next bowler,
 * and drawing the sheet held up the score by a third of a second. It goes
 * `downMs` later, when the sheet is down.
 */
export function follow(open: boolean, there: boolean, set: (there: boolean) => void, downMs: number): (() => void) | undefined {
  if (open === there) return undefined;
  if (!open) {
    const timer = setTimeout(() => set(false), downMs);
    return () => clearTimeout(timer);
  }
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => set(true));
  });
  return () => cancelAnimationFrame(frame);
}

/** Where a message goes that is let go of here; null: it stays. */
export function putAway(dx: number, dy: number, vx: number, vy: number): "up" | "left" | "right" | null {
  "worklet";
  if (-dy > Math.abs(dx)) return vy < BACK && (dy < -THROWN_PX || vy < -THROWN) ? "up" : null;
  // Along the way it was pulled, whichever that was.
  const speed = vx * Math.sign(dx);
  const far = Math.abs(dx);
  if (speed < -BACK || !(far > FAR_PX || (far > THROWN_PX && speed > THROWN))) return null;
  return dx < 0 ? "left" : "right";
}

const TWICE_MS = 500;
let last = { path: "", at: 0 };

/** The second of two quick taps on what opens a page. */
export function tappedTwice(path: string, now = Date.now()): boolean {
  // Either way: a phone may set its clock back.
  const twice = path === last.path && Math.abs(now - last.at) < TWICE_MS;
  if (!twice) last = { path, at: now };
  return twice;
}
