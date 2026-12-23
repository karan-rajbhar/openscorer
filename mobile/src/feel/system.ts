import type { Feel } from "./patterns";

/** Of `AndroidHaptics` in `expo-haptics`, said here so tests need no phone code. */
export type SystemFeel =
  | "Virtual_Key" | "Context_Click" | "Clock_Tick" | "Segment_Tick" | "Segment_Frequent_Tick"
  | "Toggle_On" | "Toggle_Off" | "Long_Press" | "Confirm" | "Reject";

/** Since which Android there is a better one, that, and what older phones get. */
type Since = readonly [version: number, now: SystemFeel, before: SystemFeel];
const DONE: Since = [30, "Confirm", "Virtual_Key"];
const REFUSED: Since = [30, "Reject", "Long_Press"];

/**
 * Android's own feedback for each feel. The phone's maker made it crisp, and
 * it follows the phone's own setting for touches; a faint pattern of ours is
 * not felt on one phone and buzzes on the next. What the match did is here
 * for motors that cannot tell strengths apart (`RESULT_FEELS`).
 */
const SYSTEM: Record<Feel, SystemFeel | Since> = {
  tap: "Context_Click",
  press: "Virtual_Key",
  key: "Virtual_Key",
  pull: "Virtual_Key",
  tick: [34, "Segment_Tick", "Clock_Tick"],
  scrub: [34, "Segment_Frequent_Tick", "Clock_Tick"],
  on: [34, "Toggle_On", "Virtual_Key"],
  off: [34, "Toggle_Off", "Clock_Tick"],
  held: "Long_Press",
  sent: DONE,
  refused: REFUSED,

  dot: "Virtual_Key",
  one: "Virtual_Key",
  two: "Virtual_Key",
  three: "Virtual_Key",
  many: "Virtual_Key",
  undo: "Virtual_Key",
  swap: "Virtual_Key",
  over: "Virtual_Key",
  four: DONE,
  six: DONE,
  innings: DONE,
  fifty: DONE,
  hundred: DONE,
  result: DONE,
  wicket: REFUSED,
  outbid: REFUSED,
  wanted: DONE,
  won: DONE,
  sold: DONE,
};

/** Chosen before it is asked for: a phone refuses one its Android does not know. */
export function systemFeel(feel: Feel, android: number): SystemFeel {
  const what = SYSTEM[feel];
  if (typeof what === "string") return what;
  const [version, now, before] = what;
  return android >= version ? now : before;
}
