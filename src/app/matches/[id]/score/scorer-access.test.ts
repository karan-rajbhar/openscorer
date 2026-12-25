import { beforeEach, describe, expect, it } from "vitest";
import {
  isKnownSpectator,
  resolveScorerAccess,
  serverScorerAnswer,
} from "./scorer-access";
import { clearScorerData, forgetScorer, lastScored, rememberScorer, wasScorer } from "~/lib/offline-match-cache";

const base = {
  hasUser: true,
  authLoading: false,
  isAdmin: undefined as boolean | undefined,
  adminCheckLoading: false,
  rememberedScorer: false,
  offline: false,
};

describe("resolveScorerAccess", () => {
  it("follows the server check when it has answered online", () => {
    expect(resolveScorerAccess({ ...base, isAdmin: true })).toBe(true);
    expect(resolveScorerAccess({ ...base, isAdmin: false })).toBe(false);
    expect(
      resolveScorerAccess({ ...base, isAdmin: false, rememberedScorer: true }),
    ).toBe(false);
  });

  it("waits while auth or the check is loading", () => {
    expect(resolveScorerAccess({ ...base, hasUser: false, authLoading: true })).toBeNull();
    expect(resolveScorerAccess({ ...base, adminCheckLoading: true })).toBeNull();
    expect(resolveScorerAccess({ ...base, hasUser: false })).toBe(false);
  });

  it("keeps a remembered scorer scoring offline", () => {
    expect(
      resolveScorerAccess({ ...base, offline: true, rememberedScorer: true }),
    ).toBe(true);
    // The check may have failed with "false" for lack of network.
    expect(
      resolveScorerAccess({ ...base, offline: true, rememberedScorer: true, isAdmin: false }),
    ).toBe(true);
    // Unknown device: no access offline.
    expect(resolveScorerAccess({ ...base, offline: true })).toBe(false);
  });
});

describe("remembered scorer", () => {
  beforeEach(() => localStorage.clear());

  it("is per match and per user", () => {
    rememberScorer("m1", "u1");
    expect(wasScorer("m1", "u1")).toBe(true);
    expect(wasScorer("m1", "u2")).toBe(false);
    expect(wasScorer("m2", "u1")).toBe(false);
    expect(wasScorer("m1", null)).toBe(false);
    forgetScorer("m1");
    expect(wasScorer("m1", "u1")).toBe(false);
  });

  it("knows which match they made or scored last here, until they sign out", async () => {
    expect(lastScored("u1")).toBeNull();
    rememberScorer("m1", "u1");
    rememberScorer("m2", "u1");
    expect(lastScored("u1")).toBe("m2");
    // Whoever else signs in here has not scored it.
    expect(lastScored("u2")).toBeNull();
    // Another match they may no longer score says nothing about the last one.
    forgetScorer("m1");
    expect(lastScored("u1")).toBe("m2");
    await clearScorerData(new Set(["m2"]));
    expect(lastScored("u1")).toBeNull();
    localStorage.setItem("cric_last_scored", "not ours");
    expect(lastScored("u1")).toBeNull();
  });

  it("forgets the last match once they may not score it any more", () => {
    rememberScorer("m1", "u1");
    forgetScorer("m1");
    expect(lastScored("u1")).toBeNull();
  });
});

describe("isKnownSpectator", () => {
  const visitor = {
    hasUser: true,
    authLoading: false,
    isAdmin: undefined as boolean | undefined,
    offline: false,
  };
  it("is true only once the visitor is known not to score, online", () => {
    expect(isKnownSpectator({ ...visitor, hasUser: false })).toBe(true);
    expect(isKnownSpectator({ ...visitor, isAdmin: false })).toBe(true);
    expect(isKnownSpectator({ ...visitor, isAdmin: true })).toBe(false);
    // Unknown yet (loading, or the check failed): stay.
    expect(isKnownSpectator(visitor)).toBe(false);
    expect(
      isKnownSpectator({ ...visitor, hasUser: false, authLoading: true }),
    ).toBe(false);
    // Offline the match centre cannot load: stay.
    expect(isKnownSpectator({ ...visitor, isAdmin: false, offline: true })).toBe(
      false,
    );
  });
});

describe("serverScorerAnswer", () => {
  it("takes the server's answer when it is about this user", () => {
    expect(serverScorerAnswer({ uid: "u1", canScore: true }, "u1")).toBe(true);
    expect(serverScorerAnswer({ uid: "u1", canScore: false }, "u1")).toBe(false);
  });

  it("has no answer before the server has one, or when it answered for someone else", () => {
    expect(serverScorerAnswer(null, "u1")).toBeUndefined();
    expect(serverScorerAnswer({ uid: "u2", canScore: false }, "u1")).toBeUndefined();
    expect(serverScorerAnswer({ uid: "u1", canScore: true }, null)).toBeUndefined();
  });
});
