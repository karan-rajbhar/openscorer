/**
 * A ball held back while its scorer may say where it went: sent a little
 * later, but never lost, never twice, and never before what came first.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endHold, heldBall, holdBack, HOLD_MS, letGo, onHold } from "./held-ball";
import {
  enqueueAction,
  flushPendingActions,
  getDeadLetterActions,
  getPendingActions,
  removeAction,
  requeueDeadLetters,
  updateAction,
  type ReplayTransport,
} from "./offline-queue";
import { ownQueue } from "./queue-owner";
import type { ReplayActionResult } from "./scoring-replay/protocol";
import { sayWhere } from "./shot-question";

const M = "M1";
/** The balls of each request, and what the server has: each ball's place. */
let requests: string[][];
let log: Map<string, string | null>;
let refused: string[];
/** Before request number `n` (from 1) is looked at, and before its answer. */
let onRequest: (n: number) => unknown;
let onReply: (n: number) => unknown;
let close: () => void;

const send: ReplayTransport = async ({ actions }) => {
  requests.push(actions.map((a) => a.id));
  const n = requests.length;
  await onRequest(n);
  const results: ReplayActionResult[] = [];
  for (const { id, payload } of actions) {
    if (refused.includes(id)) {
      results.push({ id, status: "failed", code: "action_refused", error: "No" });
      break;
    }
    const known = log.has(id);
    const { event } = payload as { event?: { shotZone?: string | null } };
    if (!known) log.set(id, event?.shotZone ?? null);
    results.push({ id, status: known ? "duplicate" : "applied" });
  }
  await onReply(n);
  return { ok: true, response: { v: 1, results, delta: null } };
};
const flush = () => flushPendingActions(M, send);
const lost = () => {
  throw new TypeError("Network request failed");
};

/** A four, as the page scores it: in the queue, then held back or not. */
function four(id: string, hold = false) {
  const ball = enqueueAction(
    M,
    "recordBall",
    { matchId: M, bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2", event: { runsScored: 4 } as never },
    id,
    { instant: true },
  );
  if (hold && ball.type === "recordBall") holdBack(ball);
}
const waiting = () => getPendingActions(M).map((a) => a.queueId);
const notSaved = () => getDeadLetterActions(M).map((d) => d.action.queueId);
const held = () => heldBall(M)?.queueId ?? null;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  requests = [];
  log = new Map();
  refused = [];
  onRequest = onReply = () => undefined;
  // The match's scoring page is open: it alone sends.
  close = ownQueue(M, flush);
});
afterEach(() => {
  endHold(M);
  close();
  vi.useRealTimers();
});

describe("a ball held back", () => {
  it("is in the queue and not sent, while what came before it is", async () => {
    four("one");
    four("two", true);
    expect(await flush()).toMatchObject({ synced: 1, failed: 0 });
    expect(await flush()).toMatchObject({ synced: 0, failed: 0 });
    expect(requests).toEqual([["one"]]);
    expect(getPendingActions(M)).toMatchObject([{ queueId: "two" }]);
    expect(getPendingActions(M)[0]).not.toHaveProperty("sentAt");
  });

  it("goes as it is, once, when nobody says anything", async () => {
    four("one", true);
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
    expect(requests).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(held()).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toEqual([["one"]]);
    expect([...log]).toEqual([["one", null]]);
  });

  it("goes with the next ball, ahead of it", async () => {
    four("one", true);
    four("two");
    expect(held()).toBeNull();
    await flush();
    expect(requests).toEqual([["one", "two"]]);
  });

  it("goes when the next one is held back in its place", async () => {
    four("one", true);
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
    four("two", true);
    await flush();
    expect(requests).toEqual([["one"]]);
    // With its own ten seconds, not what the first had left.
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
    expect(held()).toBe("two");
    await vi.advanceTimersByTimeAsync(1);
    expect(requests).toEqual([["one"], ["two"]]);
  });

  it("waits behind one that gets no answer, and does not pass it", async () => {
    four("one");
    onRequest = (n) => n === 1 && lost();
    await flush();
    four("two", true);
    letGo(M);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toEqual([["one"], ["one", "two"]]);
    expect([...log.keys()]).toEqual(["one", "two"]);
    expect(waiting()).toEqual([]);
  });

  it("let go while the one before it is on its way, goes right after it", async () => {
    let answer = () => undefined as void;
    onReply = (n) => n === 1 && new Promise<void>((done) => (answer = done));
    four("one");
    const running = flush();
    four("two", true);
    await vi.advanceTimersByTimeAsync(0);
    letGo(M);
    answer();
    await running;
    expect(requests).toEqual([["one"], ["two"]]);
    expect(waiting()).toEqual([]);
  });

  it("is sent as any other when the app was closed meanwhile: only memory knows of it", async () => {
    four("one", true);
    close();
    vi.resetModules();
    const again = await import("./offline-queue");
    expect(await again.flushPendingActions(M, send)).toMatchObject({ synced: 1 });
    expect(requests).toEqual([["one"]]);
  });

  it("goes to what was not saved with the ball before it, which the server refused", async () => {
    four("one");
    four("two", true);
    refused = ["one"];
    await flush();
    expect(notSaved()).toEqual(["one", "two"]);
    expect(held()).toBeNull();
    // Sent again by the scorer: both, in their order.
    refused = [];
    expect(requeueDeadLetters(M)).toBe(2);
    await flush();
    expect(requests.at(-1)).toEqual(["one", "two"]);
  });

  it("is no longer held once what was not saved is behind it again", async () => {
    four("one");
    refused = ["one"];
    await flush();
    refused = [];
    four("two", true);
    requeueDeadLetters(M);
    expect(held()).toBeNull();
    await flush();
    expect(requests.at(-1)).toEqual(["two", "one"]);
  });

  it("taken back is gone: nothing is sent, and nobody asks", async () => {
    four("one", true);
    removeAction(M, "one");
    expect(held()).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toEqual([]);
  });

  it("of one match does not hold up another", async () => {
    four("one", true);
    enqueueAction("M2", "setBowler", { bowlerId: "b1" }, "other");
    await flushPendingActions("M2", send);
    expect(requests).toEqual([["other"]]);
    expect(held()).toBe("one");
  });

  it("tells who watches when it begins and when it is over", () => {
    const seen: (string | null)[] = [];
    const stop = onHold(() => seen.push(held()));
    four("one", true);
    four("two");
    four("three", true);
    letGo(M);
    stop();
    four("four", true);
    expect(seen).toEqual(["one", null, "three", null]);
  });
});

describe("saying where the shot went", () => {
  it("sends the ball at once, with the place", async () => {
    four("one", true);
    sayWhere(M, "one", "cover");
    expect(held()).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toEqual([["one"]]);
    expect([...log]).toEqual([["one", "cover"]]);
  });

  it("twice, by a second tap, says it once", async () => {
    four("one", true);
    sayWhere(M, "one", "cover");
    sayWhere(M, "one", "point");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toEqual([["one"]]);
    expect([...log]).toEqual([["one", "cover"]]);
  });

  it("too late, when the next ball is held back already, changes neither", async () => {
    four("one", true);
    four("two", true);
    sayWhere(M, "one", "cover");
    expect(held()).toBe("two");
    letGo(M);
    await vi.advanceTimersByTimeAsync(0);
    expect([...log]).toEqual([["one", null], ["two", null]]);
  });

  it("too late, when the ball has been sent, is dropped without a word", async () => {
    let answer = () => undefined as void;
    onReply = () => new Promise<void>((done) => (answer = done));
    four("one", true);
    letGo(M);
    await vi.advanceTimersByTimeAsync(0);
    sayWhere(M, "one", "cover");
    expect(JSON.stringify(getPendingActions(M))).not.toContain("cover");
    answer();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toEqual([["one"]]);
    expect([...log]).toEqual([["one", null]]);
  });

  // Marked as sent by whatever way: what the server may have is not changed.
  it("does not touch a ball that is on its way though it counts as held", async () => {
    four("one", true);
    updateAction(M, { ...getPendingActions(M)[0]!, sentAt: 1 });
    sayWhere(M, "one", "cover");
    await vi.advanceTimersByTimeAsync(0);
    expect([...log]).toEqual([["one", null]]);
  });

  it("has the ball go without it when the phone has no room to keep it", async () => {
    four("one", true);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    sayWhere(M, "one", "cover");
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toEqual([["one"]]);
    expect([...log]).toEqual([["one", null]]);
    expect(waiting()).toEqual([]);
  });

  it("keeps the rest of the ball as it was entered", () => {
    four("one", true);
    const [before] = getPendingActions(M);
    close();
    sayWhere(M, "one", "fine_leg");
    expect(getPendingActions(M)).toEqual([
      { ...before, payload: { ...before!.payload, event: { runsScored: 4, shotZone: "fine_leg" } } },
    ]);
  });
});
