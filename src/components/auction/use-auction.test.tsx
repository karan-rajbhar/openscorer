import { act, render, renderHook, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Watch {
  table: string;
  id: string;
  next: (data: Record<string, unknown> | null) => void;
  status?: (status: string) => void;
  options: {
    pauseWhenHiddenMs?: number | null;
    staleCheck?: unknown;
    stored?: (copy: Record<string, unknown> | null) => unknown;
  };
  stopped: boolean;
}
const watches: Watch[] = [];

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    id: string,
    handlers: Pick<Watch, "next" | "status">,
    options: Watch["options"] = {},
  ) => {
    const watch: Watch = { table, id, ...handlers, options, stopped: false };
    watches.push(watch);
    // As the real one does while it starts.
    handlers.status?.("connecting");
    return () => {
      watch.stopped = true;
    };
  },
}));
const toastError = vi.fn();
const toastMessage = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    error: (m: string) => toastError(m),
    message: (m: string) => toastMessage(m),
  },
}));
const sendAuctionCommand = vi.fn();
vi.mock("./send-command", () => ({
  sendAuctionCommand: (...args: unknown[]) => sendAuctionCommand(...args),
}));

import type { AuctionData, LiveDoc, LiveLot } from "~/lib/auction/types";
import {
  useAuction,
  SLOW_SEND_MS,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
  type Send,
} from "./use-auction";

const EMPTY: AuctionData = {
  auction: null,
  pool: null,
  results: null,
  live: null,
};

function live(rev: number): LiveDoc {
  return {
    id: "t1",
    status: "live",
    lot: null,
    last: null,
    undo: null,
    teams: [],
    lots: 0,
    screen: "auto",
    rev,
    results_version: 0,
    version: rev,
    draw_from: null,
    recent_command_ids: [],
    updated_at: null,
  };
}

/** Who is on the block, before the first bid. */
const LOT: LiveLot = {
  seq: 1,
  player_id: "p1",
  name: "Player",
  category_id: null,
  base: 200,
  reoffer: false,
  bids: 0,
  amount: null,
  team_id: null,
  deadline: null,
  opened_at: "2026-12-17T10:00:00.000Z",
  recent: [],
};

const watchOf = (table: string) => watches.find((w) => w.table === table)!;

beforeEach(() => {
  watches.length = 0;
  toastError.mockReset();
  toastMessage.mockReset();
  sendAuctionCommand.mockReset();
});

describe("useAuction", () => {
  it("follows the four documents, one listener each, never a collection", () => {
    renderHook(() => useAuction("t1", EMPTY));
    expect(watches.map((w) => [w.table, w.id])).toEqual([
      ["auctions", "t1"],
      ["auction_pool", "t1"],
      ["auction_results", "t1"],
      ["auction_live", "t1"],
    ]);
    // A viewer's tab stops listening after a minute out of sight.
    expect(watches.every((w) => w.options.pauseWhenHiddenMs === 60_000)).toBe(
      true,
    );
    expect(watchOf("auction_live").options.staleCheck).toBeTruthy();
  });

  it("never pauses the auctioneer's screen or the big screen", () => {
    renderHook(() => useAuction("t1", EMPTY, { keepAwake: true }));
    expect(watches.every((w) => w.options.pauseWhenHiddenMs === null)).toBe(
      true,
    );
  });

  it("gives stored documents their id and reads them tolerantly", () => {
    const { result } = renderHook(() => useAuction("t1", EMPTY));
    expect(result.current.loaded).toBe(false);
    act(() => {
      // As stored: no id of its own, and fields a later build might add.
      watchOf("auctions").next({ name: "League", status: "live", future: 1 });
      watchOf("auction_pool").next({ players: [{ id: "p1", name: "Asha" }] });
      watchOf("auction_results").next(null);
      watchOf("auction_live").next({ status: "live", rev: 4 });
    });
    expect(result.current.loaded).toBe(true);
    expect(result.current.auction).toMatchObject({
      id: "t1",
      name: "League",
      status: "live",
    });
    expect(result.current.auction!.rules.purse).toBeGreaterThan(0);
    expect(result.current.pool!.players[0]).toMatchObject({
      id: "p1",
      name: "Asha",
      stats: null,
    });
    expect(result.current.results).toBeNull();
    expect(result.current.live).toMatchObject({ rev: 4, lot: null });
  });

  it("shows what the server rendered until the listeners answer", () => {
    const initial = { ...EMPTY, live: live(2) };
    const { result } = renderHook(() => useAuction("t1", initial));
    expect(result.current.live?.rev).toBe(2);
  });

  it("calls the line down when nothing answers, not while it only starts", () => {
    const { result } = renderHook(() => useAuction("t1", EMPTY));
    const say = (status: string) =>
      act(() =>
        watches.filter((w) => w.table === "auction_live").at(-1)!.status!(status),
      );
    expect(result.current.status).toBe("idle");
    say("connected");
    // A refused tap has everything read again: the line is fine.
    act(() => result.current.refresh());
    expect(watches).toHaveLength(8);
    expect(result.current.status).toBe("connected");
    say("connecting");
    expect(result.current.status).toBe("connecting");
  });

  describe("opened again, with what the device kept of the last visit", () => {
    const TABLES = ["auctions", "auction_pool", "auction_results", "auction_live"];
    const kept = (table: string): Record<string, unknown> =>
      table === "auction_live" ? { ...live(3) } : { id: "t1", name: "League" };
    /** What the listener makes of the device's own copy. */
    const copyOf = (table: string) =>
      watchOf(table).options.stored!(kept(table));

    it("does not show it as if it were now", () => {
      const { result } = renderHook(() => useAuction("t1", EMPTY));
      act(() => {
        // Undefined: the listener waits for the server.
        for (const table of TABLES) expect(copyOf(table)).toBeUndefined();
      });
      expect(result.current).toMatchObject({ loaded: false, live: null });
      act(() => {
        for (const table of TABLES) watchOf(table).next(kept(table));
        watchOf("auction_live").next({ ...live(9) });
        watchOf("auction_live").status!("connecting");
      });
      expect(result.current.live).toMatchObject({ rev: 9 });
    });

    it("shows it as old when the server does not answer", () => {
      const { result } = renderHook(() => useAuction("t1", EMPTY));
      act(() => TABLES.forEach(copyOf));
      act(() => watchOf("auction_live").status!("connecting"));
      expect(result.current).toMatchObject({
        loaded: true,
        status: "connecting",
        auction: { name: "League" },
        live: { rev: 3 },
      });
    });

    it("never shows it over what the server rendered", () => {
      const { result } = renderHook(() =>
        useAuction("t1", { ...EMPTY, live: live(5) }),
      );
      act(() => TABLES.forEach(copyOf));
      act(() => watchOf("auction_live").status!("connecting"));
      expect(result.current.live).toMatchObject({ rev: 5 });
    });

    it("says that there is nothing when the device has nothing either", () => {
      renderHook(() => useAuction("t1", EMPTY));
      expect(watchOf("auction_live").options.stored!(null)).toBeNull();
    });

    it("but not where the server rendered it: this device only never had it", () => {
      renderHook(() => useAuction("t1", { ...EMPTY, live: live(5) }));
      // Undefined: what is on show stays, until the server says otherwise.
      expect(watchOf("auction_live").options.stored!(null)).toBeUndefined();
      expect(watchOf("auction_results").options.stored!(null)).toBeNull();
    });
  });

  it("stops listening when the screen goes away", () => {
    const { unmount } = renderHook(() => useAuction("t1", EMPTY));
    unmount();
    expect(watches.every((w) => w.stopped)).toBe(true);
  });
});

describe("useAuctionCommands", () => {
  it("sends against the state on screen and waits for it to come back", async () => {
    let finish: (v: unknown) => void = () => undefined;
    sendAuctionCommand.mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { result, rerender } = renderHook(
      ({ doc }) => useAuctionCommands("t1", doc),
      { initialProps: { doc: live(5) } },
    );

    let done = false;
    act(() => {
      void result.current.send({ type: "sell" }).then(() => (done = true));
    });
    expect(sendAuctionCommand).toHaveBeenCalledWith("t1", { type: "sell" }, 5);
    expect(result.current.busy).toBe("sell");

    // A second tap while the first is on its way is dropped.
    await act(async () => {
      expect(await result.current.send({ type: "sell" })).toBe(false);
    });
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);

    // Applied, but the screen is held until the change has come back.
    await act(async () => {
      finish({ ok: true, status: "applied" });
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(done).toBe(false);
    expect(result.current.busy).toBe("sell");

    rerender({ doc: live(6) });
    await waitFor(() => expect(done).toBe(true));
    expect(result.current.busy).toBeNull();
  });

  it("does not wait after changing the big screen's view", async () => {
    sendAuctionCommand.mockResolvedValue({ ok: true, status: "applied" });
    const { result } = renderHook(() => useAuctionCommands("t1", live(5)));
    let ok = false;
    await act(async () => {
      ok = await result.current.send({ type: "screen", screen: "purses" });
    });
    expect(ok).toBe(true);
    expect(result.current.busy).toBeNull();
  });

  it("says why a command was refused, in the engine's words", async () => {
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    const { result } = renderHook(() => useAuctionCommands("t1", live(5)));
    let ok = true;
    await act(async () => {
      ok = await result.current.send({ type: "undo" });
    });
    expect(ok).toBe(false);
    expect(toastError).toHaveBeenCalledWith(
      "The auction moved on before this arrived",
    );
    expect(result.current.busy).toBeNull();
  });
});

describe("useAuctionCommands, for a screen with taps waiting", () => {
  it("says by its name why a quiet one was not taken", async () => {
    let finish: (v: unknown) => void = () => undefined;
    sendAuctionCommand.mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { result } = renderHook(() => useAuctionCommands("t1", live(5)));
    const refused = vi.fn();
    const send = () =>
      result.current.send({ type: "sell" }, { quiet: true, refused });
    let first: Promise<boolean>;
    act(() => void (first = send()));
    // Nothing was sent: it can go once the first one is through.
    await act(async () => expect(await send()).toBe(false));
    expect(refused.mock.calls).toEqual([["busy"]]);
    finish({ ok: false, code: "no_bid", message: "Nobody has bid yet" });
    await act(async () => expect(await first).toBe(false));
    expect(refused.mock.calls).toEqual([["busy"], ["no_bid"]]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("sends against the new state from a part that has only just seen it", async () => {
    sendAuctionCommand.mockResolvedValue({ ok: true, status: "applied" });
    // Effects run from the inside out: the part's comes before the page's.
    function Next({ rev, send }: { rev: number; send: Send }) {
      useEffect(() => {
        if (rev === 6) void send({ type: "sell" });
      }, [rev, send]);
      return null;
    }
    function Page({ doc }: { doc: LiveDoc }) {
      const { send } = useAuctionCommands("t1", doc);
      return <Next rev={doc.rev} send={send} />;
    }
    const { rerender } = render(<Page doc={live(5)} />);
    await act(async () => rerender(<Page doc={live(6)} />));
    expect(sendAuctionCommand).toHaveBeenCalledWith("t1", { type: "sell" }, 6);
  });
});

describe("useAuctionCommands, when the auction moves on before the answer", () => {
  const onBlock = (rev: number, seq = 1): LiveDoc => ({
    ...live(rev),
    lot: { ...LOT, seq, player_id: `p${seq}` },
  });
  const bid = (amount: number) =>
    ({ type: "bid", team_id: "ta", amount }) as const;
  const STALE = {
    ok: false,
    code: "stale",
    message: "The auction moved on before this arrived",
  };
  const APPLIED = { ok: true, status: "applied" };
  const refresh = vi.fn();
  /** Answers the nth command sent. */
  let answer: Array<(result: unknown) => void> = [];

  const screen = () =>
    renderHook(
      ({ doc }) => useAuctionCommands("t1", doc, refresh, { inline: true }),
      { initialProps: { doc: onBlock(5) } },
    );

  beforeEach(() => {
    answer = [];
    refresh.mockReset();
    sendAuctionCommand.mockImplementation(
      () => new Promise((resolve) => answer.push(resolve)),
    );
  });

  it("holds nothing up: the server can only refuse what is still out", async () => {
    const { result, rerender } = screen();
    act(() => void result.current.send(bid(300)));
    expect(result.current.busy).toBe("bid");
    // Another owner was quicker.
    rerender({ doc: onBlock(6) });
    expect(result.current.busy).toBeNull();
    act(() => void result.current.send(bid(400)));
    expect(sendAuctionCommand.mock.calls.map((call) => call[2])).toEqual([5, 6]);
    expect(result.current.busy).toBe("bid");
    // What becomes of the first says nothing about the second, and there is
    // nothing to read again: the screen has moved since.
    await act(async () => answer[0]!(STALE));
    expect(result.current).toMatchObject({ busy: "bid", notice: null });
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => answer[1]!(STALE));
    expect(result.current).toMatchObject({
      busy: null,
      notice: { code: "stale" },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("says nothing under the next player of a bid for the last one", async () => {
    const { result, rerender } = screen();
    const refused = vi.fn();
    act(() => void result.current.send(bid(300), { refused }));
    rerender({ doc: onBlock(7, 2) });
    await act(async () => answer[0]!(STALE));
    expect(refused).toHaveBeenCalledWith("stale");
    expect(result.current.notice).toBeNull();
  });

  it("does not go on saying that it is sending", async () => {
    vi.useFakeTimers();
    try {
      const { result, rerender } = screen();
      act(() => void result.current.send(bid(300)));
      act(() => void vi.advanceTimersByTime(SLOW_SEND_MS));
      expect(result.current.notice?.tone).toBe("slow");
      rerender({ doc: onBlock(6) });
      expect(result.current.notice).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("still knows its own last change when an earlier one is answered late", async () => {
    const { result, rerender } = screen();
    act(() => void result.current.send(bid(300)));
    rerender({ doc: onBlock(6) });
    act(() => void result.current.send({ type: "undo" }));
    rerender({ doc: onBlock(7) });
    await act(async () => answer[1]!(APPLIED));
    expect(result.current.own).toBe("undo");
    await act(async () => answer[0]!(APPLIED));
    expect(result.current.own).toBe("undo");
  });
});

describe("useAuctionCommands, whose change is on show", () => {
  const at = (rev: number) =>
    renderHook(({ doc }) => useAuctionCommands("t1", doc), {
      initialProps: { doc: live(rev) },
    });

  it("knows the state its own tap made, until somebody changes it", async () => {
    let finish: (v: unknown) => void = () => undefined;
    sendAuctionCommand.mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { result, rerender } = at(5);
    act(() => void result.current.send({ type: "undo" }));
    // The change comes back before the answer: whose it is is not known yet.
    rerender({ doc: live(6) });
    expect(result.current.own).toBeNull();
    await act(async () => finish({ ok: true, status: "applied" }));
    await waitFor(() => expect(result.current.busy).toBeNull());
    expect(result.current.own).toBe("undo");
    rerender({ doc: live(7) });
    expect(result.current.own).toBeNull();
  });

  it("does not take the change that beat its own tap for its own", async () => {
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    const { result, rerender } = at(5);
    await act(async () => {
      await result.current.send({ type: "bid", team_id: "ta", amount: 300 });
    });
    rerender({ doc: live(6) });
    expect(result.current.own).toBeNull();
  });
});

describe("useAuctionCommands, said in place", () => {
  it("says on the screen when a tap is slow to get through, then clears it", async () => {
    vi.useFakeTimers();
    try {
      let finish: (v: unknown) => void = () => undefined;
      sendAuctionCommand.mockImplementation(
        () => new Promise((resolve) => (finish = resolve)),
      );
      const { result } = renderHook(() =>
        useAuctionCommands("t1", live(5), undefined, { inline: true }),
      );
      act(() => {
        void result.current.send({ type: "screen", screen: "lot" });
      });
      expect(result.current.notice).toBeNull();
      act(() => {
        vi.advanceTimersByTime(SLOW_SEND_MS);
      });
      expect(result.current.notice).toEqual({
        tone: "slow",
        text: "Still sending: the signal is weak. Your tap counts once, however long it takes.",
      });
      await act(async () => {
        finish({ ok: true, status: "applied" });
        await vi.runOnlyPendingTimersAsync();
      });
      expect(result.current.notice).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a refusal in place, not in a toast, and clears it with the next tap", async () => {
    sendAuctionCommand.mockResolvedValueOnce({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    const { result } = renderHook(() =>
      useAuctionCommands("t1", live(5), undefined, { inline: true }),
    );
    await act(async () => {
      await result.current.send({ type: "undo" });
    });
    expect(toastError).not.toHaveBeenCalled();
    // With its name, so that the app can say it in words of its own.
    expect(result.current.notice).toEqual({
      tone: "error",
      text: "The auction moved on before this arrived",
      code: "stale",
    });
    sendAuctionCommand.mockResolvedValueOnce({ ok: true, status: "applied" });
    await act(async () => {
      await result.current.send({ type: "screen", screen: "lot" });
    });
    expect(result.current.notice).toBeNull();
  });
});

describe("useAuctionCommands, said in place, for this player only", () => {
  const onBlock = (rev: number, seq: number): LiveDoc => ({
    ...live(rev),
    lot: { ...LOT, seq, player_id: `p${seq}` },
  });

  it("drops a refusal once the next player is up", async () => {
    sendAuctionCommand.mockResolvedValueOnce({
      ok: false,
      code: "too_low",
      message: "Someone bid more first",
    });
    const { result, rerender } = renderHook(
      ({ doc }) => useAuctionCommands("t1", doc, undefined, { inline: true }),
      { initialProps: { doc: onBlock(5, 1) } },
    );
    await act(async () => {
      await result.current.send({ type: "bid", team_id: "ta", amount: 300 });
    });
    expect(result.current.notice?.text).toBe("Someone bid more first");
    rerender({ doc: onBlock(6, 1) });
    expect(result.current.notice?.text).toBe("Someone bid more first");
    rerender({ doc: onBlock(7, 2) });
    expect(result.current.notice).toBeNull();
  });

  it("does not blame the signal for a tap dropped behind the clock's own close", async () => {
    let finish: (v: unknown) => void = () => undefined;
    sendAuctionCommand.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { result } = renderHook(() =>
      useAuctionCommands("t1", onBlock(5, 1), undefined, { inline: true }),
    );
    act(() => {
      void result.current.send({ type: "close" }, { quiet: true });
    });
    await act(async () => {
      await result.current.send({ type: "bid", team_id: "ta", amount: 300 });
    });
    expect(result.current.notice?.text).toBe(
      "One moment: the last change is still on its way. Tap again.",
    );
    await act(async () => {
      finish({ ok: false, code: "stale", message: "x" });
    });
  });
});

describe("useCountdown", () => {
  it("counts by the server's clock, not the phone's", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-16T10:00:00.000Z"));
      // The phone's clock is 5 seconds behind the server's.
      const { result } = renderHook(() =>
        useCountdown("2026-12-16T10:00:20.000Z", 5_000),
      );
      expect(result.current).toBe(15);
      act(() => {
        vi.advanceTimersByTime(14_500);
      });
      expect(result.current).toBe(1);
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(result.current).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is nothing without a clock", () => {
    const { result } = renderHook(() => useCountdown(null, 0));
    expect(result.current).toBeNull();
  });
});

describe("the lot and the results, heard separately", () => {
  const sold = { ...live(8), results_version: 3 };

  it("are shown together: a sale never puts the player back in the list", () => {
    const initial = {
      ...EMPTY,
      live: { ...live(7), results_version: 2 },
      results: { id: "t1", version: 2 } as never,
    };
    const { result } = renderHook(() => useAuction("t1", initial));
    // The live document arrives first, saying the results moved on.
    act(() => watchOf("auction_live").next({ ...sold, id: undefined }));
    expect(result.current.live?.rev).toBe(7);
    expect(result.current.results?.version).toBe(2);
    // With the results in, both change at once.
    act(() => watchOf("auction_results").next({ version: 3, sales: [] }));
    expect(result.current.live?.rev).toBe(8);
    expect(result.current.results?.version).toBe(3);
  });

  it("are not held for ever when one never comes", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() =>
        useAuction("t1", {
          ...EMPTY,
          live: { ...live(7), results_version: 2 },
          results: { id: "t1", version: 2 } as never,
        }),
      );
      act(() => watchOf("auction_live").next({ ...sold, id: undefined }));
      expect(result.current.live?.rev).toBe(7);
      act(() => {
        vi.advanceTimersByTime(4_100);
      });
      expect(result.current.live?.rev).toBe(8);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("results that never arrive while the bidding goes on", () => {
  it("do not hold the screen on an old lot: bids every two seconds still show", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() =>
        useAuction("t1", {
          ...EMPTY,
          live: { ...live(7), results_version: 2 },
          results: { id: "t1", version: 2 } as never,
        }),
      );
      const bid = (rev: number) =>
        act(() =>
          watchOf("auction_live").next({
            ...live(rev),
            results_version: 3,
            id: undefined,
          }),
        );
      // The results write was missed; bids keep arriving faster than the wait.
      for (const rev of [8, 9, 10]) {
        bid(rev);
        act(() => {
          vi.advanceTimersByTime(2_000);
        });
      }
      // Six seconds in, the wait (four) is over, whatever came meanwhile.
      expect(result.current.live?.rev).toBe(10);
      // And having given up on those results, each bid shows as it comes.
      bid(11);
      expect(result.current.live?.rev).toBe(11);
      // The next sale is held as a pair again.
      act(() =>
        watchOf("auction_live").next({
          ...live(12),
          results_version: 4,
          id: undefined,
        }),
      );
      expect(result.current.live?.rev).toBe(11);
      act(() => watchOf("auction_results").next({ version: 4, sales: [] }));
      expect(result.current.live?.rev).toBe(12);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the server's clock", () => {
  it("is corrected by each live change, never set back", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-16T10:00:00.000Z"));
      // The page took 3 seconds to reach the phone: the first estimate is
      // that much behind.
      const { result } = renderHook(() =>
        useAuction("t1", EMPTY, {
          serverNow: Date.parse("2026-12-16T09:59:57.000Z"),
        }),
      );
      expect(result.current.offset).toBe(-3_000);
      // A change stamped by the server just now shows it is not behind.
      act(() =>
        watchOf("auction_live").next({
          rev: 1,
          updated_at: "2026-12-16T10:00:00.400Z",
        }),
      );
      expect(result.current.offset).toBe(400);
      // A change that took long to arrive does not set the clock back.
      vi.setSystemTime(new Date("2026-12-16T10:00:10.000Z"));
      act(() =>
        watchOf("auction_live").next({
          rev: 2,
          updated_at: "2026-12-16T10:00:07.000Z",
        }),
      );
      expect(result.current.offset).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the server's clock, of a page made a while ago", () => {
  const now = Date.parse("2026-12-24T18:00:00.000Z");
  const withClock = (timer_seconds: number | null) => ({
    ...EMPTY,
    auction: { rules: { timer_seconds } } as never,
  });
  const health = vi.fn();
  const settled = () => act(() => vi.advanceTimersByTimeAsync(0));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    health.mockReset();
    vi.stubGlobal("fetch", health);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is asked for once, or the clock would start with too many seconds", async () => {
    health.mockResolvedValue(
      Response.json({ timestamp: new Date(now - 300).toISOString() }),
    );
    // Slow to get here, or given again by the router: made 50 seconds ago.
    const { result, rerender } = renderHook(() =>
      useAuction("t1", withClock(30), { serverNow: now - 50_000 }),
    );
    expect(result.current.offset).toBe(-50_000);
    await settled();
    expect(health.mock.calls.map(([url]) => url)).toEqual(["/api/health"]);
    expect(result.current.offset).toBe(-300);
    rerender();
    expect(health).toHaveBeenCalledTimes(1);
  });

  it("is not set back by an answer that took long, nor by none", async () => {
    health.mockResolvedValueOnce(
      Response.json({ timestamp: new Date(now - 6_000).toISOString() }),
    );
    const first = renderHook(() =>
      useAuction("t1", withClock(30), { serverNow: now - 100 }),
    );
    await settled();
    expect(first.result.current.offset).toBe(-100);
    health.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const second = renderHook(() =>
      useAuction("t1", withClock(30), { serverNow: now - 100 }),
    );
    await settled();
    expect(second.result.current.offset).toBe(-100);
  });

  it("is not asked for where no clock runs, nor in the app, which asks itself", async () => {
    renderHook(() => useAuction("t1", withClock(null), { serverNow: now }));
    renderHook(() => useAuction("t1", withClock(30)));
    await settled();
    expect(health).not.toHaveBeenCalled();
  });
});

describe("a screen that may be behind", () => {
  it("reads everything again when asked", () => {
    const { result } = renderHook(() => useAuction("t1", EMPTY));
    expect(watches).toHaveLength(4);
    act(() => result.current.refresh());
    expect(watches).toHaveLength(8);
    expect(watches.slice(0, 4).every((w) => w.stopped)).toBe(true);
    expect(watches.slice(4).every((w) => !w.stopped)).toBe(true);
  });

  it("reads again when a screen that never sleeps comes back to the front", () => {
    renderHook(() => useAuction("t1", EMPTY, { keepAwake: true }));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(watches).toHaveLength(8);
    // Not again at once.
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(watches).toHaveLength(8);
  });

  it("is told so by a refusal, and reads again", async () => {
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    const refresh = vi.fn();
    const { result } = renderHook(() =>
      useAuctionCommands("t1", live(5), refresh),
    );
    await act(async () => {
      await result.current.send({ type: "sell" });
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalled();
  });

  it("says a tap was not taken while another is on its way", async () => {
    sendAuctionCommand.mockImplementation(() => new Promise(() => undefined));
    const { result } = renderHook(() => useAuctionCommands("t1", live(5)));
    act(() => {
      void result.current.send({ type: "sell" });
    });
    await act(async () => {
      expect(await result.current.send({ type: "undo" })).toBe(false);
    });
    expect(toastMessage).toHaveBeenCalledWith("Still sending the last change");
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
  });
});

describe("useAutoClose", () => {
  const auction = { rules: { auto_close: true } } as never;
  const withLot = {
    ...live(3),
    lot: { seq: 2, bids: 1, deadline: "2026-12-16T10:00:20.000Z" },
  } as never;

  it("closes the lot when its clock runs out, saying nothing if refused", async () => {
    vi.useFakeTimers();
    try {
      const send = vi.fn().mockResolvedValue(true);
      const { rerender } = renderHook(
        ({ seconds }) => useAutoClose(auction, withLot, seconds, send, true),
        { initialProps: { seconds: 3 as number | null } },
      );
      await vi.advanceTimersByTimeAsync(50);
      expect(send).not.toHaveBeenCalled();
      rerender({ seconds: 0 });
      rerender({ seconds: 0 });
      await vi.advanceTimersByTimeAsync(50);
      expect(send).toHaveBeenCalledTimes(1);
      // Quiet: another screen closing it first is nobody's error.
      expect(send).toHaveBeenCalledWith({ type: "close" }, { quiet: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("tries again while the lot stays open at zero", async () => {
    vi.useFakeTimers();
    try {
      const send = vi
        .fn()
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(false)
        .mockResolvedValue(true);
      renderHook(() => useAutoClose(auction, withLot, 0, send, true));
      await vi.advanceTimersByTimeAsync(50);
      expect(send).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(send).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(send).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(send).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets the auctioneer's screen go first: an owner's phone waits", async () => {
    vi.useFakeTimers();
    try {
      const send = vi.fn().mockResolvedValue(true);
      const { rerender } = renderHook(
        ({ doc }) => useAutoClose(auction, doc, 0, send, true, 3_000),
        { initialProps: { doc: withLot as never } },
      );
      await vi.advanceTimersByTimeAsync(2_000);
      expect(send).not.toHaveBeenCalled();
      // Sold meanwhile by the auctioneer's screen: nothing is sent at all.
      rerender({ doc: live(4) as never });
      await vi.advanceTimersByTimeAsync(5_000);
      expect(send).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves it to others on a screen that may not send", async () => {
    vi.useFakeTimers();
    try {
      const send = vi.fn();
      renderHook(() => useAutoClose(auction, withLot, 0, send, false));
      renderHook(() =>
        useAutoClose(
          { rules: { auto_close: false } } as never,
          withLot,
          0,
          send,
          true,
        ),
      );
      await vi.advanceTimersByTimeAsync(5_000);
      expect(send).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
