import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  enqueuePendingBall,
  getPendingBalls,
  hasPendingBalls,
  removePendingBall,
  clearPendingBalls,
  enqueueAction,
  getPendingActions,
  getPendingCount,
  isQueued,
  removeAction,
  popLastAction,
  clearPendingActions,
  clearAllPending,
  flushPendingActions,
  isFatalSyncError,
  getDeadLetterActions,
  getDeadLetterCount,
  pruneOldDeadLetters,
  clearDeadLetterActions,
  skipHeadAction,
  refusedHeadAction,
  requeueDeadLetters,
  discardDeadLetter,
  postReplayBatch,
  replayTimeoutMs,
  toReplayBatch,
  type PendingBallParams,
  type QueuedActionType,
  type ReplayTransport,
} from "./offline-queue";
import type {
  ReplayActionResult,
  ReplayBatch,
} from "./scoring-replay/protocol";

type Handler = (payload: unknown, id: string) => Promise<{ error: string | null }>;
type ActionFlushHandlers = Partial<Record<QueuedActionType, Handler>>;

/**
 * A stand-in for POST /api/scoring/replay: runs each action through its
 * handler in order and stops at the first failure. A handler that throws
 * loses the whole reply (the transport throws, like a dropped connection).
 */
function routeLike(handlers: ActionFlushHandlers): ReplayTransport {
  return async (batch) => {
    const results: ReplayActionResult[] = [];
    for (const a of batch.actions) {
      const handler = handlers[a.type as QueuedActionType];
      const res = handler
        ? await handler(a.payload, a.id)
        : { error: `unsupported_action_type: ${a.type}` };
      if (res.error) {
        results.push({ id: a.id, status: "failed", error: res.error });
        break;
      }
      results.push({ id: a.id, status: "applied" });
    }
    return { ok: true, response: { v: 1, results } };
  };
}

describe("Offline Scorer Queue", () => {
  const matchId = "match-offline-123";
  const dummyBall: PendingBallParams = {
    matchId,
    bowlerId: "bowler-1",
    batsmanId: "bat-1",
    nonStrikerId: "bat-2",
    event: { runsScored: 4, shotZone: "cover" },
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("enqueues and retrieves offline balls in FIFO order", () => {
    expect(hasPendingBalls(matchId)).toBe(false);

    const q1 = enqueuePendingBall(dummyBall);
    const q2 = enqueuePendingBall({
      ...dummyBall,
      event: { runsScored: 1, isWicket: false },
    });

    expect(hasPendingBalls(matchId)).toBe(true);
    const pending = getPendingBalls(matchId);
    expect(pending).toHaveLength(2);
    expect(pending[0]!.queueId).toBe(q1.queueId);
    expect(pending[0]!.event.runsScored).toBe(4);
    expect(pending[1]!.queueId).toBe(q2.queueId);
    expect(pending[1]!.event.runsScored).toBe(1);
  });

  it("removes single ball from queue by id", () => {
    const q1 = enqueuePendingBall(dummyBall);
    const q2 = enqueuePendingBall({
      ...dummyBall,
      event: { runsScored: 6 },
    });

    removePendingBall(matchId, q1.queueId);
    const remaining = getPendingBalls(matchId);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.queueId).toBe(q2.queueId);

    removePendingBall(matchId, q2.queueId);
    expect(hasPendingBalls(matchId)).toBe(false);
  });

  it("clears all pending balls for match", () => {
    enqueuePendingBall(dummyBall);
    enqueuePendingBall(dummyBall);
    expect(getPendingBalls(matchId)).toHaveLength(2);

    clearPendingBalls(matchId);
    expect(getPendingBalls(matchId)).toHaveLength(0);
  });

  it("flushes balls sequentially to server submitFn", async () => {
    enqueuePendingBall({ ...dummyBall, event: { runsScored: 1 } });
    enqueuePendingBall({ ...dummyBall, event: { runsScored: 4 } });

    const submitFn = vi.fn().mockResolvedValue({ error: null });

    const result = await flushPendingActions(
      matchId,
      routeLike({ recordBall: submitFn }),
    );
    expect(result.synced).toBe(2);
    expect(result.failed).toBe(0);
    expect(submitFn).toHaveBeenCalledTimes(2);
    expect(hasPendingBalls(matchId)).toBe(false);
  });

  it("halts flushing on error to preserve strict delivery sequence", async () => {
    enqueuePendingBall({ ...dummyBall, event: { runsScored: 1 } });
    enqueuePendingBall({ ...dummyBall, event: { runsScored: 4 } });

    // First ball fails with network/server error
    const submitFn = vi.fn().mockResolvedValueOnce({ error: "Network timeout" });

    const result = await flushPendingActions(
      matchId,
      routeLike({ recordBall: submitFn }),
    );
    expect(result.synced).toBe(0);
    expect(result.failed).toBe(1);
    expect(submitFn).toHaveBeenCalledTimes(1);

    // Queue must retain both balls
    expect(getPendingBalls(matchId)).toHaveLength(2);
  });

  describe("Unified Multi-Action Queue", () => {
    it("enqueues and retrieves actions of different types", () => {
      enqueueAction(matchId, "setBatsmen", {
        strikerId: "bat-1",
        nonStrikerId: "bat-2",
      });
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      enqueueAction(matchId, "endInnings", {} as Record<string, never>);
      enqueueAction(matchId, "undoLastBall", {} as Record<string, never>);

      const actions = getPendingActions(matchId);
      expect(actions).toHaveLength(4);
      expect(actions[0]!.type).toBe("setBatsmen");
      expect(actions[1]!.type).toBe("setBowler");
      expect(actions[2]!.type).toBe("endInnings");
      expect(actions[3]!.type).toBe("undoLastBall");
      expect(getPendingCount(matchId)).toBe(4);
    });

    it("pops the last queued action for undo", () => {
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-2" });

      const popped = popLastAction(matchId);
      expect(popped).not.toBeNull();
      expect(popped!.type).toBe("setBowler");
      expect((popped!.payload as { bowlerId: string }).bowlerId).toBe("bowl-2");
      expect(getPendingActions(matchId)).toHaveLength(1);

      popLastAction(matchId);
      expect(popLastAction(matchId)).toBeNull();
      expect(getPendingCount(matchId)).toBe(0);
    });

    it("clears all pending actions with clearPendingActions and clearAllPending", () => {
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      clearPendingActions(matchId);
      expect(getPendingActions(matchId)).toHaveLength(0);

      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-2" });
      clearAllPending(matchId);
      expect(getPendingActions(matchId)).toHaveLength(0);
    });

    it("removes a specific action by ID", () => {
      const a1 = enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      const a2 = enqueueAction(matchId, "setBowler", { bowlerId: "bowl-2" });

      removeAction(matchId, a1.queueId);
      const remaining = getPendingActions(matchId);
      expect(remaining).toHaveLength(1);
      expect(remaining[0]!.queueId).toBe(a2.queueId);
    });

    it("flushes mixed actions in sequential order", async () => {
      enqueueAction(matchId, "setBatsmen", {
        strikerId: "bat-1",
        nonStrikerId: "bat-2",
      });
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      enqueueAction(matchId, "recordBall", dummyBall);
      enqueueAction(matchId, "undoLastBall", {} as Record<string, never>);
      enqueueAction(matchId, "endInnings", {} as Record<string, never>);
      const queued = getPendingActions(matchId).map((a) => a.queueId);
      const getQueueIds = () => queued;

      const handlers: ActionFlushHandlers = {
        setBatsmen: vi.fn().mockResolvedValue({ error: null }),
        setBowler: vi.fn().mockResolvedValue({ error: null }),
        recordBall: vi.fn().mockResolvedValue({ error: null }),
        undoLastBall: vi.fn().mockResolvedValue({ error: null }),
        endInnings: vi.fn().mockResolvedValue({ error: null }),
      };

      const result = await flushPendingActions(matchId, routeLike(handlers));
      expect(result.synced).toBe(5);
      expect(result.failed).toBe(0);
      // Each action is sent with its queueId (idempotency key).
      const ids = getQueueIds();
      expect(handlers.setBatsmen).toHaveBeenCalledWith(
        { strikerId: "bat-1", nonStrikerId: "bat-2" },
        ids[0],
      );
      expect(handlers.setBowler).toHaveBeenCalledWith({ bowlerId: "bowl-1" }, ids[1]);
      expect(handlers.recordBall).toHaveBeenCalledWith(dummyBall, ids[2]);
      expect(handlers.undoLastBall).toHaveBeenCalledTimes(1);
      expect(handlers.endInnings).toHaveBeenCalledTimes(1);
      expect(getPendingActions(matchId)).toHaveLength(0);
    });

    it("stops sequential execution if an action fails", async () => {
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      enqueueAction(matchId, "recordBall", dummyBall);

      const handlers: ActionFlushHandlers = {
        setBatsmen: vi.fn().mockResolvedValue({ error: null }),
        setBowler: vi.fn().mockResolvedValue({ error: "DB Error" }),
        recordBall: vi.fn().mockResolvedValue({ error: null }),
        undoLastBall: vi.fn().mockResolvedValue({ error: null }),
        endInnings: vi.fn().mockResolvedValue({ error: null }),
      };

      const result = await flushPendingActions(matchId, routeLike(handlers));
      expect(result.synced).toBe(0);
      expect(result.failed).toBe(1);
      expect(handlers.setBowler).toHaveBeenCalledTimes(1);
      expect(handlers.recordBall).not.toHaveBeenCalled();
      expect(getPendingActions(matchId)).toHaveLength(2);
    });

    it("handles unexpected thrown network errors gracefully", async () => {
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });

      const handlers: ActionFlushHandlers = {
        setBatsmen: vi.fn().mockResolvedValue({ error: null }),
        setBowler: vi.fn().mockRejectedValue(new Error("Fatal crash")),
        recordBall: vi.fn().mockResolvedValue({ error: null }),
        undoLastBall: vi.fn().mockResolvedValue({ error: null }),
        endInnings: vi.fn().mockResolvedValue({ error: null }),
      };

      const result = await flushPendingActions(matchId, routeLike(handlers));
      expect(result.synced).toBe(0);
      expect(result.failed).toBe(1);
      expect(getPendingActions(matchId)).toHaveLength(1);
    });

    it("routes fatal sync errors to Dead Letter Queue without halting queue drain", async () => {
      // Corrupt/poisoned head action with fatal authorization error
      enqueueAction(matchId, "recordBall", dummyBall);
      // Valid subsequent action
      enqueueAction(matchId, "setBatsmen", {
        strikerId: "bat-1",
        nonStrikerId: "bat-2",
      });

      const handlers: ActionFlushHandlers = {
        recordBall: vi.fn().mockResolvedValue({ error: "not_authorized: permission denied" }),
        setBatsmen: vi.fn().mockResolvedValue({ error: null }),
        setBowler: vi.fn().mockResolvedValue({ error: null }),
        undoLastBall: vi.fn().mockResolvedValue({ error: null }),
        endInnings: vi.fn().mockResolvedValue({ error: null }),
      };

      const result = await flushPendingActions(matchId, routeLike(handlers));
      // Head action was moved to DLQ, 2nd action succeeded
      expect(result.failed).toBe(1);
      expect(result.synced).toBe(1);
      expect(handlers.recordBall).toHaveBeenCalledTimes(1);
      expect(handlers.setBatsmen).toHaveBeenCalledTimes(1);

      // Pending queue is now empty (head action unblocked!)
      expect(getPendingActions(matchId)).toHaveLength(0);

      // Dead letter queue captured the failed action
      expect(getDeadLetterCount(matchId)).toBe(1);
      const dlq = getDeadLetterActions(matchId);
      expect(dlq[0]!.action.type).toBe("recordBall");
      expect(dlq[0]!.error).toContain("not_authorized");
    });

    it("routes actions exceeding max retries to Dead Letter Queue and unblocks queue", async () => {
      enqueueAction(matchId, "setBowler", { bowlerId: "bowl-1" });
      enqueueAction(matchId, "recordBall", dummyBall);

      const handlers: ActionFlushHandlers = {
        setBowler: vi.fn().mockResolvedValue({ error: "Temporary server timeout" }),
        recordBall: vi.fn().mockResolvedValue({ error: null }),
        setBatsmen: vi.fn().mockResolvedValue({ error: null }),
        undoLastBall: vi.fn().mockResolvedValue({ error: null }),
        endInnings: vi.fn().mockResolvedValue({ error: null }),
      };

      // Attempt 1: retryCount becomes 1, queue stops to preserve order
      const r1 = await flushPendingActions(matchId, routeLike(handlers), { maxRetries: 3 });
      expect(r1.failed).toBe(1);
      expect(r1.synced).toBe(0);
      expect(getPendingActions(matchId)).toHaveLength(2);
      expect(getDeadLetterCount(matchId)).toBe(0);

      // Attempt 2: retryCount becomes 2
      const r2 = await flushPendingActions(matchId, routeLike(handlers), { maxRetries: 3 });
      expect(r2.failed).toBe(1);
      expect(r2.synced).toBe(0);
      expect(getPendingActions(matchId)).toHaveLength(2);
      expect(getDeadLetterCount(matchId)).toBe(0);

      // Attempt 3: retryCount reaches 3 -> moved to DLQ, subsequent recordBall drains!
      const r3 = await flushPendingActions(matchId, routeLike(handlers), { maxRetries: 3 });
      expect(r3.failed).toBe(1);
      expect(r3.synced).toBe(1);
      expect(getPendingActions(matchId)).toHaveLength(0);
      expect(getDeadLetterCount(matchId)).toBe(1);
    });

    it("supports manual head-of-queue skipping via skipHeadAction", () => {
      const a1 = enqueueAction(matchId, "recordBall", dummyBall);
      const a2 = enqueueAction(matchId, "setBowler", { bowlerId: "bowl-2" });

      expect(getPendingCount(matchId)).toBe(2);
      const skipped = skipHeadAction(matchId);
      expect(skipped).not.toBeNull();
      expect(skipped!.queueId).toBe(a1.queueId);

      // Pending queue now starts with a2
      const remaining = getPendingActions(matchId);
      expect(remaining).toHaveLength(1);
      expect(remaining[0]!.queueId).toBe(a2.queueId);

      // DLQ contains skipped item
      const dlq = getDeadLetterActions(matchId);
      expect(dlq).toHaveLength(1);
      expect(dlq[0]!.action.queueId).toBe(a1.queueId);
      expect(dlq[0]!.error).toContain("Manually skipped");

      clearDeadLetterActions(matchId);
      expect(getDeadLetterActions(matchId)).toHaveLength(0);
      expect(getDeadLetterCount(matchId)).toBe(0);
    });

    it("enqueues and flushes startSuperOver actions", async () => {
      enqueueAction(matchId, "startSuperOver", {} as Record<string, never>);

      const handlers: ActionFlushHandlers = {
        setBatsmen: vi.fn().mockResolvedValue({ error: null }),
        setBowler: vi.fn().mockResolvedValue({ error: null }),
        recordBall: vi.fn().mockResolvedValue({ error: null }),
        undoLastBall: vi.fn().mockResolvedValue({ error: null }),
        endInnings: vi.fn().mockResolvedValue({ error: null }),
        startSuperOver: vi.fn().mockResolvedValue({ error: null }),
      };

      const result = await flushPendingActions(matchId, routeLike(handlers));
      expect(result.synced).toBe(1);
      expect(result.failed).toBe(0);
      expect(handlers.startSuperOver).toHaveBeenCalledTimes(1);
      expect(getPendingActions(matchId)).toHaveLength(0);
    });
  });
});

describe("Offline queue replay through /api/scoring/replay", () => {
  const matchId = "match-replay-1";
  const ball = (runs: number): PendingBallParams => ({
    matchId,
    bowlerId: "b1",
    batsmanId: "a1",
    nonStrikerId: "a2",
    event: { runsScored: runs },
  });

  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("sends the queue in order, in batches of at most batchSize", async () => {
    for (let i = 0; i < 12; i++) enqueuePendingBall(ball(i % 4));
    const ids = getPendingActions(matchId).map((a) => a.queueId);
    const sent: string[][] = [];
    const route = routeLike({ recordBall: async () => ({ error: null }) });
    const result = await flushPendingActions(matchId, async (batch) => {
      expect(batch).toMatchObject({ v: 1, matchId });
      sent.push(batch.actions.map((a) => a.id));
      return route(batch);
    });
    expect(result).toMatchObject({ synced: 12, failed: 0 });
    expect(sent.map((s) => s.length)).toEqual([10, 2]);
    expect(sent.flat()).toEqual(ids);
  });

  it("drops duplicates: a batch whose reply was lost is re-sent and recognised", async () => {
    enqueuePendingBall(ball(1));
    enqueuePendingBall(ball(2));
    const applied = new Set<string>();
    let loseReply = true;
    const send: ReplayTransport = async (batch) => {
      const results = batch.actions.map((a): ReplayActionResult => {
        const dup = applied.has(a.id);
        applied.add(a.id);
        return { id: a.id, status: dup ? "duplicate" : "applied" };
      });
      if (loseReply) {
        loseReply = false;
        throw new TypeError("Failed to fetch");
      }
      return { ok: true, response: { v: 1, results } };
    };

    expect(await flushPendingActions(matchId, send)).toMatchObject({ synced: 0, failed: 1 });
    expect(getPendingActions(matchId)).toHaveLength(2);
    expect(getPendingActions(matchId)[0]!.retryCount).toBe(1);

    expect(await flushPendingActions(matchId, send)).toMatchObject({ synced: 2, failed: 0 });
    expect(getPendingActions(matchId)).toHaveLength(0);
    expect(applied.size).toBe(2);
  });

  it("keeps the queue untouched when the server refuses the batch (unknown version, signed out)", async () => {
    enqueuePendingBall(ball(1));
    const before = getPendingActions(matchId);
    for (const [status, code] of [
      [400, "unsupported_version"],
      [401, "not_authenticated"],
    ] as const) {
      const result = await flushPendingActions(matchId, async () => ({
        ok: false,
        status,
        code,
        message: "refused",
      }));
      expect(result).toMatchObject({
        synced: 0,
        failed: 0,
        errorCode: code,
        errorMessage: "refused",
      });
      expect(getPendingActions(matchId)).toEqual(before);
      expect(getDeadLetterCount(matchId)).toBe(0);
    }
  });

  it("treats a 5xx like no reply: the queue stays whole and in order, however often", async () => {
    for (const [id, runs] of [["A", 1], ["B", 2], ["C", 3]] as const) {
      enqueueAction(matchId, "recordBall", ball(runs), id, { instant: true });
    }
    const sent: string[][] = [];
    let down = 5;
    const send: ReplayTransport = async (batch) => {
      sent.push(batch.actions.map((a) => `${a.id}${a.resent ? "+" : ""}`));
      if (down > 0) {
        down -= 1;
        return { ok: false, status: 503, code: "http_503", message: "Service Unavailable" };
      }
      return routeLike({ recordBall: async () => ({ error: null }) })(batch);
    };
    for (let i = 0; i < 5; i += 1) {
      expect(await flushPendingActions(matchId, send, { maxRetries: 2 })).toMatchObject({
        synced: 0,
        failed: 1,
      });
    }
    expect(getPendingActions(matchId).map((a) => a.queueId)).toEqual(["A", "B", "C"]);
    expect(getDeadLetterCount(matchId)).toBe(0);
    // Not a refusal: nothing may be skipped.
    expect(refusedHeadAction(matchId)).toBeNull();

    // The server is back: everything, in order, as resends.
    expect(await flushPendingActions(matchId, send)).toMatchObject({ synced: 3, failed: 0 });
    expect(sent.at(-1)).toEqual(["A+", "B+", "C+"]);
    expect(getPendingActions(matchId)).toHaveLength(0);
  });

  it("marks an action sent before as resent, and never gives up on one that got no reply", async () => {
    enqueuePendingBall(ball(1));
    const seen: Array<boolean | undefined> = [];
    const offline: ReplayTransport = async (batch) => {
      seen.push(batch.actions[0]!.resent);
      throw new TypeError("Failed to fetch");
    };
    for (let i = 0; i < 5; i++) {
      await flushPendingActions(matchId, offline, { maxRetries: 2 });
    }
    expect(seen).toEqual([undefined, true, true, true, true]);
    expect(getPendingActions(matchId)).toHaveLength(1);
    expect(getDeadLetterCount(matchId)).toBe(0);
  });

  it("lets only a head the server refused be skipped, never one that went unanswered", async () => {
    enqueuePendingBall(ball(1));
    enqueuePendingBall(ball(2));
    // No reply (weak signal): it may yet be saved, so it is not skippable.
    await flushPendingActions(matchId, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(refusedHeadAction(matchId)).toBeNull();
    // The server answers with a refusal (not fatal: retried, not dropped).
    await flushPendingActions(
      matchId,
      routeLike({ recordBall: async () => ({ error: "Try again later" }) }),
      { maxRetries: 5 },
    );
    const head = refusedHeadAction(matchId);
    expect(head?.queueId).toBe(getPendingActions(matchId)[0]!.queueId);
    expect(head?.lastError).toBe("Try again later");
    // Unanswered again: no longer skippable.
    await flushPendingActions(matchId, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(refusedHeadAction(matchId)).toBeNull();
  });

  it("puts dead-lettered actions back in order to send again, or discards one", async () => {
    enqueueAction(matchId, "setBowler", { bowlerId: "b9" }, "q1", { instant: true });
    enqueueAction(matchId, "recordBall", ball(4), "q2", { instant: true });
    enqueueAction(matchId, "recordBall", ball(1), "q3", { instant: true });
    // The first is refused for good: it and the two after it are dropped.
    await flushPendingActions(
      matchId,
      routeLike({ setBowler: async () => ({ error: "invalid bowler" }) }),
    );
    expect(getDeadLetterActions(matchId).map((d) => d.action.queueId)).toEqual([
      "q1",
      "q2",
      "q3",
    ]);

    discardDeadLetter(matchId, "q1");
    expect(requeueDeadLetters(matchId)).toBe(2);
    expect(getDeadLetterCount(matchId)).toBe(0);
    const back = getPendingActions(matchId);
    expect(back.map((a) => a.queueId)).toEqual(["q2", "q3"]);
    // Sent again as offline-mode actions under the same ids.
    expect(back.every((a) => !a.instant && !a.lastError && !a.refused)).toBe(
      true,
    );
  });

  it("passes on the documents of the batch that applied every action", async () => {
    enqueuePendingBall(ball(1));
    enqueuePendingBall(ball(2));
    const delta = { match: { id: matchId }, innings: [], overs: [] };
    const route = routeLike({ recordBall: async () => ({ error: null }) });
    const res = await flushPendingActions(matchId, async (batch) => {
      const out = await route(batch);
      return out.ok
        ? { ok: true, response: { ...out.response, delta: delta as never } }
        : out;
    });
    expect(res.applied).toEqual(
      expect.arrayContaining([expect.any(String), expect.any(String)]),
    );
    expect(res.delta).toBe(delta);

    // Two batches: the last batch's documents miss the first one's.
    for (let i = 0; i < 3; i++) enqueuePendingBall(ball(i));
    const split = await flushPendingActions(
      matchId,
      async (batch) => {
        const out = await route(batch);
        return out.ok
          ? { ok: true, response: { ...out.response, delta: delta as never } }
          : out;
      },
      { batchSize: 2 },
    );
    expect(split.synced).toBe(3);
    expect(split.delta).toBeNull();
  });

  it("drops a refused instant action and everything queued after it", async () => {
    enqueueAction(matchId, "recordBall", ball(1), "i1", { instant: true });
    enqueueAction(matchId, "recordBall", ball(2), "i2", { instant: true });
    enqueueAction(matchId, "setBowler", { bowlerId: "b9" }, "i3", {
      instant: true,
    });
    const recordBall = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValue({ error: "match_not_live" });
    const res = await flushPendingActions(
      matchId,
      routeLike({ recordBall, setBowler: async () => ({ error: null }) }),
    );
    // A transient-looking error is tried once more first.
    expect(recordBall).toHaveBeenCalledTimes(3);
    expect(res.synced).toBe(1);
    expect(res.rejected).toMatchObject({
      action: { queueId: "i2" },
      error: "match_not_live",
      dependents: 1,
    });
    expect(getPendingActions(matchId)).toHaveLength(0);
    expect(getDeadLetterActions(matchId).map((d) => d.action.queueId)).toEqual([
      "i2",
      "i3",
    ]);
  });

  describe("a ball that was taken back here", () => {
    const queued = () => getPendingActions(matchId).map((a) => a.queueId);
    const notSaved = () => getDeadLetterActions(matchId).map((d) => d.action.queueId);

    it.each([false, true])("is gone with its own undo when it is refused, and what came after goes on (instant: %s)", async (instant) => {
      enqueueAction(matchId, "recordBall", ball(6), "six", { instant });
      enqueueAction(matchId, "recordBall", ball(4), "four", { instant });
      enqueueAction(matchId, "undoLastBall", {}, "no-four", { instant });
      enqueueAction(matchId, "undoLastBall", {}, "no-six", { instant });
      enqueueAction(matchId, "recordBall", ball(1), "one", { instant });
      const applied: string[] = [];
      const res = await flushPendingActions(matchId, async ({ actions }) => {
        const [first] = actions;
        const results: ReplayActionResult[] =
          first!.id === "six"
            ? [{ id: "six", status: "failed", code: "action_refused", error: "Scored elsewhere" }]
            : actions.map((a) => ({ id: a.id, status: "applied" }));
        applied.push(...results.filter((r) => r.status === "applied").map((r) => r.id));
        return { ok: true, response: { v: 1, results } };
      });
      expect(applied).toEqual(["four", "no-four", "one"]);
      expect(res).toMatchObject({ synced: 3, failed: 1, rejected: undefined });
      expect([queued(), notSaved()]).toEqual([[], []]);
    });

    it("is not listed with what goes because of an earlier refusal", async () => {
      const instant = { instant: true };
      enqueueAction(matchId, "setBowler", { bowlerId: "b9" }, "b9", instant);
      enqueueAction(matchId, "recordBall", ball(4), "four", instant);
      enqueueAction(matchId, "undoLastBall", {}, "no-four", instant);
      enqueueAction(matchId, "recordBall", ball(1), "one", instant);
      await flushPendingActions(matchId, routeLike({ setBowler: async () => ({ error: "invalid bowler" }) }));
      expect([queued(), notSaved()]).toEqual([[], ["b9", "one"]]);
    });

    it("is not listed when the scorer lets it go, and its undo is not sent", () => {
      enqueueAction(matchId, "retireBatter", { playerId: "a1", type: "retired_hurt" }, "hurt");
      enqueueAction(matchId, "undoLastBall", {}, "not-hurt");
      enqueueAction(matchId, "recordBall", ball(1), "one");
      expect(skipHeadAction(matchId)?.queueId).toBe("hurt");
      expect([queued(), notSaved()]).toEqual([["one"], []]);
    });
  });

  it("gives up on a player the squad could not take, and sends what came after", async () => {
    const instant = { instant: true };
    enqueueAction(
      matchId,
      "addSquadPlayer",
      { teamId: "TB", userId: "p1", name: "Pax", isNew: false },
      "a1",
      instant,
    );
    enqueueAction(matchId, "setBowler", { bowlerId: "p1" }, "a2", instant);
    enqueueAction(matchId, "recordBall", ball(1), "a3", instant);
    const done = vi.fn(async () => ({ error: null }));
    const res = await flushPendingActions(matchId, async (batch) => {
      if (batch.actions[0]!.type !== "addSquadPlayer")
        return routeLike({ setBowler: done, recordBall: done })(batch);
      const results: ReplayActionResult[] = [
        { id: "a1", status: "failed", code: "action_refused", error: "Not yours to add" },
      ];
      return { ok: true, response: { v: 1, results } };
    });
    expect(done).toHaveBeenCalledTimes(2);
    expect(res).toMatchObject({ synced: 2, failed: 1, rejected: undefined });
    expect(getPendingActions(matchId)).toHaveLength(0);
    expect(getDeadLetterActions(matchId)).toMatchObject([
      { action: { queueId: "a1" }, error: "Not yours to add" },
    ]);
  });

  it("never takes a database that did not answer for a final refusal", () => {
    expect(isFatalSyncError("not_authorized")).toBe(true);
    for (const error of [
      "16 UNAUTHENTICATED: Request had invalid authentication credentials",
      "7 PERMISSION_DENIED: Missing or insufficient permissions",
      "14 UNAVAILABLE: Name resolution failed",
      "read ECONNRESET",
      "3 INVALID_ARGUMENT: The referenced transaction has expired or is no longer valid.",
    ]) {
      expect(isFatalSyncError(error)).toBe(false);
    }
  });

  it("drops a refused instant action at once when the error is fatal", async () => {
    enqueueAction(matchId, "recordBall", ball(1), "f1", { instant: true });
    const recordBall = vi.fn().mockResolvedValue({ error: "not_authorized" });
    const res = await flushPendingActions(matchId, routeLike({ recordBall }));
    expect(recordBall).toHaveBeenCalledTimes(1);
    expect(res.rejected?.dependents).toBe(0);
  });

  it("gives up at once on an action the server refused by its rules, though worded for people", async () => {
    // As the route answers a crease conflict: the wording carries no code.
    const crease = "The batters at the crease had changed, perhaps on another phone.";
    const refuse = (code: "action_refused" | "action_failed"): ReplayTransport =>
      vi.fn(async (batch) => ({
        ok: true as const,
        response: {
          v: 1,
          results: [
            { id: batch.actions[0]!.id, status: "failed" as const, code, error: crease },
          ],
        },
      }));

    // Offline mode: dead-lettered on the first answer, not re-sent three
    // times with backoff while the phone ignores the other scorer.
    enqueuePendingBall(ball(1), "o1");
    const send = refuse("action_refused");
    const res = await flushPendingActions(matchId, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(res.failed).toBe(1);
    expect(getPendingActions(matchId)).toHaveLength(0);
    expect(getDeadLetterActions(matchId)).toMatchObject([
      { action: { queueId: "o1" }, error: crease },
    ]);

    // Instant: dropped with what came after it, without the extra try.
    localStorage.clear();
    enqueueAction(matchId, "recordBall", ball(1), "n1", { instant: true });
    enqueueAction(matchId, "recordBall", ball(2), "n2", { instant: true });
    const sendInstant = refuse("action_refused");
    const out = await flushPendingActions(matchId, sendInstant);
    expect(sendInstant).toHaveBeenCalledTimes(1);
    expect(out.rejected).toMatchObject({ action: { queueId: "n1" }, dependents: 1 });

    // A failure that may pass is still tried again.
    localStorage.clear();
    enqueuePendingBall(ball(1), "t1");
    await flushPendingActions(matchId, refuse("action_failed"));
    expect(getPendingActions(matchId)).toMatchObject([
      { queueId: "t1", retryCount: 1 },
    ]);
  });

  it("sends the score each action was entered against, until the scorer sends it again", async () => {
    const basis = { innings: 1, balls: 14, runs: 23, wickets: 1 };
    enqueueAction(matchId, "recordBall", ball(1), "s1", { instant: true, basis });
    enqueueAction(matchId, "setBowler", { bowlerId: "b2" }, "s2", { instant: true });
    const batches: ReplayBatch[] = [];
    await flushPendingActions(matchId, async (batch) => {
      batches.push(batch);
      return {
        ok: true,
        response: {
          v: 1,
          results: [
            {
              id: "s1",
              status: "failed",
              code: "action_refused",
              error: "scored_elsewhere",
            },
          ],
        },
      };
    });
    expect(batches[0]!.actions[0]).toMatchObject({ id: "s1", basis });
    expect(batches[0]!.actions[1]).not.toHaveProperty("basis");

    // Sent again from the unsaved actions, having seen the score: as is.
    expect(requeueDeadLetters(matchId)).toBe(2);
    expect(getPendingActions(matchId)[0]).not.toHaveProperty("basis");
    expect(
      toReplayBatch(matchId, getPendingActions(matchId)).actions[0],
    ).not.toHaveProperty("basis");
  });

  it("runs one flush per match at a time", async () => {
    enqueuePendingBall(ball(1));
    const send = vi.fn(routeLike({ recordBall: async () => ({ error: null }) }));
    const [a, b] = await Promise.all([
      flushPendingActions(matchId, send),
      flushPendingActions(matchId, send),
    ]);
    expect(b).toBe(a);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("postReplayBatch posts JSON (keepalive) and reads results or the error code", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ v: 1, results: [{ id: "x", status: "applied" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "unsupported_version", message: "no v9" },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    const batch = {
      v: 1,
      matchId,
      actions: [{ id: "x", type: "undoLastBall", payload: {} }],
    };

    expect(await postReplayBatch(batch)).toEqual({
      ok: true,
      response: { v: 1, results: [{ id: "x", status: "applied" }] },
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/scoring/replay");
    expect(init).toMatchObject({
      method: "POST",
      keepalive: true,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
    });
    expect(JSON.parse(String(init.body))).toEqual(batch);

    expect(await postReplayBatch(batch)).toEqual({
      ok: false,
      status: 400,
      code: "unsupported_version",
      message: "no v9",
    });
    expect(await postReplayBatch(batch)).toMatchObject({
      ok: false,
      status: 502,
      code: "http_502",
    });
  });

  it("postReplayBatch takes an OK that it cannot read for no reply: the action may be saved", async () => {
    const batch = {
      v: 1,
      matchId,
      actions: [{ id: "x", type: "undoLastBall", payload: {} }],
    };
    // The line broke off in the middle of it; the sign-in page of a hotspot.
    for (const body of ['{"v":1,"results":[{"id":"x"', "<html>Sign in</html>"]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
      await expect(postReplayBatch(batch)).rejects.toThrow();
    }
  });

  it("postReplayBatch gives up on a request that gets no reply (a stalled connection)", async () => {
    vi.useFakeTimers();
    try {
      // A fetch that never settles until it is aborted.
      const fetchMock = vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      );
      vi.stubGlobal("fetch", fetchMock);
      const batch = {
        v: 1,
        matchId,
        actions: [{ id: "x", type: "undoLastBall", payload: {} }],
      };
      const sent = postReplayBatch(batch);
      const outcome = expect(sent).rejects.toThrow("aborted");
      await vi.advanceTimersByTimeAsync(replayTimeoutMs(1));
      await outcome;
    } finally {
      vi.useRealTimers();
    }
  });
});

/** Fills the site's storage to the last character with `key`-prefixed entries. */
function fill(prefix: string, value: (n: number) => string = () => "") {
  let n = 0;
  let size = 400_000;
  while (size >= 1) {
    try {
      localStorage.setItem(`${prefix}${n}`, value(n) + "x".repeat(size));
      n++;
    } catch {
      size = Math.floor(size / 2);
    }
  }
  return n;
}

describe("a full phone storage (12 Dec: picks showed but were never sent)", () => {
  beforeEach(() => localStorage.clear());

  it("makes room from other matches' copies and keeps the action", () => {
    localStorage.setItem("cric_pending_actions_other", JSON.stringify([
      { queueId: "q-other", matchId: "other", type: "setBowler", payload: { bowlerId: "b" }, enqueuedAt: 1 },
    ]));
    localStorage.setItem("cric_undo_history_other", "{}");
    // Weeks of matches scored on this phone, filling it.
    fill("cric_undo_history_old");
    expect(() => localStorage.setItem("probe", "x".repeat(200))).toThrow();

    const action = enqueueAction("m1", "setBowler", { bowlerId: "b1" });

    expect(isQueued("m1", action.queueId)).toBe(true);
    expect(getPendingActions("m1")).toHaveLength(1);
    expect(localStorage.getItem("cric_undo_history_old0")).toBeNull();
    // Never what only this phone has: another match's queued action and
    // the copies sending it needs.
    expect(getPendingActions("other")).toHaveLength(1);
    expect(localStorage.getItem("cric_undo_history_other")).toBe("{}");
  });

  it("says the action was not kept when nothing can make room, keeping what was queued", () => {
    const first = enqueueAction("m1", "setBowler", { bowlerId: "b1" });
    fill("someone_else_");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const second = enqueueAction("m1", "setBatsmen", { strikerId: "p1", nonStrikerId: "p2" });

    expect(isQueued("m1", second.queueId)).toBe(false);
    expect(isQueued("m1", first.queueId)).toBe(true);
    expect(getPendingActions("m1")).toHaveLength(1);
    expect(localStorage.getItem("someone_else_0")).not.toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("frees undo histories before the copies a match with queued actions needs", () => {
    localStorage.setItem("cric_pending_actions_other", JSON.stringify([
      { queueId: "q-other", matchId: "other", type: "setBowler", payload: { bowlerId: "b" }, enqueuedAt: 1 },
    ]));
    localStorage.setItem("cric_confirmed_state_other", "{}");
    localStorage.setItem("cric_match_cache_other", "{}");
    localStorage.setItem("cric_undo_history_other", "x".repeat(2000));
    fill("someone_else_");

    const action = enqueueAction("m1", "setBowler", { bowlerId: "b1" });

    expect(isQueued("m1", action.queueId)).toBe(true);
    expect(localStorage.getItem("cric_undo_history_other")).toBeNull();
    // Enough room came from the undo history: what reopening the other
    // match without signal needs stays.
    expect(localStorage.getItem("cric_confirmed_state_other")).toBe("{}");
    expect(localStorage.getItem("cric_match_cache_other")).toBe("{}");
  });

});

describe("a full phone storage never loses a queued or not-saved action", () => {
  beforeEach(() => localStorage.clear());

  it("never loses a skipped action when the not-saved list cannot be written", () => {
    enqueueAction("m1", "setBowler", { bowlerId: "b1" });
    fill("someone_else_");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(skipHeadAction("m1")).toBeNull();

    // Still queued, to be sent (or skipped once there is room).
    expect(getPendingActions("m1")).toHaveLength(1);
    expect(getDeadLetterCount("m1")).toBe(0);
    warn.mockRestore();
  });

  it("moves a refused action to the not-saved list once there is room", () => {
    enqueueAction("m1", "setBowler", { bowlerId: "b1" });
    fill("cric_undo_history_old");

    expect(skipHeadAction("m1")).not.toBeNull();
    expect(getPendingActions("m1")).toHaveLength(0);
    expect(getDeadLetterCount("m1")).toBe(1);
  });

  it("sends the not-saved actions again without losing them on a full storage", () => {
    enqueueAction("m1", "setBowler", { bowlerId: "b1" });
    expect(skipHeadAction("m1")).not.toBeNull();
    fill("someone_else_");

    const back = requeueDeadLetters("m1");

    // Wherever they are, each is in exactly one list.
    expect(back + getDeadLetterCount("m1")).toBe(1);
    expect(getPendingActions("m1")).toHaveLength(back);
  });

  it("keeps old-format queued balls when converting them on a full storage", () => {
    localStorage.setItem("cric_pending_balls_m1", JSON.stringify([
      { queueId: "old-1", matchId: "m1", enqueuedAt: 1, bowlerId: "b", batsmanId: "p1", nonStrikerId: "p2", event: { runsScored: 1 } },
    ]));
    fill("someone_else_");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(getPendingActions("m1").map((a) => a.queueId)).toEqual(["old-1"]);
    // Read again: still the one ball, from whichever list holds it.
    expect(getPendingActions("m1").map((a) => a.queueId)).toEqual(["old-1"]);
    warn.mockRestore();
  });
});

describe("pruneOldDeadLetters", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const NOW = 1_800_000_000_000;
  const list = (matchId: string, failedAt: number) =>
    localStorage.setItem(
      `cric_dead_letter_actions_${matchId}`,
      JSON.stringify([{ action: { queueId: "q", matchId }, failedAt, error: "x", retryCount: 0 }]),
    );

  beforeEach(() => localStorage.clear());

  it("removes other matches' not-saved lists once they are two weeks old, never a queue", () => {
    list("old", NOW - 15 * DAY);
    list("recent", NOW - 2 * DAY);
    list("on-screen", NOW - 30 * DAY);
    localStorage.setItem("cric_pending_actions_old", JSON.stringify([{ queueId: "a" }]));

    expect(pruneOldDeadLetters("on-screen", NOW)).toBe(1);

    expect(getDeadLetterCount("old")).toBe(0);
    expect(getDeadLetterCount("recent")).toBe(1);
    expect(getDeadLetterCount("on-screen")).toBe(1);
    expect(localStorage.getItem("cric_pending_actions_old")).not.toBeNull();
  });
});
