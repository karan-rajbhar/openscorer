import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  cacheMatchData,
  getCachedMatchData,
  clearMatchCache,
  hasMatchCache,
  clearScorerData,
  isQuotaError,
  MAX_KEPT_MATCHES,
  pruneScorerData,
  type CachedMatchData,
} from "./offline-match-cache";
import type { Match } from "./match-types";

describe("offline-match-cache", () => {
  const matchId = "match-cache-123";

  const mockMatch: Match = {
    id: matchId,
    title: "Final: Team A vs Team B",
    match_format: "T20",
    overs_per_innings: 20,
    status: "live",
    current_innings: 1,
    current_over: 3,
    current_ball: 2,
    team1_id: "team-a",
    team2_id: "team-b",
    team1: { id: "team-a", name: "Team A" },
    team2: { id: "team-b", name: "Team B" },
    innings: [],
  };

  const sampleData: Omit<CachedMatchData, "cachedAt"> = {
    match: mockMatch,
    battingTeamPlayers: [],
    bowlingTeamPlayers: [],
    strikerId: "p1",
    nonStrikerId: "p2",
    bowlerId: "b1",
    lastOverBowlerId: "b2",
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("caches and retrieves match data", () => {
    expect(hasMatchCache(matchId)).toBe(false);
    cacheMatchData(matchId, sampleData);
    expect(hasMatchCache(matchId)).toBe(true);

    const cached = getCachedMatchData(matchId);
    expect(cached).not.toBeNull();
    expect(cached?.match.id).toBe(matchId);
    expect(cached?.strikerId).toBe("p1");
    expect(cached?.nonStrikerId).toBe("p2");
    expect(cached?.cachedAt).toBeGreaterThan(0);
  });

  it("clears cached match data", () => {
    cacheMatchData(matchId, sampleData);
    expect(hasMatchCache(matchId)).toBe(true);

    clearMatchCache(matchId);
    expect(hasMatchCache(matchId)).toBe(false);
    expect(getCachedMatchData(matchId)).toBeNull();
  });

  it("returns null and clears expired cache (>24 hours)", () => {
    cacheMatchData(matchId, sampleData);
    const key = `cric_match_cache_${matchId}`;
    const raw = localStorage.getItem(key);
    const parsed = JSON.parse(raw!);
    // Age by 25 hours
    parsed.cachedAt = Date.now() - 25 * 60 * 60 * 1000;
    localStorage.setItem(key, JSON.stringify(parsed));

    expect(getCachedMatchData(matchId)).toBeNull();
    expect(hasMatchCache(matchId)).toBe(false);
  });

  it("handles storage quota errors gracefully", () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      const err = new DOMException("QuotaExceededError", "QuotaExceededError");
      throw err;
    });

    expect(() => cacheMatchData(matchId, sampleData)).not.toThrow();
    expect(consoleSpy).toHaveBeenCalled();
  });
});

describe("clearScorerData", () => {
  it("forgets scored matches on sign-out, except those with actions to send", () => {
    localStorage.clear();
    for (const id of ["m1", "m2"]) {
      localStorage.setItem(`cric_match_cache_${id}`, "{}");
      localStorage.setItem(`cric_confirmed_state_${id}`, "{}");
      localStorage.setItem(`cric_scorer_${id}`, "u1");
      localStorage.setItem(`cric_undo_history_${id}`, "[]");
    }
    localStorage.setItem("cric_pending_actions_m2", "[{}]");
    localStorage.setItem("theme", "dark");

    clearScorerData(new Set(["m2"]));

    expect(localStorage.getItem("cric_match_cache_m1")).toBeNull();
    expect(localStorage.getItem("cric_confirmed_state_m1")).toBeNull();
    expect(localStorage.getItem("cric_scorer_m1")).toBeNull();
    expect(localStorage.getItem("cric_undo_history_m1")).toBeNull();
    // m2 still has a queued action: what sending it needs stays.
    expect(localStorage.getItem("cric_confirmed_state_m2")).toBe("{}");
    expect(localStorage.getItem("cric_pending_actions_m2")).toBe("[{}]");
    expect(localStorage.getItem("theme")).toBe("dark");
  });
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
/** The copies the scoring screen keeps of a match, saved at `at`. */
const copiesOf = (id: string, at: number) => {
  localStorage.setItem(`cric_match_cache_${id}`, JSON.stringify({ cachedAt: at }));
  localStorage.setItem(`cric_confirmed_state_${id}`, JSON.stringify({ state: {}, cachedAt: at }));
  localStorage.setItem(`cric_undo_history_${id}`, JSON.stringify({ v: 1, savedAt: at, stack: [] }));
};
const has = (id: string) =>
  ["cric_match_cache_", "cric_confirmed_state_", "cric_undo_history_"].map(
    (p) => localStorage.getItem(`${p}${id}`) !== null,
  );

describe("pruneScorerData", () => {
  beforeEach(() => localStorage.clear());

  it("removes other matches' copies older than a day, keeping the match on screen and queued ones", () => {
    copiesOf("today", NOW);
    copiesOf("old", NOW - 3 * DAY);
    copiesOf("old-queued", NOW - 3 * DAY);
    copiesOf("on-screen", NOW - 5 * DAY);
    localStorage.setItem("cric_pending_actions_old-queued", "[{}]");
    localStorage.setItem("cric_dead_letter_actions_old", "[{}]");
    localStorage.setItem("cric_scorer_old", "u1");
    localStorage.setItem("theme", "dark");

    const removed = pruneScorerData(new Set(["on-screen", "old-queued"]), { now: NOW });

    expect(removed).toBe(3);
    expect(has("old")).toEqual([false, false, false]);
    expect(has("today")).toEqual([true, true, true]);
    expect(has("on-screen")).toEqual([true, true, true]);
    expect(has("old-queued")).toEqual([true, true, true]);
    // Never what only this device has, nor anything else.
    expect(localStorage.getItem("cric_pending_actions_old-queued")).toBe("[{}]");
    expect(localStorage.getItem("cric_dead_letter_actions_old")).toBe("[{}]");
    expect(localStorage.getItem("cric_scorer_old")).toBe("u1");
    expect(localStorage.getItem("theme")).toBe("dark");
  });

  it("removes an undo history left without a date (saved before it had one)", () => {
    localStorage.setItem("cric_undo_history_legacy", JSON.stringify({ v: 1, stack: [] }));
    pruneScorerData(new Set(), { now: NOW });
    expect(localStorage.getItem("cric_undo_history_legacy")).toBeNull();
  });

  it("keeps a recent match's undo history when its other copies are recent", () => {
    localStorage.setItem("cric_match_cache_m", JSON.stringify({ cachedAt: NOW - 1000 }));
    localStorage.setItem("cric_undo_history_m", JSON.stringify({ v: 1, stack: [] }));
    pruneScorerData(new Set(), { now: NOW });
    expect(localStorage.getItem("cric_undo_history_m")).not.toBeNull();
  });

  it(`keeps only the ${MAX_KEPT_MATCHES} other matches saved last`, () => {
    for (let i = 0; i < MAX_KEPT_MATCHES + 2; i++) copiesOf(`m${i}`, NOW - i * 60_000);
    pruneScorerData(new Set(), { now: NOW });
    const kept = Array.from({ length: MAX_KEPT_MATCHES + 2 }, (_, i) => has(`m${i}`)[0]);
    expect(kept).toEqual([
      ...Array(MAX_KEPT_MATCHES).fill(true),
      false,
      false,
    ]);
  });

  it("with `all`, removes every other match's copies however recent", () => {
    copiesOf("a", NOW);
    copiesOf("b", NOW);
    expect(pruneScorerData(new Set(["b"]), { all: true, now: NOW })).toBe(3);
    expect(has("a")).toEqual([false, false, false]);
    expect(has("b")).toEqual([true, true, true]);
  });

});

describe("isQuotaError", () => {
  it("reads a full storage as a quota error", () => {
    let error: unknown = null;
    try {
      localStorage.setItem("big", "x".repeat(6_000_000));
    } catch (e) {
      error = e;
    }
    expect(isQuotaError(error)).toBe(true);
    expect(isQuotaError(new Error("other"))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});
