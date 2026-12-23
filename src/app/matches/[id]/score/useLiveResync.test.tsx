/**
 * The scoring screen opened by a spectator (or a co-scorer's device) must
 * follow balls recorded elsewhere: before this hook it loaded once and only
 * a manual refresh showed new balls.
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handlers = { next: (d: Record<string, unknown> | null) => void };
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

function setup(busy = false) {
  const matchId = newMatchId();
  const sync = vi.fn(async () => {});
  const hook = renderHook(
    (props: { busy: boolean }) =>
      useLiveResync({ matchId, busy: props.busy, sync }),
    { initialProps: { busy } },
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
