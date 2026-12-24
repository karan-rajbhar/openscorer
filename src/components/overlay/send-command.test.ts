import { afterEach, describe, expect, it, vi } from "vitest";
import { sendOverlayCommand } from "./send-command";

const command = { id: "c1", timestamp: 1, type: "PANIC_CLEAR" } as const;

describe("sendOverlayCommand", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does not wait for ever on a line that has died", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Never answers, and stops when it is told to, as a browser's and a phone's do.
    vi.stubGlobal("fetch", (_: string, { signal }: RequestInit) =>
      new Promise((_done, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
    );
    const sent = sendOverlayCommand("m1", command);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await sent).toEqual({
      ok: false,
      message: "No connection. Check the internet, then try again.",
    });
  });

  it("leaves no clock running once it is answered", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => new Response("{}"));
    expect(await sendOverlayCommand("m1", command)).toEqual({ ok: true });
    expect(vi.getTimerCount()).toBe(0);
  });
});
