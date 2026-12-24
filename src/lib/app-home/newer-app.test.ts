import { describe, expect, it } from "vitest";
import { isNewer, isPutOff, newerSaid, newestOf, putOff } from "../../../mobile/src/home/newer-app";

const RELEASE = "https://github.com/karan-rajbhar/openscorer/releases/download/v1.0.21/Scorer.apk";

describe("a newer version of the app", () => {
  it("is told by its numbers, not as words", () => {
    expect(isNewer("1.0.10", "1.0.9")).toBe(true);
    expect(isNewer("1.0.9", "1.0.10")).toBe(false);
    expect(isNewer("1.1.0", "1.0.99")).toBe(true);
    expect(isNewer("2.0.0", "1.9.9")).toBe(true);
    expect(isNewer("1.0.21", "1.0.21")).toBe(false);
  });

  it("is nothing when either cannot be read", () => {
    expect(isNewer("latest", "1.0.9")).toBe(false);
    expect(isNewer("1.0.21", "")).toBe(false);
    expect(isNewer("1.0.21", "?")).toBe(false);
  });

  it("comes from our own releases, or from the Play Store, whatever the answer says", () => {
    const from = (url: unknown) => newestOf({ android: { version: "1.0.21", url } });
    expect(from(RELEASE)).toEqual({ version: "1.0.21", url: RELEASE });
    expect(from("https://play.google.com/store/apps/details?id=in.openscorer.app")).toMatchObject({ version: "1.0.21" });
    for (const other of [
      "http://github.com/karan-rajbhar/openscorer/releases/download/v1.0.21/Scorer.apk",
      "https://github.com/somebody-else/openscorer/releases/download/v1.0.21/Scorer.apk",
      "https://github.com/karan-rajbhar/openscorer/releases/../../other/Scorer.apk",
      "https://github.com.example.com/karan-rajbhar/openscorer/releases/Scorer.apk",
      "https://play.google.com/store/apps/details?id=com.example.other",
      "intent://scan/#Intent;end",
      7,
      undefined,
    ]) expect(from(other), String(other)).toBeNull();
  });

  it("is not known from an answer without one", () => {
    for (const answer of [null, undefined, "<html>", {}, { android: null }, { android: { url: RELEASE } }, { android: { version: "soon", url: RELEASE } }]) {
      expect(newestOf(answer)).toBeNull();
    }
  });

  it("is said with what to do: a file is opened by hand, a shop does it all", () => {
    expect(newerSaid({ version: "1.0.21", url: RELEASE }, "1.0.15")).toBe(
      "You have 1.0.15, the newest is 1.0.21. Your browser downloads it: open the file and tap Update. You stay signed in.",
    );
    expect(newerSaid({ version: "1.0.21", url: "https://play.google.com/store/apps/details?id=in.openscorer.app" }, "1.0.15")).toBe("You have 1.0.15, the newest is 1.0.21.");
  });

  it("is put off for a week; the one after it is said at once", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    const day = 24 * 60 * 60_000;
    const later = putOff("1.0.21", now);
    expect(isPutOff(later, "1.0.21", now + 6 * day)).toBe(true);
    expect(isPutOff(later, "1.0.21", now + 7 * day)).toBe(false);
    expect(isPutOff(later, "1.0.22", now + day)).toBe(false);
    expect(isPutOff(null, "1.0.21", now)).toBe(false);
    // Somebody set the phone's clock back: it does not hide for years.
    expect(isPutOff(later, "1.0.21", now - 30 * day)).toBe(false);
    expect(isPutOff("something else", "1.0.21", now)).toBe(false);
  });
});
