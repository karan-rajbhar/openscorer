import type { ElementMotion, OverlayElementId } from "../types";

const LEAVE = "cubic-bezier(0.3, 0, 0.8, 0.7)";
/** An edge with the look's lean runs over the picture and takes the graphic with it. */
const wiped: ElementMotion = {
  exit: {
    keyframes: [{ clipPath: "polygon(0% 0%, 116% 0%, 101% 100%, -15% 100%)" }, { clipPath: "polygon(116% 0%, 116% 0%, 101% 100%, 101% 100%)" }],
    durationMs: 300,
    easing: LEAVE,
  },
};

/** How the look's own graphics leave. They come by themselves, piece by piece. */
export const OWN_MOTION: Partial<Record<OverlayElementId, ElementMotion>> = {
  scoreBug: wiped,
  sting: wiped,
  matchIntro: wiped,
  sponsors: wiped,
  ticker: {
    enter: { keyframes: [{ transform: "translateY(44px)" }, { transform: "none" }], durationMs: 350 },
    exit: { keyframes: [{ transform: "none" }, { transform: "translateY(44px)" }], durationMs: 250, easing: LEAVE },
  },
};
