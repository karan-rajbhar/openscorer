import { afterEach, describe, expect, it, vi } from "vitest";
import { clubAnswered } from "../../../mobile/src/matches/club-asked";

/** The matches this phone does not ask about again, as it has them the next time it is opened. */
const answered = () => (JSON.parse(localStorage.getItem("openscorer-club-asked")!) as { state: { ids: string[] } }).state.ids;

afterEach(() => vi.restoreAllMocks());

describe("a finished match asked about its club", () => {
  it("is not asked about again on this phone, and kept once", () => {
    for (const id of ["m1", "m2", "m1"]) clubAnswered(id);
    expect(answered()).toEqual(["m1", "m2"]);
  });

  it("leaves room for the latest: the oldest go", () => {
    for (let i = 1; i <= 60; i += 1) clubAnswered(`later-${i}`);
    expect(answered()).toHaveLength(50);
    expect(answered()[0]).toBe("later-60");
    expect(answered()).not.toContain("m1");
  });

  // It is said while the club is being saved, too: that has gone well.
  it("stops nothing on a phone that is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("database or disk is full"); });
    expect(() => clubAnswered("m3")).not.toThrow();
  });
});
