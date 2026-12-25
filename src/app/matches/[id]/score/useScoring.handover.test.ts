/**
 * The scoring screen opening on a match whose queue the phone app is
 * sending just then (`mobile/src/sending`, `~/lib/queue-owner`).
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendWaiting, type Phone } from "../../../../../mobile/src/sending/send-waiting";
import { getConfirmedState, rememberScorer } from "~/lib/offline-match-cache";
import { enqueueAction, getPendingActions, getSavedUnread, setSavedUnread, type QueuedAction } from "~/lib/offline-queue";
import { onQueueFree, ownerOf } from "~/lib/queue-owner";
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
        applied: [...log],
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

describe("useScoring: closed again before everything has an answer", () => {
  /** The match as the server has it when asked. */
  const now = () => vi.mocked(getScoringState).getMockImplementation()!(M);
  const reading: Phone = {
    ...phone,
    read: async () => {
      const { data, base } = (await now()) as unknown as { data: unknown; base: unknown };
      return { snapshot: data, base };
    },
  };
  const kept = async () =>
    (await getConfirmedState<{ snapshot: { match: { innings: Array<{ total_runs: number }> } } }>(M))?.snapshot.match.innings[0]!.total_runs;
  const settle = () => act(() => new Promise((r) => setTimeout(r, 30)));

  // Reopened without signal, the score was without the ball the app had sent.
  it("does not keep a late first read over what the app sent and read since", async () => {
    ball("a1");
    let arrive = () => undefined as void;
    const early = await now();
    vi.mocked(getScoringState).mockReturnValueOnce(new Promise((r) => (arrive = () => r(early))) as never);
    const { unmount } = renderHook(() => useScoring(M));
    await waitFor(() => expect(getScoringState).toHaveBeenCalled());
    unmount();
    const round = sendWaiting(reading);
    await waitFor(() => expect(requests).toEqual([["a1"]]));
    answer();
    await round;
    await waitFor(async () => expect(await kept()).toBe(1));
    arrive();
    await settle();
    expect(await kept()).toBe(1);
  });

  // The app joins the page's own send, and reads the match after it.
  it("does not count a ball twice that the page sent and the app read back", async () => {
    const { result, unmount } = renderHook(() => useScoring(M));
    await waitFor(() => expect(result.current.loading).toBe(false));
    ball("a1");
    void ownerOf(M)!();
    await waitFor(() => expect(requests).toHaveLength(1));
    vi.mocked(getScoringState).mockImplementationOnce(async () => {
      throw new Error("No signal");
    });
    unmount();
    const round = sendWaiting({
      ...reading,
      read: async () => ({ snapshot: { match: { innings: [{ total_runs: log.length }] } }, base: null }),
    });
    answer();
    await round;
    await settle();
    expect(await kept()).toBe(1);
    expect(getSavedUnread(M)).toEqual([]);
  });

  // It went on trying, whoever had signed in on the phone since.
  it("leaves what got no reply to the app, which asks who is signed in", async () => {
    const stop = onQueueFree(() => undefined);
    const { result, unmount } = renderHook(() => useScoring(M));
    await waitFor(() => expect(result.current.loading).toBe(false));
    ball("a1");
    let fail = () => undefined as void;
    vi.mocked(fetch).mockImplementation(() => new Promise((_, no) => (fail = () => no(new TypeError("Network request failed")))));
    vi.mocked(fetch).mockClear();
    void ownerOf(M)!();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    unmount();
    vi.useFakeTimers();
    fail();
    await vi.advanceTimersByTimeAsync(120_000);
    vi.useRealTimers();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(getPendingActions(M)).toHaveLength(1);
    stop();
  });
});

describe("useScoring: opened by somebody who may not score the match", () => {
  it("sends nothing of what waits until it is known that they may", async () => {
    ball("a1");
    let may = false;
    const options = { maySend: () => may };
    const { result } = renderHook(() => useScoring(M, options));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    await act(async () => void (await ownerOf(M)!()));
    expect(requests).toEqual([]);
    expect(getPendingActions(M)).toHaveLength(1);

    may = true;
    act(() => void result.current.sendQueued());
    await waitFor(() => expect(requests).toEqual([["a1"]]));
    await act(async () => answer());
    await waitFor(() => expect(getPendingActions(M)).toEqual([]));
  });
});

describe("useScoring: opened while it is not known whether a ball was saved", () => {
  const shown = (r: { current: ReturnType<typeof useScoring> }) => [runs(r.current.match), r.current.pendingCount];

  // The server had the ball, its reply was lost, and the page was reloaded:
  // the score it reads holds the ball already.
  it("does not show a ball twice that the score it reads holds", async () => {
    ball("a1");
    ball("a2");
    log = ["a1"];
    const queue = JSON.parse(localStorage.getItem(`cric_pending_actions_${M}`) ?? "null");
    expect(queue).toHaveLength(2);
    const { result } = renderHook(() => useScoring(M, { maySend: () => false }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(shown(result)).toEqual([1, 1]);
    expect(getPendingActions(M).map((a) => a.queueId)).toEqual(["a2"]);
  });

  it("waits for the reply that the page before it is still waiting for", async () => {
    const before = renderHook(() => useScoring(M));
    await waitFor(() => expect(before.result.current.loading).toBe(false));
    ball("a1");
    void ownerOf(M)!();
    await waitFor(() => expect(requests).toHaveLength(1));
    before.unmount();
    vi.mocked(getScoringState).mockClear();
    const { result } = renderHook(() => useScoring(M));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(getScoringState).not.toHaveBeenCalled();
    await act(async () => answer());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(shown(result)).toEqual([1, 0]);
    expect(getSavedUnread(M)).toEqual([]);
  });

  // The old page's next try got through first, and the open one never knew.
  it("is the only one to try again, not the page closed before it", async () => {
    const before = renderHook(() => useScoring(M));
    await waitFor(() => expect(before.result.current.loading).toBe(false));
    ball("a1");
    let fail = () => undefined as void;
    const site = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((_, no) => (fail = () => no(new TypeError("Network request failed")))));
    void ownerOf(M)!();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    before.unmount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fail();
    await vi.advanceTimersByTimeAsync(10);
    vi.mocked(fetch).mockClear();
    vi.mocked(fetch).mockImplementation(site);
    requests = [["earlier"]];
    renderHook(() => useScoring(M, { maySend: () => false }));
    await vi.advanceTimersByTimeAsync(120_000);
    vi.useRealTimers();
    expect(fetch).not.toHaveBeenCalled();
    expect(getPendingActions(M)).toHaveLength(1);
  });

  /** Time goes by for the page, its reads and its retries. */
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** A page that closed with "a1" on its way, the reply still to come. */
  async function closedWhileSending() {
    const before = renderHook(() => useScoring(M));
    await waitFor(() => expect(before.result.current.loading).toBe(false));
    ball("a1");
    let lose = () => undefined as void;
    const site = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementationOnce((...sent) => Promise.race([site(...sent), new Promise<never>((_, no) => (lose = () => no(new TypeError("Network request failed"))))]));
    void ownerOf(M)!();
    await waitFor(() => expect(requests).toHaveLength(1));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    before.unmount();
    vi.mocked(getScoringState).mockClear();
    return { lose: () => lose() };
  }
  /** Reads that answer when told to, with the state of when they were asked. */
  function holdReads() {
    const site = vi.mocked(getScoringState).getMockImplementation()!;
    const held: Array<() => void> = [];
    vi.mocked(getScoringState).mockImplementation(async (...asked) => {
      const state = await site(...asked);
      await new Promise<void>((r) => held.push(r));
      return state;
    });
    return held;
  }
  afterEach(() => vi.useRealTimers());

  it("has its balls sent by the page before it, when it is closed again before it could", async () => {
    const { lose } = await closedWhileSending();
    lose();
    await wait(10);
    vi.mocked(getScoringState).mockImplementation(() => new Promise(() => undefined));
    const again = renderHook(() => useScoring(M));
    await wait(3_000);
    expect(requests).toHaveLength(1);
    again.unmount();
    await wait(60_000);
    expect(requests.slice(1)).toEqual([["a1"]]);
    expect(getPendingActions(M)).toEqual([]);
  });

  it("waits 4 seconds in all, also when the app took over that request", async () => {
    const stop = onQueueFree(() => void sendWaiting(phone));
    await closedWhileSending();
    renderHook(() => useScoring(M));
    await wait(4_200);
    expect(getScoringState).toHaveBeenCalledTimes(1);
    // Nothing on its way for the next test.
    stop();
    answer();
    await wait(10);
  });

  // Shown without the ball, the next one was refused as if another phone had
  // scored.
  it("reads again when a ball was saved while it read", async () => {
    const reads = holdReads();
    ball("a1");
    const { result } = renderHook(() => useScoring(M));
    await waitFor(() => expect(reads).toHaveLength(1));
    void ownerOf(M)!();
    await waitFor(() => expect(requests).toHaveLength(1));
    await act(async () => answer());
    await waitFor(() => expect(getPendingActions(M)).toEqual([]));
    for (let i = 0; i < 4; i += 1) await act(async () => reads[i]?.());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(shown(result)).toEqual([1, 0]);
  });

  it("reads again when the page before it heard while it read", async () => {
    await closedWhileSending();
    const reads = holdReads();
    const { result } = renderHook(() => useScoring(M));
    await wait(4_200);
    expect(reads).toHaveLength(1);
    await act(async () => answer());
    await wait(10);
    for (let i = 0; i < 8; i += 1) {
      reads.splice(0).forEach((go) => go());
      await wait(10);
    }
    expect(shown(result)).toEqual([1, 0]);
    expect(getSavedUnread(M)).toEqual([]);
  });

  // Closed again before the score is read, it is all there is of them.
  it("hears of one while it waits, and keeps what was saved and not read before", async () => {
    await closedWhileSending();
    setSavedUnread(M, [{ queueId: "a0", type: "setBowler" } as QueuedAction]);
    renderHook(() => useScoring(M));
    await wait(1_000);
    holdReads();
    await act(async () => answer());
    await wait(10);
    expect(getSavedUnread(M).map((a) => a.queueId)).toEqual(["a0", "a1"]);
  });

  // The answer came before the page underneath had started again.
  it("hears of one as the page over it closes, and keeps what that one knew", async () => {
    const under = renderHook(() => useScoring(M));
    await waitFor(() => expect(under.result.current.loading).toBe(false));
    const over = renderHook(() => useScoring(M));
    await waitFor(() => expect(over.result.current.loading).toBe(false));
    ball("a1");
    void ownerOf(M)!();
    await waitFor(() => expect(requests).toHaveLength(1));
    setSavedUnread(M, [{ queueId: "a0", type: "setBowler" } as QueuedAction]);
    holdReads();
    await act(async () => {
      over.unmount();
      answer();
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(getSavedUnread(M).map((a) => a.queueId)).toEqual(["a0", "a1"]);
  });

  // Its read held a ball that the page over it was sending, and took it off
  // the queue: that page did not hear, and its next ball was refused.
  it("leaves the score to the page over it, whatever it still reads", async () => {
    const under = renderHook(() => useScoring(M));
    await waitFor(() => expect(under.result.current.loading).toBe(false));
    const site = vi.mocked(getScoringState).getMockImplementation()!;
    let read = () => undefined as void;
    vi.mocked(getScoringState).mockImplementationOnce(async (...asked) => {
      await new Promise<void>((r) => (read = r));
      return site(...asked);
    });
    vi.mocked(getScoringState).mockClear();
    void under.result.current.syncFromDb();
    await waitFor(() => expect(getScoringState).toHaveBeenCalled());
    const over = renderHook(() => useScoring(M));
    await waitFor(() => expect(over.result.current.loading).toBe(false));
    ball("a1");
    void ownerOf(M)!();
    await waitFor(() => expect(requests).toHaveLength(1));
    log = ["a1"];
    await act(async () => read());
    expect(getPendingActions(M)).toHaveLength(1);
    await act(async () => answer());
    await waitFor(() => expect(shown(over.result)).toEqual([1, 0]));
  });

  it("hears of a ball sent by the page before it, and reads until it has it", async () => {
    await closedWhileSending();
    const { result } = renderHook(() => useScoring(M));
    await wait(6_000);
    expect(shown(result)).toEqual([0, 1]);
    vi.mocked(getScoringState).mockRejectedValueOnce(new Error("No answer"));
    await act(async () => answer());
    await wait(10);
    expect(getSavedUnread(M).map((a) => a.queueId)).toEqual(["a1"]);
    await wait(30_000);
    expect(shown(result)).toEqual([1, 0]);
    expect(getSavedUnread(M)).toEqual([]);
    expect(requests).toEqual([["a1"]]);
  });
});
