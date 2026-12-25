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

/** The wind takes it: a leaning edge goes over the picture from left to right. */
const blowsAway = (durationMs: number): MotionSpec => ({
  keyframes: [
    { clipPath: "polygon(-300px 0, 2700px 0, 2700px 100%, -600px 100%)" },
    { clipPath: "polygon(2300px 0, 2700px 0, 2700px 100%, 2000px 100%)" },
  ],
  durationMs,
  easing: LEAVE,
});

export const MOTIONS: BroadcastPackage["motion"] = {
  scoreBug: { exit: shuts(300) },
  sting: { exit: blowsAway(340) },
  matchIntro: { exit: blowsAway(350) },
  sponsors: {
    exit: {
      keyframes: [{ clipPath: "polygon(1000px 0, 1920px 0, 1920px 100%, 640px 100%)" }, { clipPath: "polygon(1900px 0, 1920px 0, 1920px 100%, 1540px 100%)" }],
      durationMs: 280,
      easing: LEAVE,
    },
  },
  ticker: { exit: { keyframes: [{ transform: "none" }, { transform: "translateY(52px)" }], durationMs: 240, easing: LEAVE } },
};
