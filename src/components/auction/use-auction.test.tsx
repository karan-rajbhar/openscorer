import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Watch {
  table: string;
  id: string;
  next: (data: Record<string, unknown> | null) => void;
  options: { pauseWhenHiddenMs?: number | null; staleCheck?: unknown };
  stopped: boolean;
}
const watches: Watch[] = [];

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    id: string,
    handlers: { next: Watch["next"] },
    options: Watch["options"] = {},
  ) => {
    const watch: Watch = {
      table,
      id,
      next: handlers.next,
      options,
      stopped: false,
    };
    watches.push(watch);
    return () => {
      watch.stopped = true;
    };
  },
}));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m) } }));
const sendAuctionCommand = vi.fn();
vi.mock("./send-command", () => ({
  sendAuctionCommand: (...args: unknown[]) => sendAuctionCommand(...args),
}));

import type { AuctionData, LiveDoc } from "~/lib/auction/types";
import {
  useAuction,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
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
    version: rev,
    recent_command_ids: [],
    updated_at: null,
  };
}

const watchOf = (table: string) => watches.find((w) => w.table === table)!;

beforeEach(() => {
  watches.length = 0;
  toastError.mockReset();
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

describe("useAutoClose", () => {
  const auction = { rules: { auto_close: true } } as never;
  const withLot = {
    ...live(3),
    lot: { seq: 2, bids: 1, deadline: "2026-12-16T10:00:20.000Z" },
  } as never;

  it("closes the lot once when its clock runs out", () => {
    const send = vi.fn().mockResolvedValue(true);
    const { rerender } = renderHook(
      ({ seconds }) => useAutoClose(auction, withLot, seconds, send, true),
      { initialProps: { seconds: 3 as number | null } },
    );
    expect(send).not.toHaveBeenCalled();
    rerender({ seconds: 0 });
    rerender({ seconds: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: "close" });
  });

  it("leaves it to others on a screen that may not send", () => {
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
    expect(send).not.toHaveBeenCalled();
  });
});
