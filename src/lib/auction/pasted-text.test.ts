import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPastedText,
  keepPastedText,
  ofTeam,
  pastedText,
} from "./pasted-text";

describe("a pasted list, kept on the device", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("is there again for the auction it is meant for, until it is emptied", () => {
    keepPastedText("t1", "Imran Qureshi\nSandeep Patil");
    expect(pastedText("t1")).toBe("Imran Qureshi\nSandeep Patil");
    expect(pastedText("t2")).toBe("");
    keepPastedText("t1", "");
    expect(pastedText("t1")).toBe("");
    expect(localStorage).toHaveLength(0);
  });

  it("is the last one alone, and goes with whoever signs out", () => {
    keepPastedText("t1", "Imran Qureshi");
    keepPastedText("t2", "Sandeep Patil");
    expect(pastedText("t1")).toBe("");
    // Emptying one is not the end of another's.
    keepPastedText("t1", "");
    expect(pastedText("t2")).toBe("Sandeep Patil");
    clearPastedText();
    expect(localStorage).toHaveLength(0);
  });

  it("is kept for each team by itself: a match has two sides to fill", () => {
    localStorage.setItem("cric-queue", "a ball");
    keepPastedText("t1", "Imran Qureshi");
    keepPastedText(ofTeam("a"), "Sandeep Patil");
    keepPastedText(ofTeam("b"), "Bala Iyer");
    expect(["t1", ofTeam("a"), ofTeam("b"), "a"].map(pastedText)).toEqual([
      "Imran Qureshi",
      "Sandeep Patil",
      "Bala Iyer",
      "",
    ]);
    keepPastedText(ofTeam("a"), "");
    expect(["t1", ofTeam("a"), ofTeam("b")].map(pastedText)).toEqual([
      "Imran Qureshi",
      "",
      "Bala Iyer",
    ]);
    keepPastedText(ofTeam("a"), "Sandeep Patil");
    clearPastedText();
    expect(Object.keys(localStorage)).toEqual(["cric-queue"]);
  });

  it("takes no room from the balls that wait: what is no list of names is not kept", () => {
    keepPastedText("t1", "Imran Qureshi");
    keepPastedText("t1", "x".repeat(30_000));
    expect(localStorage).toHaveLength(0);
  });

  it("does without storage that is broken, blocked or full", () => {
    localStorage.setItem("cric-auction-pasted", '{"auction":"t1","text":7}');
    expect(pastedText("t1")).toBe("");
    localStorage.setItem("cric-auction-pasted", "not json");
    expect(pastedText("t1")).toBe("");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => keepPastedText("t1", "Imran Qureshi")).not.toThrow();
  });
});
