import { describe, expect, it } from "vitest";
import { keypadBall, type NoBallRunsKind } from "./keypad";
import { asksWhere } from "./shot-question";

// The answer itself, and what becomes of the ball: `held-ball.test.ts`.
describe("after which ball a scorer is asked where it went", () => {
  const asked = (mode: "off" | "boundaries" | "all", extra: string | null, kind?: NoBallRunsKind) =>
    [0, 1, 2, 3, 4, 5, 6, 7].filter((runs) => asksWhere(mode, keypadBall(runs, extra, kind).effectiveRuns));

  it("every run off the bat, or only fours and sixes, or none", () => {
    expect(asked("all", null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(asked("boundaries", null)).toEqual([4, 6]);
    expect(asked("off", null)).toEqual([]);
  });

  it.each(["wide", "bye", "leg_bye"])("never a %s, whatever was run", (extra) => {
    expect(asked("all", extra)).toEqual([]);
    expect(asked("boundaries", extra)).toEqual([]);
  });

  it("a no-ball that was hit, not one they ran byes on", () => {
    expect(asked("all", "no_ball")).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(asked("boundaries", "no_ball", "bat")).toEqual([4, 6]);
    expect(asked("all", "no_ball", "bye")).toEqual([]);
    expect(asked("all", "no_ball", "leg_bye")).toEqual([]);
  });
});
