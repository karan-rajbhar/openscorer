/**
 * How a card, a lower third and a line come and go: all of them along the
 * cut. A card opens out of one blade in the middle and closes into it, a
 * lower third is drawn out from the left and back again. What stands on them
 * follows by itself (`parts.module.css`): names, then figures.
 */

import { elementMotion } from "../../motion";
import type { MotionSpec } from "../../types";
import { LEAN } from "../draw";

const HALF = Math.round(540 * LEAN);
/** The picture between the two cuts that pass `x0` and `x1` half way down. */
const between = (x0: number, x1: number) => ({ clipPath: `polygon(${x0 + HALF}px 0px, ${x1 + HALF}px 0px, ${x1 - HALF}px 1080px, ${x0 - HALF}px 1080px)` });
const [START, END] = [-HALF - 10, 1920 + HALF + 10];

const open = (from: [number, number], durationMs: number): MotionSpec => ({ keyframes: [between(...from), between(START, END)], durationMs, easing: "cubic-bezier(0.22, 0.9, 0.3, 1)" });
const close = (to: [number, number], durationMs: number): MotionSpec => ({ keyframes: [between(START, END), between(...to)], durationMs, easing: "cubic-bezier(0.35, 0.3, 0.75, 0.8)" });

const MIDDLE: [number, number] = [955, 965];
const LEFT: [number, number] = [START, START + 4];

export const PART_MOTION = {
  card: elementMotion(open(MIDDLE, 460), close(MIDDLE, 300)),
  third: elementMotion(open(LEFT, 420), close(LEFT, 280)),
  line: elementMotion(open(LEFT, 460), close(LEFT, 300)),
};
