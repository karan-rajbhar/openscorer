/** How each graphic comes and goes. What it does inside (letters that rise, a wave) is in its own styles. */

import type { BroadcastPackage, MotionSpec } from "../types";

const LEAVE = "cubic-bezier(0.5, 0, 0.8, 0.5)";

/** Both ends come together in the middle, as leaning as the S. */
const shuts = (durationMs: number): MotionSpec => ({
  keyframes: [
    { clipPath: "polygon(60px 0, 1890px 0, 1850px 100%, 20px 100%)" },
    { clipPath: "polygon(980px 0, 980px 0, 940px 100%, 940px 100%)" },
  ],
  durationMs,
  easing: LEAVE,
});

export const MOTIONS: BroadcastPackage["motion"] = {
  scoreBug: { exit: shuts(300) },
};
