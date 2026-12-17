import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noteRoundTrip } from "~/lib/connection-keeper";
import { reportClientError } from "~/lib/report-error";
import { useKeepConnectionWarm } from "./useKeepConnectionWarm";

vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));

/** How long each touch of the server takes to answer, in turn (then 50 ms). */
let latencies: number[] = [];
/** Every request fails the moment it is made (no route to the server). */
let refuses = false;
const fetchMock = vi.fn(
  (_url: string, init?: { signal?: AbortSignal }) =>
    new Promise<Response>((resolve, reject) => {
      if (refuses) return reject(new TypeError("Failed to fetch"));
      const timer = setTimeout(
        () =>
          resolve({
            body: { cancel: async () => undefined },
          } as unknown as Response),
        latencies.shift() ?? 50,
      );
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      });
    }),
);

const touches = () => fetchMock.mock.calls.length;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** A save through the queue that took `tookMs`, ending now. */
const save = (tookMs = 60) => noteRoundTrip(Date.now() - tookMs, Date.now());
const setVisible = (visible: boolean) => {
  Object.defineProperty(document, "visibilityState", {
    value: visible ? "visible" : "hidden",
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
};
const setOnline = (online: boolean) => {
  Object.defineProperty(navigator, "onLine", {
    value: online,
    configurable: true,
  });
  if (online) window.dispatchEvent(new Event("online"));
};

describe("useKeepConnectionWarm", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    localStorage.clear();
    latencies = [];
    refuses = false;
    vi.stubGlobal("fetch", fetchMock);
    setOnline(true);
    setVisible(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("touches the server only once the connection has sat idle, the way the scoring requests go", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    await pass(8_900);
    expect(touches()).toBe(0);
    await pass(200);
    expect(touches()).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({
        cache: "no-store",
        credentials: "same-origin",
      }),
    );
  });

  it("sends nothing while balls keep the connection in use", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    for (let i = 0; i < 20; i++) {
      await pass(6_000);
      save();
    }
    expect(touches()).toBe(0);
  });

  it("lets the connection idle longer once a gap has proved fine, down to a touch a minute", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    // Two touches after nine seconds each, both fine: twenty-five next.
    await pass(9_000 + 50 + 9_000 + 50);
    expect(touches()).toBe(2);
    await pass(24_000);
    expect(touches()).toBe(2);
    await pass(1_100 + 25_100);
    expect(touches()).toBe(4);
    // Then fifty seconds, where it stays.
    const before = touches();
    await pass(10 * 60_000);
    expect(touches() - before).toBeLessThanOrEqual(12);
    expect(touches() - before).toBeGreaterThanOrEqual(11);
  });

  it("shortens the gap when a touch has to wake the path, going by the one right behind it", async () => {
    // The first touch takes three seconds (a radio asleep); the next is quick.
    latencies = [3_000, 40];
    renderHook(() => useKeepConnectionWarm(true));
    await pass(9_000);
    expect(touches()).toBe(1);
    await pass(3_000 + 5);
    // Sent straight behind the slow one, to tell a wake from a weak signal.
    expect(touches()).toBe(2);
    await pass(40);
    // From now on: four seconds.
    await pass(3_900);
    expect(touches()).toBe(2);
    await pass(200);
    expect(touches()).toBe(3);
    await pass(4_100);
    expect(touches()).toBe(4);
  });

  it("keeps asking a connection that does not answer, one touch at a time, and shortens the gap once it is back", async () => {
    // A connection dropped while idle: two touches go nowhere, the third
    // gets through (the browser has found it dead by then), then all is quick.
    latencies = [60_000, 60_000, 3_000, 40];
    renderHook(() => useKeepConnectionWarm(true));
    await pass(9_000);
    expect(touches()).toBe(1);
    // Given up after five seconds, sent again a second later, then two
    // seconds after that one is given up; never two at once.
    await pass(4_900);
    expect(touches()).toBe(1);
    await pass(100 + 1_000);
    expect(touches()).toBe(2);
    await pass(5_000 + 1_000);
    expect(touches()).toBe(2);
    await pass(1_000);
    expect(touches()).toBe(3);
    await pass(3_000 + 5);
    // It answered: the one right behind it says the path is awake again.
    expect(touches()).toBe(4);
    await pass(40);
    // Nine seconds idle was too long here: four from now on.
    await pass(3_900);
    expect(touches()).toBe(4);
    await pass(200);
    expect(touches()).toBe(5);
    expect(vi.mocked(reportClientError).mock.calls[0]![0].message).toMatch(
      /^Slow after idle: a touch took 16000 ms after 9 s of quiet, the next 40 ms/,
    );
  });

  it("asks a path that does not answer less and less often, then lets it be for a minute", async () => {
    latencies = Array.from({ length: 20 }, () => 60_000);
    renderHook(() => useKeepConnectionWarm(true));
    // Touches at 9 s, then five seconds to give each up and a wait that
    // doubles (1, 2, 4, 8, 8 s): at 15, 22, 31, 44 and 57 s.
    await pass(9_000 + 49_000);
    expect(touches()).toBe(6);
    // The last is given up at 62 s, 53 s after the first: let be.
    await pass(4_000 + 59_000);
    expect(touches()).toBe(6);
    await pass(1_200);
    expect(touches()).toBe(7);
  });

  it("does not hammer a network that refuses at once (signal bars, no data)", async () => {
    // Every request fails the moment it is made, as with no route to the
    // server while the phone still says it is online.
    refuses = true;
    renderHook(() => useKeepConnectionWarm(true));
    await pass(5 * 60_000);
    // Once a second for as long as it lasted, this was 250 requests.
    expect(touches()).toBeLessThanOrEqual(25);
    expect(touches()).toBeGreaterThanOrEqual(10);
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it("leaves the gap alone on a signal that is slow all along", async () => {
    latencies = [4_400, 4_200, 4_100];
    renderHook(() => useKeepConnectionWarm(true));
    await pass(9_000 + 4_400 + 4_200 + 4_100);
    expect(touches()).toBe(3);
    // Still nine seconds, not four.
    await pass(8_900);
    expect(touches()).toBe(3);
    await pass(200);
    expect(touches()).toBe(4);
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it("learns from a save that woke slowly, and tells the server log once", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    // A ball after four seconds of quiet that took three to save.
    await pass(7_000);
    noteRoundTrip(Date.now() - 3_000, Date.now());
    await pass(0);
    // A touch goes straight behind it, to tell a wake from a weak signal.
    expect(touches()).toBe(1);
    await pass(50);
    // It was the wake: from now on the connection idles four seconds at most.
    await pass(3_900);
    expect(touches()).toBe(1);
    await pass(200);
    expect(touches()).toBe(2);
    expect(reportClientError).toHaveBeenCalledTimes(1);
    expect(vi.mocked(reportClientError).mock.calls[0]![0].message).toMatch(
      /^Slow after idle: a save took 3000 ms after 4 s of quiet, the next 50 ms \(.*\); idle limit now 4 s$/,
    );
  });

  it("is not misled by a save that was waiting beside the slow touch", async () => {
    latencies = [3_000, 40];
    renderHook(() => useKeepConnectionWarm(true));
    await pass(9_000 + 3_000);
    // A ball tapped while the touch was out comes back with it, as slow.
    noteRoundTrip(Date.now() - 2_500, Date.now());
    await pass(40);
    // The quick touch behind them still tells: four seconds from now on.
    await pass(4_100);
    expect(touches()).toBe(3);
  });

  it("does not hold a gap spent with the screen off against the network", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    // The phone locked for twenty seconds between overs: nothing is sent
    // meanwhile, so the connection going cold says nothing about how long
    // this network lets one idle while the screen is on.
    setVisible(false);
    await pass(20_000);
    latencies = [3_000, 40];
    setVisible(true);
    // Touched at once, to have it warm again before the next ball...
    await pass(0);
    expect(touches()).toBe(1);
    await pass(3_000 + 40);
    // ...but a slow answer teaches nothing: no second touch behind it, no
    // report, and nine seconds is still the limit.
    expect(touches()).toBe(1);
    expect(reportClientError).not.toHaveBeenCalled();
    await pass(8_900);
    expect(touches()).toBe(1);
    await pass(200);
    expect(touches()).toBe(2);
  });

  it("warms a connection that went dead while the screen was off, without learning from it", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    setVisible(false);
    await pass(60_000);
    // The first touch back goes nowhere; the next gets through.
    latencies = [60_000, 40];
    setVisible(true);
    await pass(5_000 + 1_000 + 40);
    expect(touches()).toBe(2);
    expect(reportClientError).not.toHaveBeenCalled();
    // Still nine seconds.
    await pass(8_900);
    expect(touches()).toBe(2);
    await pass(200);
    expect(touches()).toBe(3);
  });

  it("remembers what it found for the next match of the day", async () => {
    latencies = [3_000, 40];
    const first = renderHook(() => useKeepConnectionWarm(true));
    await pass(9_000 + 3_000 + 40 + 20);
    first.unmount();
    fetchMock.mockClear();

    renderHook(() => useKeepConnectionWarm(true));
    await pass(4_100);
    expect(touches()).toBe(1);
  });

  it("sends nothing while the screen is hidden or the phone offline, and looks again when back", async () => {
    renderHook(() => useKeepConnectionWarm(true));
    setVisible(false);
    await pass(60_000);
    expect(touches()).toBe(0);
    setVisible(true);
    await pass(0);
    expect(touches()).toBe(1);
    await pass(50);

    setOnline(false);
    await pass(60_000);
    expect(touches()).toBe(1);
    setOnline(true);
    await pass(0);
    expect(touches()).toBe(2);
  });

  it("does nothing when off, and stops when the screen goes away", async () => {
    const off = renderHook(() => useKeepConnectionWarm(false));
    await pass(60_000);
    expect(touches()).toBe(0);
    off.unmount();

    const on = renderHook(() => useKeepConnectionWarm(true));
    await pass(9_100);
    expect(touches()).toBe(1);
    on.unmount();
    await pass(120_000);
    expect(touches()).toBe(1);
  });
});
