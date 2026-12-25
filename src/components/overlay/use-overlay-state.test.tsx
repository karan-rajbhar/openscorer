import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => {} }));
vi.mock("./sound-effects", () => ({
  playFourFanfare: vi.fn(),
  playSixExplosion: vi.fn(),
  playWicketTone: vi.fn(),
  playMilestoneFanfare: vi.fn(),
  playFreeHitAlert: vi.fn(),
}));

import { DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveEvent } from "~/lib/firebase/types";
import {
  applyOverlayPatch,
  overlayPatchOf,
  type OverlayCommandInput,
  type OverlayStateDoc,
} from "~/lib/overlay-state";
import { playFourFanfare } from "./sound-effects";
import type { LiveMatchState } from "./types";
import { useOverlayLayers, type OverlayLayersOptions } from "./use-overlay-state";

/**
 * What is shown when is the director's, and tested with it (`show/`). Here:
 * that the hook asks it at the right time, and passes on what it says.
 */

const NOW = 1_800_000_000_000;
const S = 1000;

const ev = (type: LiveEvent["type"], extra: Partial<LiveEvent> = {}): LiveEvent => ({
  type,
  player_id: null,
  name: "Ben Carter",
  value: null,
  runs: null,
  balls: null,
  wickets: null,
  number: null,
  ...extra,
});

let seq = 0;
/** The row of the next ball, written now. */
const ball = (events: LiveEvent[] = [], more: Partial<LiveMatchState> = {}): LiveMatchState => {
  seq += 1;
  const at = new Date().toISOString();
  return { ...DEMO_MATCH_STATE, tournament_name: null, last_ball_seq: 100 + seq, last_ball_runs: 4, events, updated_at: at, last_change_at: at, ...more };
};

/** The stored state after a command, as the server writes it. */
const after = (doc: OverlayStateDoc | null, command: OverlayCommandInput) =>
  applyOverlayPatch(doc, overlayPatchOf(command, Date.now())!, null, Date.now());

const tick = (ms = 0) => act(() => void vi.advanceTimersByTime(ms));

/** A page that shows the graphics; `set` gives it something new. */
function page(options: Partial<OverlayLayersOptions> = {}) {
  let given: OverlayLayersOptions = { doc: null, state: ball(), serverNow: NOW, ...options };
  const { result, rerender, unmount } = renderHook((o: OverlayLayersOptions) => useOverlayLayers(o), { initialProps: given });
  return {
    get now() {
      return result.current;
    },
    set: (next: Partial<OverlayLayersOptions>) => rerender((given = { ...given, ...next })),
    send: (command: OverlayCommandInput) => rerender((given = { ...given, doc: after(given.doc, command) })),
    unmount,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: NOW });
  vi.clearAllMocks();
});
afterEach(() => void vi.useRealTimers());

describe("the graphics on air", () => {
  it("come one after another, and go by themselves", () => {
    const stream = page();
    stream.set({ state: ball([ev("four"), ev("new_bowler", { name: "Leo Hart", balls: 0 })]) });
    expect(stream.now.sting?.type).toBe("four");
    expect(stream.now.strap).toBeNull();
    expect(stream.now.automatic).toEqual([{ lane: "sting", rule: "sting_four", until: NOW + 4 * S }]);
    tick(4 * S);
    expect(stream.now.sting).toBeNull();
    expect(stream.now.strap?.title).toBe("Leo Hart");
    tick(6 * S);
    expect(stream.now.strap).toBeNull();
    expect(stream.now.automatic).toEqual([]);
  });

  it("need one timer, and leave none behind", () => {
    const stream = page();
    tick(5 * S);
    for (let i = 0; i < 5; i++) {
      stream.set({ state: ball([ev("four"), ev("wicket"), ev("over_end", { number: i, runs: 4 })]) });
      expect(vi.getTimerCount()).toBe(1);
      tick(3 * S);
      expect(vi.getTimerCount()).toBe(1);
    }
    stream.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("are none before the stored state is read, or without a score", () => {
    const doc = after(null, { type: "SHOW_CARD", card: "toss" });
    const stream = page({ doc, loaded: false });
    expect(stream.now).toMatchObject({ card: "none", view: null, strap: null, sting: null });
    stream.set({ loaded: true });
    expect(stream.now.card).toBe("toss");
    expect(page({ doc, state: null }).now.card).toBe("none");
  });

  it("are the producer's own first, which go at their time", () => {
    const stream = page();
    stream.send({ type: "SHOW_CARD", card: "partnership", durationMs: 10 * S });
    stream.set({ state: ball([ev("new_bowler")]) });
    tick(9 * S);
    expect(stream.now).toMatchObject({ card: "partnership", strap: null, automatic: [], scene: { card: "partnership" } });
    tick(1 * S);
    expect(stream.now).toMatchObject({ card: "none", scene: { card: "none" } });

    stream.send({ type: "SHOW_STRAP", strap: { id: "p1", type: "custom", title: "Play resumes at 3:30", durationMs: 8 * S } });
    expect(stream.now.strap?.title).toBe("Play resumes at 3:30");
    tick(8 * S);
    expect(stream.now.strap).toBeNull();
  });

  it("go when the producer clears the picture", () => {
    const stream = page();
    stream.set({ state: ball([ev("wicket"), ev("new_bowler")]) });
    expect(stream.now.sting?.type).toBe("wicket");
    stream.send({ type: "PANIC_CLEAR" });
    expect(stream.now.sting).toBeNull();
    tick(5 * S);
    expect(stream.now.strap).toBeNull();
  });

  it("go on this page alone with Escape, the producer's too, and the next ones come", () => {
    const stream = page();
    stream.send({ type: "SHOW_STRAP", strap: { id: "p1", type: "custom", title: "Tea", durationMs: 8 * S } });
    expect(stream.now.strap).toMatchObject({ title: "Tea" });
    stream.set({ state: ball([ev("four"), ev("free_hit")]) });
    expect(stream.now).toMatchObject({ sting: { type: "four" }, strap: null });
    act(() => stream.now.dismiss());
    expect(stream.now).toMatchObject({ sting: null, strap: null });
    tick(5 * S);
    expect(stream.now.sting).toBeNull();
    stream.set({ state: ball([ev("six")]) });
    expect(stream.now.sting?.type).toBe("six");
  });

  it("play nothing while the score is held", () => {
    const stream = page();
    stream.send({ type: "SET_HOLD", hold: "card" });
    stream.set({ state: ball([ev("four")]) });
    expect(stream.now).toMatchObject({ hold: "card", sting: null });
    stream.send({ type: "SET_HOLD", hold: null });
    expect(stream.now).toMatchObject({ hold: null, sting: null });
  });
});

describe("the time they go by", () => {
  it("is the server's, whatever this device believes", () => {
    const doc = after(null, { type: "SHOW_STRAP", strap: { id: "p1", type: "custom", title: "Tea", durationMs: 8 * S } });
    const state = ball();
    vi.setSystemTime(NOW + 3600 * S);
    const stream = page({ doc, state });
    expect(stream.now.strap?.title).toBe("Tea");
    tick(8 * S);
    expect(stream.now.strap).toBeNull();
  });

  it("is found again after the device's clock was put right", () => {
    const stream = page();
    const AHEAD = 3600 * S;
    /** Rows with the server's time, while this device is an hour ahead. */
    const four = () => {
      const at = new Date(Date.now() - AHEAD).toISOString();
      stream.set({ state: ball([ev("four")], { updated_at: at, last_change_at: at }) });
    };
    vi.setSystemTime(NOW + AHEAD);
    for (let i = 0; i < 3; i++) {
      tick(20 * S);
      four();
    }
    tick(20 * S);
    four();
    expect(stream.now.sting?.type).toBe("four");
  });

  it("runs behind with the score (?delay=)", () => {
    const written = ball([], { status: "live", play_break: null });
    const stream = page({ state: written, delayMs: 30 * S });
    // A quiet spell has its first line after 75 seconds.
    tick(104 * S);
    expect(stream.now.automatic).toEqual([]);
    tick(1 * S);
    expect(stream.now.automatic).toEqual([{ lane: "third", rule: "between_overs", until: NOW + 113 * S }]);
  });
});

describe("what goes with them", () => {
  it("is a sound for each event card, once, where the producer wants it", () => {
    const loud = after(null, { type: "TOGGLE_AUDIO", audioEnabled: true, audioVolume: 0.5 });
    const pages = [page({ doc: loud }), page({ doc: loud, muted: true }), page()];
    const four = ball([ev("four")]);
    for (const stream of pages) stream.set({ state: four });
    tick(1 * S);
    expect(playFourFanfare).toHaveBeenCalledTimes(1);
    expect(playFourFanfare).toHaveBeenCalledWith(0.5);
  });

  it("is a replay, asked for once", () => {
    const onReplay = vi.fn();
    const stream = page({ onReplay, doc: after(null, { type: "SET_AUTO", auto: { replay_four: { on: true, seconds: 20 } } }) });
    stream.set({ state: ball([ev("four")]) });
    tick(10 * S);
    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(onReplay).toHaveBeenCalledWith(expect.objectContaining({ reason: "four", durationMs: 20 * S }));
  });
});
