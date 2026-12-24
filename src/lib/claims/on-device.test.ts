import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStartedKey } from "~/app/dashboard/onboarding";
import {
  isNewAccount,
  isPutAway,
  noteNewAccount,
  noteRunsTeam,
  putAway,
  rememberClaims,
  rememberedClaims,
  runsTeam,
} from "./on-device";

const DAY = 24 * 60 * 60 * 1000;

describe("what a device remembers of 'This is me'", () => {
  beforeEach(() => localStorage.clear());

  it("knows a new account for two weeks, and no other", () => {
    noteNewAccount("u1", 1000);
    expect(isNewAccount("u1", 1000 + 13 * DAY)).toBe(true);
    expect(isNewAccount("u1", 1000 + 15 * DAY)).toBe(false);
    expect(isNewAccount("u2", 1000)).toBe(false);
  });

  it("keeps 'None of these' for good, for the one who said it", () => {
    expect(isPutAway("u1")).toBe(false);
    putAway("u1");
    expect(isPutAway("u1", Date.now() + 1000 * DAY)).toBe(true);
    expect(isPutAway("u2")).toBe(false);
  });

  it("does not ask again the same day where nobody was found", () => {
    putAway("u1", 1, 1000);
    expect(isPutAway("u1", 1000 + DAY - 1)).toBe(true);
    expect(isPutAway("u1", 1000 + DAY + 1)).toBe(false);
  });

  it("knows who runs a team, also from the set-up they are through with", () => {
    expect(runsTeam("u1")).toBe(false);
    noteRunsTeam("u1");
    expect(runsTeam("u1")).toBe(true);
    localStorage.setItem(getStartedKey("u2"), "dismissed");
    expect(runsTeam("u2")).toBe(false);
    localStorage.setItem(getStartedKey("u2"), "done");
    expect(runsTeam("u2")).toBe(true);
  });

  it("remembers open claims, and nothing once there is none", () => {
    rememberClaims("u1", [{ id: "c1", askedAt: "2026-12-20" }]);
    expect(rememberedClaims("u1")).toEqual([{ id: "c1", askedAt: "2026-12-20" }]);
    expect(rememberedClaims("u2")).toEqual([]);
    rememberClaims("u1", []);
    expect(localStorage).toHaveLength(0);
  });

  it("takes what it cannot read for nothing", () => {
    localStorage.setItem("openscorer:claims:u1", "{not json");
    expect(rememberedClaims("u1")).toEqual([]);
    localStorage.setItem("openscorer:claims:u1", '[{"id":1},null,{"id":"c","askedAt":"2026-12-20"}]');
    expect(rememberedClaims("u1")).toEqual([{ id: "c", askedAt: "2026-12-20" }]);
  });

  it("goes on without storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => noteNewAccount("u1")).not.toThrow();
    expect(isNewAccount("u1")).toBe(false);
    expect(rememberedClaims("u1")).toEqual([]);
  });
});
