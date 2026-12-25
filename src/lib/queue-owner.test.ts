import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HAND_OVER_MS,
  onQueueFree,
  ownerOf,
  ownQueue,
  sendUnowned,
  sentElsewhere,
  tellOwner,
} from "./queue-owner";
import type { QueuedAction } from "./offline-queue";

/** A send that ends when told to. */
function slowSend() {
  let end!: (value: string) => void;
  const send = vi.fn(
    (tooLate: Promise<never>) =>
      Promise.race([new Promise<string>((r) => (end = r)), tooLate]),
  );
  return { send, end: (value: string) => end(value) };
}

describe("who sends a match's queue", () => {
  afterEach(() => vi.useRealTimers());

  it("is its scoring page while that is open, and nobody else", () => {
    const flush = vi.fn();
    const send = vi.fn(async () => "sent");
    const close = ownQueue("M1", flush);
    expect(ownerOf("M1")).toBe(flush);
    expect(sendUnowned("M1", send)).toBeNull();
    expect(sendUnowned("M2", send)).not.toBeNull();
    close();
    expect(ownerOf("M1")).toBeUndefined();
    expect(sendUnowned("M1", send)).not.toBeNull();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("stays the page's until the last of two pages of it has closed", () => {
    const freed = vi.fn();
    const stop = onQueueFree(freed);
    const [first, second] = [ownQueue("M1", vi.fn()), ownQueue("M1", vi.fn())];
    first();
    first();
    expect(ownerOf("M1")).toBeDefined();
    expect(freed).not.toHaveBeenCalled();
    second();
    expect(ownerOf("M1")).toBeUndefined();
    expect(freed).toHaveBeenCalledTimes(1);
    stop();
  });

  it("tells the page underneath when the one over it has closed, and no other", () => {
    const [under, over] = [vi.fn(), vi.fn()];
    const first = ownQueue("M1", vi.fn(), under);
    const second = ownQueue("M1", vi.fn(), over);
    ownQueue("M2", vi.fn(), under)();
    expect(under).not.toHaveBeenCalled();
    second();
    expect(under).toHaveBeenCalledTimes(1);
    const third = ownQueue("M1", vi.fn(), over);
    first();
    third();
    expect(under).toHaveBeenCalledTimes(1);
    expect(over).not.toHaveBeenCalled();
  });

  it("tells the page on top what the server has, and says when there is none", () => {
    const [under, over] = [vi.fn(), vi.fn()];
    const ball = { queueId: "a1" } as QueuedAction;
    expect(tellOwner("M1", ball)).toBe(false);
    const first = ownQueue("M1", vi.fn(), undefined, under);
    const second = ownQueue("M1", vi.fn(), undefined, over);
    expect(tellOwner("M1", ball)).toBe(true);
    expect(over).toHaveBeenCalledWith(ball);
    second();
    expect(under).not.toHaveBeenCalled();
    tellOwner("M1", ball);
    expect(under).toHaveBeenCalledTimes(1);
    first();
  });

  it("never has two sends from outside at once, and may have another after", async () => {
    const { send, end } = slowSend();
    const first = sendUnowned("M1", send);
    expect(sendUnowned("M1", send)).toBeNull();
    end("sent");
    expect(await first).toBe("sent");
    expect(sendUnowned("M1", async () => "again")).not.toBeNull();
  });

  it("has an opening page wait for the reply to what is on its way", async () => {
    const { send, end } = slowSend();
    void sendUnowned("M1", send);
    const close = ownQueue("M1", vi.fn());
    const over = vi.fn();
    void sentElsewhere("M1")!.then(over);
    await Promise.resolve();
    expect(over).not.toHaveBeenCalled();
    end("sent");
    await vi.waitFor(() => expect(over).toHaveBeenCalled());
    expect(sentElsewhere("M1")).toBeUndefined();
    close();
  });

  it("does not have it wait for long: no reply by then is no reply", async () => {
    vi.useFakeTimers();
    const { send } = slowSend();
    const sent = sendUnowned("M1", send)!.catch((err: Error) => err.message);
    const close = ownQueue("M1", vi.fn());
    const over = vi.fn();
    void sentElsewhere("M1")!.then(over);
    await vi.advanceTimersByTimeAsync(HAND_OVER_MS - 100);
    expect(over).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(over).toHaveBeenCalled();
    expect(await sent).toMatch(/scoring page/);
    close();
  });

  it("gives a send no such limit while no page asks for it", async () => {
    vi.useFakeTimers();
    const { send, end } = slowSend();
    const sent = sendUnowned("M1", send);
    await vi.advanceTimersByTimeAsync(HAND_OVER_MS * 3);
    end("sent");
    expect(await sent).toBe("sent");
  });

  it("has nothing to wait for otherwise", () => {
    expect(sentElsewhere("M1")).toBeUndefined();
  });
});
