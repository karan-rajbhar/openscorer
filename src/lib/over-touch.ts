/**
 * A touch on a chart of overs, on the site and in the phone app: which over it
 * means, and where the card with what happened in it lies.
 */
import type { OverStories } from "./ball-feed";

type Sides = readonly { stories: OverStories }[];

/** The overs somebody batted in, in order. */
export const oversTold = (sides: Sides): number[] =>
  [...new Set(sides.flatMap((s) => [...s.stories.keys()]))].sort(
    (a, b) => a - b,
  );

/** The one of them nearest to `at`, which is an over and a part of it; null where nobody batted. */
export const overNear = (told: readonly number[], at: number): number | null =>
  told.reduce<number | null>(
    (near, o) =>
      near === null || Math.abs(o - at) < Math.abs(near - at) ? o : near,
    null,
  );

/** One on from `over`, or one back; before the first is none. */
export function stepOver(
  told: readonly number[],
  over: number | null,
  by: 1 | -1,
): number | null {
  const next = told[(over === null ? -1 : told.indexOf(over)) + by];
  return next ?? (by > 0 ? (told.at(-1) ?? null) : null);
}

/** About as many letters, or balls, fill a line of the card. */
const [LETTERS, BALLS] = [38, 10];

/**
 * The over with most to tell. While a finger slides the card is as high as
 * this one needs, so that it does not jump from over to over.
 */
export function fullestOver(told: readonly number[], sides: Sides): number {
  const lines = (over: number) =>
    sides.reduce((n, { stories }) => {
      const o = stories.get(over);
      if (!o) return n;
      const events = o.events.map((e) => Math.ceil(e.text.length / LETTERS));
      return (
        n +
        2 +
        Math.ceil(o.balls.length / BALLS) +
        events.reduce((a, b) => a + b, 0)
      );
    }, 0);
  return told.reduce((full, o) => (lines(o) > lines(full) ? o : full));
}

/*
 * The card lies over what is above the chart and points down at the over. With
 * less room it covers the chart's top, as long as that is above the finger; it
 * goes to the other side of the chart only when the finger would be on it.
 * All in px from the chart's top left corner.
 */

/** What the page shows, from under its head and tabs: above the chart, or left of it, is below zero. */
export interface Seen {
  left: number;
  right: number;
  top: number;
}

export interface Place {
  left: number;
  wide: number;
  /** The tip under it, from its left edge; null on the other side of the chart. */
  tip: number | null;
  /** Its top; null: it ends `TIP_PX` above the chart, and grows upwards. */
  top: number | null;
}

/** Between the card and the chart: the tip. */
export const TIP_PX = 8;
/** Between the card and the edge of the screen. */
const EDGE_PX = 8;
/** At the usual size of text a wicket is one line. */
const WIDE_PX = 300;
/** Six balls are still one line. */
const NARROW_PX = 200;
/** Half a finger. */
const FINGER_PX = 28;

const fitsAbove = (tall: number, seen: Seen) =>
  tall + TIP_PX + EDGE_PX <= -seen.top;

/** Whether a card `tall` px high would lie under a finger at `y`, as high up as the page lets it. */
export const underFinger = (tall: number, seen: Seen, y: number): boolean =>
  !fitsAbove(tall, seen) && seen.top + EDGE_PX + tall > y - FINGER_PX;

/** `x`: the over's. `large`: by how much text is drawn larger. `aside`: on the other side of the chart. */
export function placeOf({
  x,
  seen,
  large,
  tall,
  aside,
}: {
  x: number;
  seen: Seen;
  large: number;
  tall: number;
  aside: boolean;
}): Place {
  const from = seen.left + EDGE_PX;
  const room = seen.right - EDGE_PX - from;
  const most = Math.min(WIDE_PX * large, room);
  const wide = aside
    ? Math.min(most, Math.max(NARROW_PX * large, room / 2 - FINGER_PX))
    : most;
  const end = from + room - wide;
  const left = aside
    ? x > from + room / 2
      ? from
      : end
    : Math.max(from, Math.min(end, x - wide / 2));
  return {
    left,
    wide,
    tip: aside ? null : x - left,
    top: fitsAbove(tall, seen) ? null : seen.top + EDGE_PX,
  };
}
