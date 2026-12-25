import type { ElementMotion, OverlayElementId } from "../types";

/** The leaning edge of the look goes over the whole picture. */
const COVERED = "polygon(0% 0%, 115% 0%, 100% 100%, -15% 100%)";
const GONE = "polygon(115% 0%, 115% 0%, 100% 100%, 100% 100%)";
const LEAVE = "cubic-bezier(0.5, 0, 0.9, 0.5)";
const wiped: ElementMotion = { exit: { keyframes: [{ clipPath: COVERED }, { clipPath: GONE }], durationMs: 300, easing: LEAVE } };
/** A big picture goes the way it came: up its slope. */
const away: ElementMotion = { exit: { keyframes: [{ transform: "none", opacity: 1 }, { transform: "translate(300px, -34px)", opacity: 0 }], durationMs: 280, easing: LEAVE } };

/** How the look's own graphics leave. They come by themselves, piece by piece. */
export const OWN_MOTION: Partial<Record<OverlayElementId, ElementMotion>> = {
  scoreBug: wiped,
  sting: away,
  matchIntro: away,
  sponsors: wiped,
  ticker: {
    enter: { keyframes: [{ transform: "translateY(44px)" }, { transform: "none" }], durationMs: 350 },
    exit: { keyframes: [{ transform: "none" }, { transform: "translateY(44px)" }], durationMs: 250, easing: LEAVE },
  },
};
