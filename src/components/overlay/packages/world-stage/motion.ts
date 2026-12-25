/**
 * How things leave. How they come is in the style sheet, part by part: the
 * ground first, then names, then figures.
 */
import type { ElementMotion, OverlayElementId } from "../types";

const IN = "cubic-bezier(0.6, 0, 0.9, 0.3)";

/** The ribbon runs back into the plate, and the plate closes. */
const close: ElementMotion = {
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

export const motion: Partial<Record<OverlayElementId, ElementMotion>> = { scoreBug: close, sting: close };
