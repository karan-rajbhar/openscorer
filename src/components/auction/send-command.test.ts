import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRoundTrip } from "~/lib/connection-keeper";
import { COMMAND_TRIES, sendAuctionCommand } from "./send-command";

const fetchMock = vi.fn();

function reply(status: number, body: unknown) {
  return { status, ok: status < 400, json: async () => body };
}

/** The command of the nth request. */
function sent(n: number): { id: string; rev: number; type: string } {
  const init = fetchMock.mock.calls[n]![1] as { body: string };
  return JSON.parse(init.body).command;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("sendAuctionCommand", () => {
  it("posts the action against the state on screen", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { ok: true, status: "applied" }),
    );
    const result = await sendAuctionCommand(
      "t1",
      { type: "bid", team_id: "a", amount: 300 },
      7,
    );
    expect(result).toEqual({ ok: true, status: "applied" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/auction/command");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
    });
    expect(JSON.parse(init.body)).toEqual({
      v: 1,
      auctionId: "t1",
      command: {
        type: "bid",
        team_id: "a",
        amount: 300,
        rev: 7,
        id: expect.stringMatching(/^[\w-]{1,64}$/),
      },
    });
  });

  it("answers a refusal in the rules' words, without trying again", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(409, {
        error: {
          code: "bid_too_low",
          message: "The bid is below the next step",
        },
      }),
    );
    const result = await sendAuctionCommand("t1", { type: "sell" }, 1);
    expect(result).toEqual({
      ok: false,
      code: "bid_too_low",
      message: "The bid is below the next step",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends an unanswered command again under the same id", async () => {
    // The first try landed but its reply was lost; the second is told so.
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(reply(200, { ok: true, status: "duplicate" }));
    const pending = sendAuctionCommand("t1", { type: "sell" }, 3);
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ ok: true, status: "duplicate" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sent(1).id).toBe(sent(0).id);
    expect(sent(1).rev).toBe(3);
  });

  it("tells who keeps the connection in use of each try that was answered", async () => {
    const heard = vi.fn();
    const stop = onRoundTrip(heard);
    const began = Date.now();
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(reply(200, { ok: true, status: "applied" }));
    const pending = sendAuctionCommand("t1", { type: "sell" }, 3);
    await vi.runAllTimersAsync();
    await pending;
    stop();
    // The second one, 0.4 s later.
    expect(heard.mock.calls).toEqual([
      [{ startedAt: began + 400, endedAt: began + 400 }],
    ]);
  });

  it("treats a server error as unanswered", async () => {
    fetchMock
      .mockResolvedValueOnce(reply(500, { error: { code: "internal" } }))
      .mockResolvedValueOnce(reply(200, { ok: true, status: "applied" }));
    const pending = sendAuctionCommand("t1", { type: "undo" }, 3);
    await vi.runAllTimersAsync();
    expect((await pending).ok).toBe(true);
  });

  it("sends it again when the answer is cut off while it is read", async () => {
    // A phone asleep right after the tap: the reply came, and the timer
    // that went off on waking stopped the reading of it.
    fetchMock
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => {
          throw new DOMException("Aborted", "AbortError");
        },
      })
      .mockResolvedValueOnce(reply(200, { ok: true, status: "duplicate" }));
    const pending = sendAuctionCommand("t1", { type: "sell" }, 3);
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ ok: true, status: "duplicate" });
    expect(sent(1).id).toBe(sent(0).id);
  });

  it("does not keep trying an answer that is not the route's", async () => {
    // A proxy's page in place of the route's reply.
    fetchMock.mockResolvedValueOnce({
      status: 404,
      ok: false,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });
    const result = await sendAuctionCommand("t1", { type: "sell" }, 3);
    expect(result).toMatchObject({ ok: false, code: "unreadable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after a few tries and says to check the signal", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const pending = sendAuctionCommand("t1", { type: "sell" }, 3);
    await vi.runAllTimersAsync();
    const result = await pending;
    expect(result).toMatchObject({ ok: false, code: "no_connection" });
    expect(fetchMock).toHaveBeenCalledTimes(COMMAND_TRIES);
  });

  it("stops waiting for a try that hangs", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const pending = sendAuctionCommand("t1", { type: "sell" }, 3);
    await vi.runAllTimersAsync();
    expect((await pending).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(COMMAND_TRIES);
  });
});
