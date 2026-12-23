import { describe, expect, it } from "vitest";
import { covered, scrollFor } from "../../../mobile/src/ui/keyboard-sums";

/** A phone 800 high, with a bar of 24 below and a keyboard of 300 above that. */
const KEYBOARD = { window: 800, bar: 24, height: 300 };

describe("the keyboard over a page of the phone app, on Android", () => {
  it("covers a page down to the edge by its height and the phone's own bar", () => {
    expect(covered(800, KEYBOARD)).toBe(324);
  });

  it("covers a tab's page by less: that ends above the tab bar", () => {
    expect(covered(800 - 104, KEYBOARD)).toBe(220);
  });

  it("covers nothing where the window did become smaller, or it floats", () => {
    expect(covered(476, KEYBOARD)).toBe(0);
    expect(covered(800, { ...KEYBOARD, height: -24 })).toBe(0);
  });

  // The page begins under a top bar of 90 and ends with the window.
  const page = { y: 90, height: 710 };
  const room = covered(800, KEYBOARD);

  it("leaves a field alone that is in sight", () => {
    expect(scrollFor({ y: 200, top: 110, height: 80 }, page, room)).toBeNull();
  });

  it("brings a covered field to just above the keyboard, however far the page was scrolled", () => {
    const to = scrollFor({ y: 600, top: 510, height: 80 }, page, room)!;
    const scrolledOn = scrollFor({ y: 500, top: 510, height: 80 }, page, room)!;
    expect(scrolledOn).toBe(to);
    const fieldEndsAt = page.y + 510 + 80 - to;
    expect(800 - room - fieldEndsAt).toBe(16);
  });

  it("does so for one that only just touches it", () => {
    expect(scrollFor({ y: 390, top: 300, height: 80 }, page, room)).not.toBeNull();
  });
});
