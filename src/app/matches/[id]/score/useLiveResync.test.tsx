/**
 * The scoring screen opened by a spectator (or a co-scorer's device) must
 * follow balls recorded elsewhere: before this hook it loaded once and only
 * a manual refresh showed new balls.
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handlers = {
  next: (d: Record<string, unknown> | null) => void;
  status: (s: string) => void;
};
const watches: Array<{ table: string; id: string } & Handlers> = [];
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, id: string, handlers: Handlers) => {
    watches.push({ table, id, ...handlers });
    return () => {};
  },
}));

import { LIVE_REFETCH_DELAY_MS } from "~/lib/hooks/useLiveState";
import { noteSent } from "~/lib/offline-queue";
import type { ScoreBasis } from "~/lib/score-basis";
import { useLiveResync } from "./useLiveResync";

let seq = 0;
function newMatchId() {
  seq += 1;
  return `11111111-2222-4333-8444-${String(seq).padStart(12, "0")}`;
}

/** `uid` recorded the last ball; `action` is what this version was written by. */
function liveDoc(
  id: string,
  version: number,
  uid: string | null,
  action: string | null = null,
) {
  return {
    match_id: id,
    status: "live",
    total_runs: version,
    version,
    client_action: action,
    last_change: uid ? { uid, name: null, at: new Date().toISOString() } : null,
  };
}

/** This screen saves `action`. */
function save(hook: { rerender: (p: { busy: boolean }) => void }, action: string) {
  hook.rerender({ busy: true });
  noteSent([action]);
  hook.rerender({ busy: false });
}

function setup(busy = false, shown: ScoreBasis | null = null) {
  const matchId = newMatchId();
  const sync = vi.fn<() => Promise<unknown>>(async () => undefined);
  const first: { busy: boolean; shown?: ScoreBasis | null; behind?: boolean } = { busy, shown };
  const hook = renderHook(
    (props: typeof first) => useLiveResync({ matchId, sync, ...props }),
    { initialProps: first },
  );
  const watch = watches.find((w) => w.id === matchId && w.table === "live_state")!;
  const show = (version: number, uid: string | null, action?: string) =>
    act(() => watch.next(liveDoc(matchId, version, uid, action)));
  const emit = async (version: number, uid: string | null, action?: string) => {
    show(version, uid, action);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_REFETCH_DELAY_MS + 10);
    });
  };
  return { sync, hook, show, emit };
}

describe("useLiveResync", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("re-reads the scoring state for a signed-out viewer on every new ball", async () => {
    const { sync, emit } = setup();
    await emit(1, "scorer"); // first snapshot: baseline
    expect(sync).not.toHaveBeenCalled();
    await emit(2, "scorer");
    expect(sync).toHaveBeenCalledTimes(1);
    await emit(3, "scorer");
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("follows a co-scorer but skips the echo of this screen's own ball", async () => {
    const { sync, hook, emit } = setup();
    await emit(1, "me");
    save(hook, "my-ball");
    await emit(2, "me", "my-ball");
    expect(sync).not.toHaveBeenCalled();
    await emit(3, "other-scorer", "their-ball");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  // The last ball stays mine when they pick a batter or a bowler: only the
  // action says whose change it is.
  it("follows a co-scorer who picks the next batter right after this screen's own wicket", async () => {
    const { sync, hook, emit } = setup();
    await emit(1, "me");
    save(hook, "my-wicket");
    await emit(2, "me", "my-wicket");
    expect(sync).not.toHaveBeenCalled();
    await emit(3, "me", "their-batter");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("follows a change that is seen together with this screen's own", async () => {
    const { sync, hook, show, emit } = setup();
    await emit(1, "me");
    save(hook, "my-single");
    show(2, "me", "their-bowler");
    await emit(3, "me", "my-single");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("follows what it did not see, though the latest change is its own", async () => {
    const { sync, hook, emit } = setup();
    await emit(1, "me");
    save(hook, "my-four");
    await emit(3, "me", "my-four");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("follows a change that no action is behind: a squad, the settings", async () => {
    const { sync, hook, emit } = setup();
    await emit(1, "me");
    save(hook, "my-dot");
    await emit(2, "me", "my-dot");
    await emit(3, "me");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("waits until this screen is idle (queued offline actions)", async () => {
    const { sync, hook, emit } = setup(true);
    await emit(1, "scorer");
    await emit(2, "scorer");
    expect(sync).not.toHaveBeenCalled();
    hook.rerender({ busy: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("asks again when what the other phone did could not be read", async () => {
    const { sync, emit, hook } = setup();
    await emit(1, "scorer");
    sync.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("offline"));
    // The last ball of the match: nothing comes after it.
    await emit(2, "scorer");
    expect(sync).toHaveBeenCalledTimes(1);
    const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    await after(10_000);
    expect(sync).toHaveBeenCalledTimes(2);
    // Less often then: the line may be gone for long.
    await after(10_000);
    expect(sync).toHaveBeenCalledTimes(2);
    await after(10_000);
    expect(sync).toHaveBeenCalledTimes(3);
    await after(600_000);
    expect(sync).toHaveBeenCalledTimes(3);
    // Closed, it asks no more.
    sync.mockResolvedValue(false);
    await emit(3, "scorer");
    hook.unmount();
    await after(600_000);
    expect(sync).toHaveBeenCalledTimes(4);
  });

  it("asks no more when it was closed while it still waited for an answer", async () => {
    const { sync, emit, hook } = setup();
    await emit(1, "scorer");
    let answer: (read: boolean) => void = () => {};
    sync.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await emit(2, "scorer");
    hook.unmount();
    await act(async () => answer(false));
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("reads again what this phone had kept, until there is an answer, and as soon as there is a line", async () => {
    const { sync, hook } = setup();
    const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    sync.mockResolvedValue(false);
    // Balls of its own wait: not before they are saved.
    hook.rerender({ busy: true, behind: true });
    await after(60_000);
    expect(sync).not.toHaveBeenCalled();
    hook.rerender({ busy: false, behind: true });
    await after(30_000);
    expect(sync).toHaveBeenCalledTimes(3);
    // The next try is 40 s away.
    sync.mockResolvedValue(true);
    act(() => watches.at(-1)!.status("connected"));
    await after(0);
    expect(sync).toHaveBeenCalledTimes(4);
    hook.rerender({ busy: false, behind: false });
    await after(600_000);
    expect(sync).toHaveBeenCalledTimes(4);
  });

  describe("began with the score this phone had, or one that a ball overtook", () => {
    const at = (runs: number): ScoreBasis => ({ innings: 1, balls: 18, runs, wickets: 2 });
    const score = (version: number, runs: number) => ({
      ...liveDoc("", version, "scorer"),
      innings_number: 1,
      total_balls: 18,
      total_runs: runs,
      total_wickets: 2,
    });
    const hear = async (what: ReturnType<typeof score>) => {
      act(() => {
        watches.at(-1)!.next(what);
        watches.at(-1)!.status("connected");
      });
      await act(() => vi.advanceTimersByTimeAsync(LIVE_REFETCH_DELAY_MS + 10));
    };

    it("reads again when the first live score is another one", async () => {
      const { sync } = setup(false, at(23));
      await hear(score(100, 152));
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it("reads nothing when it is the same", async () => {
      const { sync } = setup(false, at(152));
      await hear(score(100, 152));
      expect(sync).not.toHaveBeenCalled();
    });

    it("compares once its own read is in, and what it sent is saved", async () => {
      const { sync, hook } = setup();
      await hear(score(100, 152));
      expect(sync).not.toHaveBeenCalled();
      hook.rerender({ busy: true, shown: at(156) });
      expect(sync).not.toHaveBeenCalled();
      await hear(score(101, 156));
      hook.rerender({ busy: false, shown: at(156) });
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      // The one read is for the change it heard while it was busy.
      expect(sync).toHaveBeenCalledTimes(1);
    });
  });

  it("follows a co-scorer's balls from the documents they wrote, re-reading only when it cannot", async () => {
    const matchId = newMatchId();
    const sync = vi.fn(async () => {});
    const syncLive = vi.fn(async () => true);
    renderHook(() =>
      useLiveResync({ matchId, busy: false, sync, syncLive }),
    );
    const watch = watches.find(
      (w) => w.id === matchId && w.table === "live_state",
    )!;
    const emit = async (version: number, extra: Record<string, unknown>) => {
      act(() =>
        watch.next({
          ...liveDoc(matchId, version, "other"),
          innings_number: 1,
          match_rev: "r1",
          overs_changed: [],
          innings_changed: [],
          ...extra,
        }),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(LIVE_REFETCH_DELAY_MS + 10);
      });
    };
    await emit(1, {});
    // The version this screen holds is not known yet: one full read.
    await emit(2, { overs_changed: ["I1_0"], innings_changed: ["I1"] });
    expect(sync).toHaveBeenCalledTimes(1);
    expect(syncLive).not.toHaveBeenCalled();
    // From then on, the change's documents.
    await emit(3, { overs_changed: ["I1_0"], innings_changed: ["I1"] });
    expect(syncLive).toHaveBeenLastCalledWith({
      overs: ["I1_0"],
      innings: ["I1"],
      structural: false,
    });
    expect(sync).toHaveBeenCalledTimes(1);
    // A version missed in between: a full read.
    await emit(5, { overs_changed: ["I1_1"], innings_changed: ["I1"] });
    expect(sync).toHaveBeenCalledTimes(2);
    // A structural change is handed over as such; when the documents are
    // not enough the screen re-reads.
    syncLive.mockResolvedValueOnce(false);
    await emit(6, { status: "completed", innings_changed: ["I1"] });
    expect(syncLive).toHaveBeenLastCalledWith({
      overs: [],
      innings: ["I1"],
      structural: true,
    });
    expect(sync).toHaveBeenCalledTimes(3);
  });
});
