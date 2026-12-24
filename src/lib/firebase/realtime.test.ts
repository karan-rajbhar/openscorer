import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listeners: Array<{
  path: string;
  next: (snap: unknown) => void;
  error: (err: Error) => void;
  unsubscribe: ReturnType<typeof vi.fn>;
}> = [];

const getDocFromServer = vi.fn();

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, table: string, id: string) => ({ path: `${table}/${id}` }),
  onSnapshot: (
    ref: { path: string },
    _options: { includeMetadataChanges: true },
    next: (snap: unknown) => void,
    error: (err: Error) => void,
  ) => {
    const unsubscribe = vi.fn();
    listeners.push({ path: ref.path, next, error, unsubscribe });
    return unsubscribe;
  },
  getDocFromServer: (ref: { path: string }) => getDocFromServer(ref),
  addDoc: vi.fn(),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  serverTimestamp: vi.fn(),
  Timestamp: { fromMillis: vi.fn() },
}));

import { watchDoc } from "./realtime";

function snap(data: Record<string, unknown> | null, fromCache = false) {
  return { exists: () => data !== null, data: () => data, metadata: { fromCache } };
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "visibilityState", {
    value: hidden ? "hidden" : "visible",
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("watchDoc", () => {
  beforeEach(() => {
    listeners.length = 0;
    getDocFromServer.mockReset();
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    setHidden(false);
    vi.useRealTimers();
  });

  it("listens to exactly one document and reports missing docs as null", () => {
    const next = vi.fn();
    const stop = watchDoc({} as never, "live_state", "m1", { next });
    expect(listeners.map((l) => l.path)).toEqual(["live_state/m1"]);

    listeners[0]!.next(snap(null));
    listeners[0]!.next(snap({ version: 2 }));
    expect(next).toHaveBeenNthCalledWith(1, null);
    expect(next).toHaveBeenNthCalledWith(2, { version: 2 });

    stop();
    expect(listeners[0]!.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("pauses after the tab is hidden long enough and resumes with a fresh listener", () => {
    const status = vi.fn();
    const stop = watchDoc(
      {} as never,
      "live_state",
      "m1",
      { next: vi.fn(), status },
      { pauseWhenHiddenMs: 60_000 },
    );
    expect(listeners).toHaveLength(1);

    // A short trip to another tab keeps the listener.
    setHidden(true);
    vi.advanceTimersByTime(30_000);
    setHidden(false);
    expect(listeners[0]!.unsubscribe).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(1);

    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(listeners[0]!.unsubscribe).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenLastCalledWith("paused");

    setHidden(false);
    expect(listeners).toHaveLength(2);
    expect(listeners[1]!.path).toBe("live_state/m1");
    stop();
  });

  it("never pauses when pauseWhenHiddenMs is null", () => {
    const stop = watchDoc({} as never, "live_state", "m1", { next: vi.fn() });
    setHidden(true);
    vi.advanceTimersByTime(10 * 60_000);
    expect(listeners[0]!.unsubscribe).not.toHaveBeenCalled();
    stop();
  });

  it("re-attaches after a listener error", () => {
    const status = vi.fn();
    const stop = watchDoc({} as never, "live_state", "m1", {
      next: vi.fn(),
      status,
    });
    listeners[0]!.error(new Error("unavailable"));
    expect(status).toHaveBeenLastCalledWith("error", expect.any(Error));
    vi.advanceTimersByTime(30_000);
    expect(listeners).toHaveLength(2);
    stop();
  });

  it("starts over when shown after a long absence whose pause never ran", () => {
    const status = vi.fn();
    const stop = watchDoc(
      {} as never,
      "live_state",
      "m1",
      { next: vi.fn(), status },
      { pauseWhenHiddenMs: 60_000 },
    );
    listeners[0]!.next(snap({ version: 1 }));
    setHidden(true);
    // A frozen background tab: the clock moves on, the pause timer does not.
    vi.setSystemTime(Date.now() + 5 * 60_000);
    setHidden(false);
    expect(listeners[0]!.unsubscribe).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(2);
    // What is on show is as old as if it had run.
    expect(status).toHaveBeenLastCalledWith("paused");
    listeners[1]!.next(snap({ version: 5 }));
    expect(status).toHaveBeenLastCalledWith("connected");
    stop();
  });

  it("re-attaches a live listener that went silent while the doc moved on", async () => {
    const next = vi.fn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stop = watchDoc(
      {} as never,
      "live_state",
      "m1",
      { next },
      {
        staleCheck: {
          afterMs: 180_000,
          when: (d) => (d as { status?: string } | null)?.status === "live",
        },
      },
    );
    listeners[0]!.next(snap({ status: "live", version: 1 }));

    // Nothing changed on the server: one read, listener kept.
    getDocFromServer.mockResolvedValueOnce(snap({ status: "live", version: 1 }));
    await vi.advanceTimersByTimeAsync(180_000);
    expect(getDocFromServer).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(1);

    // The server is ahead of the listener: deliver and re-attach.
    getDocFromServer.mockResolvedValueOnce(snap({ status: "live", version: 4 }));
    await vi.advanceTimersByTimeAsync(180_000);
    expect(next).toHaveBeenLastCalledWith({ status: "live", version: 4 });
    expect(listeners[0]!.unsubscribe).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(2);
    expect(warn).toHaveBeenCalled();
    stop();
  });

  describe("says whether the server answers", () => {
    /** Each status once: told again it changes nothing. */
    const watch = (pauseWhenHiddenMs: number | null = null) => {
      const said: string[] = [];
      const next = vi.fn();
      const stop = watchDoc({} as never, "live_state", "m1", {
        next,
        status: (s) => void (s !== said.at(-1) && said.push(s)),
      }, { pauseWhenHiddenMs });
      return { said, next, stop };
    };

    it("not when it takes a moment", () => {
      const { said, next, stop } = watch();
      listeners[0]!.next(snap({ version: 1 }, true));
      vi.advanceTimersByTime(2_000);
      listeners[0]!.next(snap({ version: 1 }));
      vi.advanceTimersByTime(60_000);
      expect(said).toEqual(["connecting", "connected"]);
      // The server had nothing newer: the page has it already.
      expect(next).toHaveBeenCalledTimes(1);
      stop();
    });

    it("when what is shown is only this device's copy", () => {
      const { said, stop } = watch();
      listeners[0]!.next(snap({ version: 1 }, true));
      vi.advanceTimersByTime(3_000);
      expect(said).toEqual(["connecting", "connected", "connecting"]);
      listeners[0]!.next(snap({ version: 2 }));
      expect(said.at(-1)).toBe("connected");
      stop();
    });

    it("when the connection went while nothing changed, and when it is back", () => {
      const { said, next, stop } = watch();
      listeners[0]!.next(snap({ version: 1 }));
      listeners[0]!.next(snap({ version: 1 }, true));
      vi.advanceTimersByTime(3_000);
      expect(said.at(-1)).toBe("connecting");
      listeners[0]!.next(snap({ version: 1 }));
      expect(said.at(-1)).toBe("connected");
      expect(next).toHaveBeenCalledTimes(1);
      stop();
    });

    it("without a word when a page comes back to a healthy line, and after a moment to a dead one", () => {
      const { said, stop } = watch(60_000);
      listeners[0]!.next(snap({ version: 1 }));
      const away = () => { setHidden(true); vi.advanceTimersByTime(60_000); setHidden(false); };
      away();
      listeners[1]!.next(snap({ version: 1 }, true));
      vi.advanceTimersByTime(1_000);
      listeners[1]!.next(snap({ version: 5 }));
      expect(said).toEqual(["connecting", "connected", "paused", "connected"]);
      away();
      vi.advanceTimersByTime(2_999);
      expect(said.at(-1)).toBe("paused");
      vi.advanceTimersByTime(1);
      expect(said.at(-1)).toBe("connecting");
      stop();
    });

    it("no more once nobody listens", () => {
      const { said, stop } = watch();
      stop();
      vi.advanceTimersByTime(10_000);
      expect(said).toEqual(["connecting"]);
    });
  });

  describe("and what this device has stored of the document", () => {
    const watch = (stored: (copy: { version: number } | null) => { version: number } | null | undefined) => {
      const said: string[] = [];
      const next = vi.fn();
      const stop = watchDoc<{ version: number }>({} as never, "live_state", "m1", { next, status: (s) => void said.push(s) }, { stored });
      return { said, next, stop };
    };

    it("gives what is known to be newer in its place, until the server answers", () => {
      const { said, next, stop } = watch((copy) => ((copy?.version ?? 0) < 90 ? { version: 90 } : copy));
      listeners[0]!.next(snap({ version: 40 }, true));
      expect(next.mock.calls).toEqual([[{ version: 90 }]]);
      expect(said).toEqual(["connected"]);
      listeners[0]!.next(snap({ version: 91 }));
      expect(next).toHaveBeenLastCalledWith({ version: 91 });
      stop();
    });

    it("passes it over where something is shown already: the server's word counts, whatever it is", () => {
      for (const answer of [{ version: 40 }, null]) {
        listeners.length = 0;
        const { said, next, stop } = watch(() => undefined);
        listeners[0]!.next(snap({ version: 40 }, true));
        expect([next.mock.calls, said]).toEqual([[], []]);
        listeners[0]!.next(snap(answer));
        expect(next.mock.calls).toEqual([[answer]]);
        expect(said).toEqual(["connected"]);
        stop();
      }
    });

    it("still says when the server does not answer", () => {
      const { said, stop } = watch(() => undefined);
      listeners[0]!.next(snap({ version: 40 }, true));
      vi.advanceTimersByTime(2_999);
      expect(said).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(said).toEqual(["connecting"]);
      stop();
    });
  });

  it("does not check a finished match", async () => {
    const stop = watchDoc(
      {} as never,
      "live_state",
      "m1",
      { next: vi.fn() },
      {
        staleCheck: {
          afterMs: 180_000,
          when: (d) => (d as { status?: string } | null)?.status === "live",
        },
      },
    );
    listeners[0]!.next(snap({ status: "completed", version: 9 }));
    await vi.advanceTimersByTimeAsync(10 * 180_000);
    expect(getDocFromServer).not.toHaveBeenCalled();
    stop();
  });
});
