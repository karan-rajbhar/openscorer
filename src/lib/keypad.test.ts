import { describe, expect, it } from "vitest";
import { armedPrompt, keyCaption, keypadBall, RUN_KEYS } from "./keypad";

describe("keypadBall", () => {
  it("records runs off the bat", () => {
    expect(keypadBall(4, null)).toEqual({ effectiveRuns: 4, extra: undefined });
  });

  it("counts the wide itself, and the runs run on it, as wides", () => {
    expect(keypadBall(0, "wide").extra).toEqual({ type: "wide", runs: 1 });
    expect(keypadBall(2, "wide")).toEqual({
      effectiveRuns: 0,
      extra: { type: "wide", runs: 3 },
    });
  });

  it("gives a no-ball's runs to the batter, unless they were byes", () => {
    expect(keypadBall(4, "no_ball")).toEqual({
      effectiveRuns: 4,
      extra: { type: "no_ball", runs: 1 },
    });
    expect(keypadBall(2, "no_ball", "leg_bye")).toEqual({
      effectiveRuns: 0,
      extra: { type: "no_ball", runs: 3, noBallRuns: "leg_bye" },
    });
    expect(keypadBall(0, "no_ball", "bye").extra).toEqual({
      type: "no_ball",
      runs: 1,
    });
  });

  it("gives byes and leg byes to nobody", () => {
    expect(keypadBall(3, "bye")).toEqual({
      effectiveRuns: 0,
      extra: { type: "bye", runs: 3 },
    });
  });
});

describe("keyCaption", () => {
  it("names the ball each key records", () => {
    expect(RUN_KEYS.map((r) => keyCaption(r, null))).toEqual([
      "Dot", "", "", "", "Four", "Six", "Five",
    ]);
    expect(keyCaption(0, "wide")).toBe("wd");
    expect(keyCaption(2, "wide")).toBe("wd+2");
    expect(keyCaption(2, "no_ball")).toBe("nb+2");
    expect(keyCaption(2, "no_ball", "bye")).toBe("nb+2b");
    expect(keyCaption(1, "leg_bye")).toBe("lb1");
  });

  it("offers no 0 for byes", () => {
    expect(keyCaption(0, "bye")).toBeNull();
    expect(keyCaption(0, "leg_bye")).toBeNull();
  });
});

describe("armedPrompt", () => {
  it("says a free hit follows only where there are free hits", () => {
    expect(armedPrompt("no_ball", "bat", true)).toContain("Free hit next");
    expect(armedPrompt("no_ball", "bat", false)).not.toContain("Free hit");
    expect(armedPrompt(null, "bat", true)).toBeNull();
  });
});
