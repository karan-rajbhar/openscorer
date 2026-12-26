/** How the cards and lower thirds leave. How they come is in the style sheets, part by part. */
import type { ElementMotion } from "../../types";

const IN = "cubic-bezier(0.6, 0, 0.9, 0.3)";

/** The night lifts and the card with it. */
const card: ElementMotion = {
  exit: { keyframes: [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.97)" }], durationMs: 260, easing: IN },
};

/** It runs back to where the window stands. */
const third: ElementMotion = {
  exit: {
    keyframes: [
      { clipPath: "inset(0 14% 0 0)", opacity: 1 },
      { clipPath: "inset(0 72% 0 0)", opacity: 1, offset: 0.8 },
      { clipPath: "inset(0 82% 0 0)", opacity: 0 },
    ],
    durationMs: 300,
    easing: IN,
  },
};

/** The stage closes as the bar's does. */
const line: ElementMotion = {
  exit: {
    keyframes: [
      { clipPath: "inset(0 0% 0 0%)", opacity: 1 },
      { clipPath: "inset(0 40% 0 40%)", opacity: 1, offset: 0.75 },
      { clipPath: "inset(0 50% 0 50%)", opacity: 0 },
    ],
    durationMs: 320,
    easing: IN,
  },
};

export const PART_MOTION = { card, third, line };
