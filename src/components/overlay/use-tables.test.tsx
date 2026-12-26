import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState, OverlaySnapshots } from "./types";
import { useTables } from "./use-tables";

const ID = "33333333-2222-4333-8444-555555555555";
const S = 1000;
const MIN = 60 * S;

const list = (title: string) => ({ title, metric: "Runs", rows: [{ name: "Ben Carter", team: null, value: 9, detail: null, playerId: null }] });
const TABLES: OverlaySnapshots = { leaderboard: list("Most runs"), mostWickets: list("Most wickets") };
const row = (more: Partial<LiveMatchState> = {}): LiveMatchState => ({ ...DEMO_MATCH_STATE, match_id: ID, tournament_name: "Winter Cup", ...more });

const asked = vi.fn<(url: string) => Promise<Response>>();
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  asked.mockReset().mockImplementation(async () => Response.json({ snapshots: TABLES }));
  vi.stubGlobal("fetch", asked);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = (state = row(), stored: OverlaySnapshots | null = null) =>
  renderHook(({ state, stored, shown }) => useTables(state, stored, shown), { initialProps: { state, stored, shown: false } });

describe("the tournament's tables on a stream", () => {
  it("are read when the page opens, and until then nobody knows them", async () => {
    const { result, unmount } = open();
    expect(result.current).toBeUndefined();
    await pass(0);
    expect(result.current).toEqual(TABLES);
    expect(asked.mock.calls.map(([url]) => url)).toEqual([`/api/overlay/match/${ID}/tables`]);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("are not asked for where there are none", async () => {
    const stored = { pointsTable: null };
    expect(open(row({ tournament_name: null }), stored).result.current).toBe(stored);
    expect(open(row({ match_id: "test" })).result.current).toBeNull();
    await pass(10 * MIN);
    expect(asked).not.toHaveBeenCalled();
  });

  it("are read again half a minute after an innings has ended, and after the match", async () => {
    const { rerender } = open(row({ innings_number: 1 }));
    await pass(20 * MIN);
    expect(asked).toHaveBeenCalledTimes(1);
    for (const [n, state] of [row({ innings_number: 2 }), row({ innings_number: 2, status: "completed" })].entries()) {
      rerender({ state, stored: null, shown: false });
      await pass(29 * S);
      expect(asked).toHaveBeenCalledTimes(1 + n);
      await pass(1 * S);
      expect(asked).toHaveBeenCalledTimes(2 + n);
      await pass(20 * MIN);
      expect(asked).toHaveBeenCalledTimes(2 + n);
    }
  });

  it("are read again before they are shown, when they are older than five minutes", async () => {
    const { rerender } = open();
    const show = async (shown: boolean) => {
      rerender({ state: row(), stored: null, shown });
      await pass(20 * S);
    };
    await pass(4 * MIN);
    await show(true);
    await show(false);
    expect(asked).toHaveBeenCalledTimes(1);
    await pass(4 * MIN);
    await show(true);
    expect(asked).toHaveBeenCalledTimes(2);
    // One that is left up does not grow old.
    await pass(5 * MIN);
    await pass(5 * MIN);
    expect(asked).toHaveBeenCalledTimes(4);
  });

  it("are done without when they cannot be read, and tried again a minute later", async () => {
    asked.mockResolvedValueOnce(new Response(null, { status: 503 })).mockRejectedValueOnce(new Error("offline"));
    const { result } = open();
    await pass(0);
    expect(result.current).toBeNull();
    await pass(MIN);
    expect(result.current).toBeNull();
    await pass(MIN);
    expect(result.current).toEqual(TABLES);
  });

  it("are not waited for longer than some seconds", async () => {
    asked.mockImplementation(() => new Promise(() => undefined));
    const { result } = open();
    await pass(4_900);
    expect(result.current).toBeUndefined();
    await pass(100);
    expect(result.current).toBeNull();
  });

  it("replace what the control room sent, but for the list of leaders it chose", async () => {
    const old = (title: string) => ({ ...list(title), rows: [] });
    const [wickets, runs] = [open(row(), { leaderboard: old("Most wickets"), series: { p: { matches: 1 } } }), open(row(), { leaderboard: old("Most runs") })];
    await pass(0);
    expect(wickets.result.current).toEqual({ ...TABLES, leaderboard: TABLES.mostWickets, series: { p: { matches: 1 } } });
    expect(runs.result.current).toEqual(TABLES);
  });

  it("give way to what the control room sends while the stream is open, until they are read again", async () => {
    const { result, rerender } = renderHook(({ stored, shown }) => useTables(row(), stored, shown), { initialProps: { stored: undefined as OverlaySnapshots | undefined, shown: false } });
    await pass(0);
    // Known only now, but sent before the page was opened.
    rerender({ stored: { leaderboard: list("Yesterday") }, shown: false });
    expect(result.current).toEqual(TABLES);
    const now = { leaderboard: list("As they are now") };
    rerender({ stored: now, shown: true });
    expect(result.current).toEqual({ ...TABLES, ...now });
    await pass(5 * MIN);
    expect(result.current).toEqual(TABLES);
  });
});
