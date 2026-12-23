import { describe, expect, it } from "vitest";
import {
  CORRECTION_WINDOW_MS,
  OTHER_SCORER_WINDOW_MS,
  otherScorerChange,
} from "./other-scorer";

const NOW = Date.parse("2026-10-17T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("otherScorerChange", () => {
  const change = { uid: "u2", name: "Ben Ito", at: ago(30_000) };

  it("is the change when another scorer made it within the window", () => {
    expect(otherScorerChange(change, "u1", NOW)).toBe(change);
  });

  it("is null for the viewer's own change, a stale one, or no user", () => {
    expect(otherScorerChange(change, "u2", NOW)).toBeNull();
    expect(
      otherScorerChange(
        { ...change, at: ago(OTHER_SCORER_WINDOW_MS) },
        "u1",
        NOW,
      ),
    ).toBeNull();
    expect(otherScorerChange(change, null, NOW)).toBeNull();
    expect(otherScorerChange(null, "u1", NOW)).toBeNull();
  });

  it("keeps a correction longer than a ball", () => {
    const corrected = { ...change, at: ago(5 * 60_000), correction: { kind: "edit_ball" as const } };
    expect(otherScorerChange(corrected, "u1", NOW)).toBe(corrected);
    expect(
      otherScorerChange({ ...corrected, at: ago(CORRECTION_WINDOW_MS) }, "u1", NOW),
    ).toBeNull();
  });
});
