/** How cards and lower thirds go: the wind takes them, along the S. How they come is in their own styles. */

import type { ElementMotion } from "../../types";

const LEAVE = "cubic-bezier(0.5, 0, 0.8, 0.5)";

const goes = (from: string, to: string, durationMs: number): ElementMotion => ({ exit: { keyframes: [{ clipPath: `polygon(${from})` }, { clipPath: `polygon(${to})` }], durationMs, easing: LEAVE } });

/** Back to where it came from: its left end. */
const shut = goes("0 0, 2060px 0, 1920px 100%, 0 100%", "0 0, 140px 0, 0 100%, 0 100%", 300);

export const PART_MOTIONS = { card: goes("0 0, 2500px 0, 1920px 100%, 0 100%", "0 0, 580px 0, 0 100%, 0 100%", 340), third: shut, line: shut };
