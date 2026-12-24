import { describe, expect, it } from "vitest";
import {
  AIM_MS,
  AIM_NEW_PLAYER_MS,
  aimOf,
  touchOn,
  type AimKey,
} from "./aim";

/** "Bid 400" for the first player, said since the clock read 1,000. */
const key = (over: Partial<AimKey> = {}): AimKey => ({
  what: "1:400",
  since: 1_000,
  rest: AIM_MS,
  own: false,
  ...over,
});
/** The finger comes down on `down` at `at`, and lifts from `up`. */
const tap = (down: AimKey, at: number, up: AimKey = down) =>
  aimOf(up, touchOn(down, at));

describe("a tap on a key whose price moves", () => {
  it("counts when the price stood there and still does", () => {
    expect(tap(key(), 1_000 + AIM_MS)).toBe("go");
    expect(tap(key({ since: -Infinity }), 0)).toBe("go");
  });

  it("does not count at a price that came while the finger was down", () => {
    const raised = key({ what: "1:500", since: 9_050 });
    expect(tap(key(), 9_000, raised)).toBe("moved");
    // Nor for the next player at the same price.
    expect(tap(key(), 9_000, key({ what: "2:400", since: 9_050 }))).toBe(
      "moved",
    );
  });

  it("does not count right after a change: the eye was on the old price", () => {
    expect(tap(key(), 1_000)).toBe("soon");
    expect(tap(key(), 1_000 + AIM_MS - 1)).toBe("soon");
  });

  it("goes by when the finger came down, not by how long it stayed", () => {
    expect(tap(key(), 1_100, key())).toBe("soon");
    // The price went up and was taken back while the finger was down: the
    // key does what it said.
    expect(tap(key(), 9_000, key({ since: 9_050 }))).toBe("go");
  });

  it("waits longer for a new player", () => {
    const next = key({ what: "2:200", rest: AIM_NEW_PLAYER_MS });
    expect(tap(next, 1_000 + AIM_MS)).toBe("soon");
    expect(tap(next, 1_000 + AIM_NEW_PLAYER_MS)).toBe("go");
  });

  it("starts no wait for a change by this screen's own tap", () => {
    expect(tap(key({ own: true }), 1_000)).toBe("go");
    // What the finger was on is still another price.
    const own = key({ what: "1:500", since: 9_050, own: true });
    expect(tap(key(), 9_000, own)).toBe("moved");
  });
});
