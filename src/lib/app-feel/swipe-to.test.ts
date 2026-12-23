import { describe, expect, it } from "vitest";
import { followed, turnedTo } from "../../../mobile/src/ui/swipe-to";

const WIDE = 400;

describe("a finger along a page with tabs, in the phone app", () => {
  it("opens the tab beside it, on the side the finger came from", () => {
    expect(turnedTo(1, 4, -150, 0, WIDE)).toBe(2);
    expect(turnedTo(1, 4, 150, 0, WIDE)).toBe(0);
  });

  it("opens it for a short flick, and not for a short drag", () => {
    expect(turnedTo(0, 4, -45, -0.9, WIDE)).toBe(1);
    expect(turnedTo(0, 4, -45, -0.1, WIDE)).toBeNull();
  });

  it("stays when the finger went back before it was lifted", () => {
    expect(turnedTo(0, 4, -200, 0.8, WIDE)).toBeNull();
  });

  it("has nothing before the first tab or after the last, and gives a little there", () => {
    expect(turnedTo(0, 4, 300, 1, WIDE)).toBeNull();
    expect(turnedTo(3, 4, -300, -1, WIDE)).toBeNull();
    expect(Math.abs(followed(0, 4, 112))).toBeLessThan(Math.abs(followed(1, 4, 112)) / 3);
  });

  it("moves the page from where it lay, without a jump", () => {
    expect(followed(1, 4, 12)).toBeCloseTo(0);
    expect(followed(1, 4, -13)).toBeCloseTo(-1);
  });
});
