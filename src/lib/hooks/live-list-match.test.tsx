/**
 * What a live match in a list costs: its listener, and one read when it goes
 * on to another innings or is over. Never the lists.
 */

import React from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

type Watch = { id: string; next: (d: Record<string, unknown> | null) => void; stop: ReturnType<typeof vi.fn> };
const watches: Watch[] = [];
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}), createClient: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, _table: string, id: string, handlers: { next: Watch["next"] }) => {
    const stop = vi.fn();
    watches.push({ id, next: handlers.next, stop });
    return stop;
  },
}));
vi.mock("~/app/matches/queries", () => ({}));
const fetchListMatch = vi.fn();
const fetchMatchList = vi.fn();
vi.mock("~/app/matches/match-list", () => ({
  fetchListMatch: (...a: unknown[]) => fetchListMatch(...a),
  fetchMatchList: (...a: unknown[]) => fetchMatchList(...a),
}));

import { useLiveListMatch, useMatchesQuery } from "./useMatchQueries";
import { LIVE_REFETCH_DELAY_MS } from "./useLiveState";

const ID = "11111111-2222-4333-8444-555555555555";
const LIVE = ["matches", "live", undefined, undefined];
const stored = makeMatch({ id: ID, innings: [makeInnings({ total_runs: 3, total_balls: 6 })] });
const doc = (version: number, more: object = {}) => ({ match_id: ID, status: "live", innings_number: 1, total_runs: 10 * version, total_wickets: 1, total_balls: version, version, ...more });

/** A card per entry, all of the same match, as on Home and in a list. */
function cards(count = 1) {
  const queries = new QueryClient();
  queries.setQueryData(LIVE, [stored]);
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
  const all = Array.from({ length: count }, () =>
    renderHook(({ match, listen }: { match: Match; listen?: boolean }) => useLiveListMatch(match, listen), { wrapper, initialProps: { match: stored } as { match: Match; listen?: boolean } }),
  );
  return { queries, all, card: all[0]! };
}
const say = (d: Record<string, unknown> | null) => act(() => watches.at(-1)!.next(d));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const runs = (m: Match) => m.innings?.[0]?.total_runs;

beforeEach(() => {
  watches.length = 0;
  fetchListMatch.mockReset();
  fetchMatchList.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe("a live match in a list", () => {
  it("follows every ball without reading anything", async () => {
    const { card } = cards();
    expect(card.result.current.innings).toEqual([]);
    say(doc(1));
    say(doc(2));
    expect(runs(card.result.current)).toBe(20);
    await wait(LIVE_REFETCH_DELAY_MS * 2);
    expect(fetchListMatch).not.toHaveBeenCalled();
  });

  it("is read once when it is over, however many cards show it, and moves to the results", async () => {
    const DONE = ["matches", "finished", 5, undefined];
    const { queries, all } = cards(3);
    queries.setQueryData(DONE, []);
    fetchListMatch.mockResolvedValue({ ...stored, status: "completed", result_description: "Tigers won" });
    say(doc(1));
    say(doc(2, { status: "completed" }));
    // The card says so at once.
    expect(all.map((c) => c.result.current.status)).toEqual(["completed", "completed", "completed"]);
    await wait(LIVE_REFETCH_DELAY_MS + 10);
    expect(fetchListMatch).toHaveBeenCalledTimes(1);
    expect(fetchMatchList).not.toHaveBeenCalled();
    expect(queries.getQueryData(LIVE)).toEqual([]);
    expect(queries.getQueryData(DONE)).toMatchObject([{ id: ID, result_description: "Tigers won" }]);
  });

  it("is read again when the next innings begins, and once for it", async () => {
    const { queries, card } = cards();
    const second = { ...stored, innings: [makeInnings({ is_completed: true }), makeInnings({ id: "i2", innings_number: 2 })] };
    fetchListMatch.mockResolvedValue(second);
    say(doc(1));
    say(doc(2, { innings_number: 2 }));
    await wait(LIVE_REFETCH_DELAY_MS + 10);
    expect(queries.getQueryData<Match[]>(LIVE)![0]!.innings).toHaveLength(2);
    card.rerender({ match: queries.getQueryData<Match[]>(LIVE)![0]! });
    say(doc(3, { innings_number: 2 }));
    await wait(LIVE_REFETCH_DELAY_MS + 10);
    expect(fetchListMatch).toHaveBeenCalledTimes(1);
  });

  it("has what shows it read again when it could not be read itself", async () => {
    const { queries } = cards();
    const CLUB = ["app", "club", "c"];
    const OTHER = ["app", "club", "d"];
    queries.setQueryData(CLUB, { live: [stored] });
    queries.setQueryData(OTHER, { live: [] });
    fetchListMatch.mockRejectedValue(new Error("offline"));
    say(doc(1, { status: "completed" }));
    await wait(LIVE_REFETCH_DELAY_MS + 10);
    expect([LIVE, CLUB, OTHER].map((key) => queries.getQueryState(key)!.isInvalidated)).toEqual([true, true, false]);
  });

  it("stops listening behind another page, keeps its score, and catches up when it is back", async () => {
    const { card } = cards();
    say(doc(4));
    card.rerender({ match: stored, listen: false });
    await wait(3000);
    expect(watches).toHaveLength(1);
    expect(watches[0]!.stop).toHaveBeenCalled();
    expect(runs(card.result.current)).toBe(40);
    card.rerender({ match: stored, listen: true });
    // Not gone and back again while it asks.
    expect(runs(card.result.current)).toBe(40);
    expect(watches).toHaveLength(2);
    say(doc(9));
    expect(runs(card.result.current)).toBe(90);
  });

  it("asks for nothing on a page that was never in front", () => {
    const { card } = cards();
    card.unmount();
    vi.runOnlyPendingTimers();
    watches.length = 0;
    const queries = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useLiveListMatch(stored, false), { wrapper });
    expect(watches).toHaveLength(0);
    // The stored score is behind the real one: it waits for that.
    expect(result.current.innings).toEqual([]);
  });
});

describe("the live matches, read again", () => {
  it("put one that has gone from them among the results, for one read", async () => {
    const DONE = ["matches", "finished", 5, undefined];
    const other = makeMatch({ id: "other" });
    const queries = new QueryClient();
    queries.setQueryData(DONE, []);
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
    fetchMatchList.mockResolvedValueOnce([stored, other]).mockResolvedValue([other]);
    fetchListMatch.mockResolvedValue({ ...stored, status: "completed" });
    const { result } = renderHook(() => useMatchesQuery({ status: "live" }), { wrapper });
    await wait(LIVE_REFETCH_DELAY_MS + 10);
    expect(fetchListMatch).not.toHaveBeenCalled();
    // Ended on the scoring page, with no card of it on the screen.
    await act(() => result.current.refetch());
    await wait(LIVE_REFETCH_DELAY_MS + 10);
    expect(fetchListMatch).toHaveBeenCalledTimes(1);
    expect(fetchListMatch).toHaveBeenCalledWith(expect.anything(), ID);
    expect(queries.getQueryData<Match[]>(LIVE)!.map((m) => m.id)).toEqual(["other"]);
    expect(queries.getQueryData(DONE)).toMatchObject([{ id: ID, status: "completed" }]);
  });
});
