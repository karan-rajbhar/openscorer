import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { KEEP_WARM_MS, useKeepConnectionWarm } from "./useKeepConnectionWarm";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    value: state,
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    value: online,
    configurable: true,
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  setVisibility("visible");
  setOnline(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setVisibility("visible");
  setOnline(true);
});

const healthCalls = () =>
  fetchMock.mock.calls.filter(([url]) => url === "/api/health");

describe("useKeepConnectionWarm", () => {
  it("touches the server every few seconds while on", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    expect(healthCalls()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS);
    expect(healthCalls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 3);
    expect(healthCalls()).toHaveLength(4);
  });

  it("goes over the same kind of connection as the scoring requests, never cached", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS);
    const [, init] = healthCalls()[0]!;
    expect(init).toMatchObject({
      cache: "no-store",
      credentials: "same-origin",
    });
  });

  it("keeps the gap short enough that a connection never sits idle for 10 s", () => {
    // Chrome questions an HTTP/2 connection idle for 10 s; a phone network
    // can drop one sooner. See the hook's comment.
    expect(KEEP_WARM_MS).toBeLessThanOrEqual(5_000);
  });

  it("does nothing when off", async () => {
    renderHook(() => useKeepConnectionWarm(false));
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 5);
    expect(healthCalls()).toHaveLength(0);
  });

  it("stops when turned off, and when the screen goes away", async () => {
    const { rerender, unmount } = renderHook(
      ({ on }) => useKeepConnectionWarm(on),
      { initialProps: { on: true } },
    );
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS);
    expect(healthCalls()).toHaveLength(1);
    rerender({ on: false });
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 3);
    expect(healthCalls()).toHaveLength(1);
    rerender({ on: true });
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS);
    expect(healthCalls()).toHaveLength(2);
    unmount();
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 3);
    expect(healthCalls()).toHaveLength(2);
  });
});

describe("useKeepConnectionWarm: hidden, offline, no answer", () => {
  it("sends nothing while the screen is hidden, and one at once when it is back", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 3);
    expect(healthCalls()).toHaveLength(0);
    setVisibility("visible");
    expect(healthCalls()).toHaveLength(1);
  });

  it("sends nothing while offline, and one at once when the connection is back", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    setOnline(false);
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 3);
    expect(healthCalls()).toHaveLength(0);
    setOnline(true);
    window.dispatchEvent(new Event("online"));
    expect(healthCalls()).toHaveLength(1);
  });

  it("never stacks requests on a connection that does not answer", async () => {
    fetchMock.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    renderHook(() => useKeepConnectionWarm(true));
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 2);
    expect(healthCalls()).toHaveLength(1);
    // Given up on after a while, so a later one can go.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(healthCalls().length).toBeGreaterThan(1);
  });

  it("ignores a failed request", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderHook(() => useKeepConnectionWarm(true));
    await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 2);
    expect(healthCalls()).toHaveLength(2);
  });
});
