import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  cacheConfirmedState,
  cacheMatchData,
  getCachedMatchData,
  getConfirmedState,
  clearMatchCache,
  hasMatchCache,
  clearScorerData,
  isQuotaError,
  loadUndoHistory,
  MAX_KEPT_MATCHES,
  moveLegacyCopies,
  pruneScorerData,
  saveUndoHistory,
  type CachedMatchData,
} from "./offline-match-cache";
import { getCopy, putCopy } from "./device-store";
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

  it("caches and retrieves match data, on the device store (not localStorage)", async () => {
    expect(await hasMatchCache(matchId)).toBe(false);
    cacheMatchData(matchId, sampleData);
    expect(await hasMatchCache(matchId)).toBe(true);

    const cached = await getCachedMatchData(matchId);
    expect(cached?.match.id).toBe(matchId);
    expect(cached?.strikerId).toBe("p1");
    expect(cached?.nonStrikerId).toBe("p2");
    expect(cached?.cachedAt).toBeGreaterThan(0);
    expect(localStorage.length).toBe(0);
  });

  it("clears cached match data", async () => {
    cacheMatchData(matchId, sampleData);
    expect(await hasMatchCache(matchId)).toBe(true);

    await clearMatchCache(matchId);
    expect(await hasMatchCache(matchId)).toBe(false);
    expect(await getCachedMatchData(matchId)).toBeNull();
  });

  it("does not read a copy older than a day", async () => {
    await putCopy("match", matchId, sampleData, Date.now() - 25 * 60 * 60 * 1000);
    expect(await getCachedMatchData(matchId)).toBeNull();
    expect(await hasMatchCache(matchId)).toBe(false);
  });

  it("keeps the confirmed state and the undo history the same way", async () => {
    cacheConfirmedState(matchId, { snapshot: { a: 1 }, base: null });
    saveUndoHistory(matchId, { v: 1, stack: [] });
    expect(await getConfirmedState(matchId)).toEqual({ snapshot: { a: 1 }, base: null });
    expect(await loadUndoHistory(matchId)).toEqual({ v: 1, stack: [] });
    expect(localStorage.length).toBe(0);
  });
});

describe("clearScorerData", () => {
  it("forgets scored matches on sign-out, except those with actions to send", async () => {
    localStorage.clear();
    for (const id of ["m1", "m2"]) {
      localStorage.setItem(`cric_match_cache_${id}`, "{}");
      localStorage.setItem(`cric_confirmed_state_${id}`, "{}");
      localStorage.setItem(`cric_scorer_${id}`, "u1");
      localStorage.setItem(`cric_undo_history_${id}`, "[]");
      await putCopy("match", id, { id });
      await putCopy("undo", id, { v: 1 });
    }
    localStorage.setItem("cric_pending_actions_m2", "[{}]");
    localStorage.setItem("theme", "dark");

    await clearScorerData(new Set(["m2"]));

    expect(localStorage.getItem("cric_match_cache_m1")).toBeNull();
    expect(localStorage.getItem("cric_confirmed_state_m1")).toBeNull();
    expect(localStorage.getItem("cric_scorer_m1")).toBeNull();
    expect(localStorage.getItem("cric_undo_history_m1")).toBeNull();
    expect(await getCopy("match", "m1")).toBeNull();
    expect(await getCopy("undo", "m1")).toBeNull();
    // m2 still has a queued action: what sending it needs stays.
    expect(localStorage.getItem("cric_confirmed_state_m2")).toBe("{}");
    expect(localStorage.getItem("cric_pending_actions_m2")).toBe("[{}]");
    expect(await getCopy("match", "m2")).toEqual({ id: "m2" });
    expect(localStorage.getItem("theme")).toBe("dark");
  });
});

describe("moveLegacyCopies", () => {
  beforeEach(() => localStorage.clear());

  it("moves the recent and queued matches' copies out of localStorage, and removes old ones", async () => {
    const at = Date.now() - 60_000;
    localStorage.setItem("cric_match_cache_queued", JSON.stringify({ strikerId: "p1", cachedAt: at }));
    localStorage.setItem("cric_confirmed_state_queued", JSON.stringify({ state: { s: 1 }, cachedAt: at }));
    localStorage.setItem("cric_undo_history_queued", JSON.stringify({ v: 1, savedAt: at, stack: [] }));
    localStorage.setItem("cric_match_cache_recent", JSON.stringify({ strikerId: "p9", cachedAt: at }));
    localStorage.setItem("cric_match_cache_old", JSON.stringify({ cachedAt: at - 3 * DAY }));
    localStorage.setItem("cric_undo_history_old", "x".repeat(1000));
    localStorage.setItem("cric_pending_actions_queued", "[{}]");
    localStorage.setItem("cric_scorer_queued", "u1");

    expect(await moveLegacyCopies(new Set(["queued"]))).toBe(6);

    expect(Object.keys(localStorage).sort()).toEqual([
      "cric_pending_actions_queued",
      "cric_scorer_queued",
    ]);
    expect(await getCachedMatchData("queued")).toEqual({ strikerId: "p1", cachedAt: at });
    expect(await getConfirmedState("queued")).toEqual({ s: 1 });
    expect(await loadUndoHistory("queued")).toEqual({ v: 1, savedAt: at, stack: [] });
    expect(await getCachedMatchData("recent")).toEqual({ strikerId: "p9", cachedAt: at });
    expect(await getCopy("match", "old", Infinity)).toBeNull();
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

describe("copies on a page without IndexedDB, and other edges", () => {
  beforeEach(() => localStorage.clear());

  it("keeps copies in localStorage as before, and reads them back, when IndexedDB cannot be used", async () => {
    vi.stubGlobal("indexedDB", undefined);
    cacheMatchData("m", { strikerId: "p1" } as unknown as Omit<CachedMatchData, "cachedAt">);
    cacheConfirmedState("m", { snapshot: 1 });
    saveUndoHistory("m", { v: 1, stack: [] });
    await vi.waitFor(() => expect(localStorage.getItem("cric_undo_history_m")).not.toBeNull());

    expect((await getCachedMatchData("m"))?.strikerId).toBe("p1");
    expect(await getConfirmedState("m")).toEqual({ snapshot: 1 });
    expect(await loadUndoHistory("m")).toMatchObject({ v: 1, stack: [] });
    // Not moved anywhere: localStorage is where this page reads them.
    await moveLegacyCopies(new Set(["m"]));
    expect(localStorage.getItem("cric_match_cache_m")).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("never moves an old localStorage copy over a newer one in the device store", async () => {
    const now = Date.now();
    await putCopy("match", "m", { strikerId: "newer", cachedAt: now }, now);
    localStorage.setItem("cric_match_cache_m", JSON.stringify({ strikerId: "older", cachedAt: now - 60_000 }));

    await moveLegacyCopies(new Set(["m"]));

    expect((await getCachedMatchData("m"))?.strikerId).toBe("newer");
    expect(localStorage.getItem("cric_match_cache_m")).toBeNull();
  });

  it("reads the newer of the two copies: one saved to localStorage while the device store did not answer", async () => {
    const now = Date.now();
    await putCopy("match", "m", { strikerId: "before", cachedAt: now - 60_000 }, now - 60_000);
    // Saved while the store was not there (not moved back yet).
    localStorage.setItem("cric_match_cache_m", JSON.stringify({ strikerId: "since", cachedAt: now }));
    expect((await getCachedMatchData("m"))?.strikerId).toBe("since");

    // And a copy still in localStorage from before the move is read too.
    localStorage.setItem("cric_match_cache_old", JSON.stringify({ strikerId: "left", cachedAt: now }));
    expect((await getCachedMatchData("old"))?.strikerId).toBe("left");
  });

  it("does not ask the device store when there is nothing left to move", async () => {
    const open = vi.fn(() => new IDBOpenDBRequest());
    // A store that would never answer: the move must not wait on it.
    vi.stubGlobal("indexedDB", { open });
    localStorage.setItem("cric_pending_actions_m", "[]");
    expect(await moveLegacyCopies(new Set(["m"]))).toBe(0);
    expect(open).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("keeps the undo history of a match carried on the next day", async () => {
    await putCopy("undo", "m", { v: 1, stack: [] }, Date.now() - 3 * DAY);
    expect(await loadUndoHistory("m")).toEqual({ v: 1, stack: [] });
  });

  it("signs out (clearing localStorage) even when IndexedDB cannot be used", async () => {
    localStorage.setItem("cric_match_cache_m1", "{}");
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("blocked"); } });
    await expect(clearScorerData(new Set())).resolves.toBeUndefined();
    expect(localStorage.getItem("cric_match_cache_m1")).toBeNull();
    vi.unstubAllGlobals();
  });
});
