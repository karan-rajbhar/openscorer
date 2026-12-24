import { expect, it } from "vitest";
import { updatedAgo } from "./updated-ago";

const NOW = Date.parse("2026-10-22T10:00:00.000Z");

it("words the time since the last change", () => {
  const iso = (ms: number) => new Date(NOW - ms).toISOString();
  expect(updatedAgo(iso(20_000), NOW)).toBe("just now");
  expect(updatedAgo(iso(60_000), NOW)).toBe("1 min ago");
  expect(updatedAgo(iso(12 * 60_000), NOW)).toBe("12 min ago");
  expect(updatedAgo(iso(2 * 3_600_000), NOW)).toMatch(/^at \d/);
});
