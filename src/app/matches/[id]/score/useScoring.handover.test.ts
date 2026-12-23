/**
 * The scoring screen opening on a match whose queue the phone app is
 * sending just then (`mobile/src/sending`, `~/lib/queue-owner`).
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendWaiting, type Phone } from "../../../../../mobile/src/sending/send-waiting";
import { rememberScorer } from "~/lib/offline-match-cache";
import { enqueueAction, getPendingActions } from "~/lib/offline-queue";
import { ownerOf } from "~/lib/queue-owner";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { getScoringState, getTeamPlayers } from "../../queries";
import { useScoring } from "./useScoring";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: vi.fn() }));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("../../queries", () => ({
  getScoringState: vi.fn(),
  getMatch: vi.fn(async () => ({ data: null, error: null })),
  getTeamPlayers: vi.fn(),
}));
vi.mock("../../mutations", () => ({}));
vi.mock("../../../teams/actions", () => ({}));
vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const M = "5b0f3c52-77d1-4c7f-9a53-0f6c6e1f2a11";
/** The balls the server has, by id, and what it says no to. */
let log: string[];
let refuse: string | null;
let requests: string[][];
/** Lets the server answer the request it holds. */
let answer: () => void;

const phone: Phone = {
  person: async () => "ann",
  online: () => true,
  hidden: () => false,
  timeUp: () => false,
  read: async () => null,
  tellRefused: async () => undefined,
};

const ball = (id: string) =>
  enqueueAction(
    M,
    "recordBall",
    { matchId: M, bowlerId: "b1", batsmanId: "p1", nonStrikerId: "p2", event: { runsScored: 1 } as never },
    id,
  );

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  log = [];
  refuse = null;
  requests = [];
  rememberScorer(M, "ann");
  vi.mocked(getTeamPlayers).mockResolvedValue({ data: [], error: null } as never);
  vi.mocked(getScoringState).mockImplementation(
    async () =>
      ({
        data: {
          match: {
            id: M,
            status: "live",
            current_innings: 1,
            team1_id: "T1",
            team2_id: "T2",
            innings: [{ id: "I1", innings_number: 1, team_id: "T1", total_runs: log.length, total_balls: log.length }],
          },
          strikerId: "p1",
          nonStrikerId: "p2",
          bowlerId: "b1",
          lastOverBowlerId: null,
          thisOverDeliveries: [],
        },
        base: null,
        error: null,
      }) as never,
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const { actions } = JSON.parse(String(init.body)) as ReplayBatch;
      requests.push(actions.map((a) => a.id));
      if (requests.length === 1) await new Promise<void>((r) => (answer = r));
      const results = actions.map(({ id }) => {
        if (id === refuse) return { id, status: "failed", code: "action_refused", error: "No" };
        const known = log.includes(id);
        if (!known) log.push(id);
        return { id, status: known ? "duplicate" : "applied" };
      });
      return new Response(JSON.stringify({ v: 1, results, delta: null }));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const runs = (m: ReturnType<typeof useScoring>["match"]) => m?.innings?.[0]?.total_runs;

describe("useScoring: opened while the app sends its balls", () => {
  it("reads the match only once they are there, and sends none of them again", async () => {
    ball("a1");
    ball("a2");
    const round = sendWaiting(phone);
    await waitFor(() => expect(requests).toHaveLength(1));

    const { result } = renderHook(() => useScoring(M));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(getScoringState).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(true);

    await act(async () => {
      answer();
      await round;
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(runs(result.current.match)).toBe(2);
    expect(result.current.pendingCount).toBe(0);
    expect(requests).toEqual([["a1", "a2"]]);
  });

  it("shows what the server refused of them as not saved", async () => {
    ball("a1");
    refuse = "a1";
    const round = sendWaiting(phone);
    await waitFor(() => expect(requests).toHaveLength(1));
    const { result } = renderHook(() => useScoring(M));
    expect(result.current.deadLetterCount).toBe(0);
    await act(async () => {
      answer();
      await round;
    });
    await waitFor(() => expect(result.current.deadLetterCount).toBe(1));
  });

  it("shows what was refused before it opened as not saved", async () => {
    ball("a1");
    refuse = "a1";
    const round = sendWaiting(phone);
    await waitFor(() => expect(requests).toHaveLength(1));
    answer();
    await round;
    const { result } = renderHook(() => useScoring(M));
    expect(result.current.deadLetterCount).toBe(1);
    await waitFor(() => expect(result.current.loading).toBe(false));
  });

  it("is the only one to send while it is open, and lets go when it closes", async () => {
    const { result, unmount } = renderHook(() => useScoring(M));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(ownerOf(M)).toBeDefined();
    ball("a1");
    await sendWaiting(phone);
    expect(requests).toEqual([]);
    // Asked to (the app is in the background), it sends its own.
    const flushed = ownerOf(M)!();
    await waitFor(() => expect(requests).toEqual([["a1"]]));
    await act(async () => {
      answer();
      await flushed;
    });
    expect(getPendingActions(M)).toEqual([]);
    unmount();
    expect(ownerOf(M)).toBeUndefined();
  });
});
