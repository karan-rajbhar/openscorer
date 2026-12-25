import type { ElementMotion, OverlayElementId } from "../types";

/**
 * How what this look draws by hand leaves. Coming in is in the drawings
 * themselves: one thing after the other. Going, the whole of it is wiped away
 * along the cut.
 */
const wipe = (durationMs: number): ElementMotion["exit"] => ({
  keyframes: [{ clipPath: "polygon(0 0, 2424px 0, 1920px 1080px, -504px 1080px)" }, { clipPath: "polygon(2424px 0, 2424px 0, 1920px 1080px, 1920px 1080px)" }],
  durationMs,
  easing: "cubic-bezier(0.6, 0, 0.8, 0.5)",
});

export const OWN_MOTION: Partial<Record<OverlayElementId, ElementMotion>> = {
  scoreBug: { exit: wipe(300) },
  sting: { exit: wipe(320) },
  matchIntro: { exit: wipe(340) },
  sponsors: { exit: { keyframes: [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: "translateX(120px)" }], durationMs: 240, easing: "ease-in" } },
  ticker: {
    enter: { keyframes: [{ transform: "translateY(44px)" }, { transform: "translateY(0)" }], durationMs: 300, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    exit: { keyframes: [{ transform: "translateY(0)" }, { transform: "translateY(44px)" }], durationMs: 240, easing: "ease-in" },
  },
};
