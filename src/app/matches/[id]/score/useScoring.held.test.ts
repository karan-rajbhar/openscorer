/**
 * A ball held back for some seconds while the app asks where it went
 * (`~/lib/held-ball`): the real screen hook, its queue sent through the real
 * replay dispatch to the real engine. Whatever comes next lets it go, in its
 * turn: never lost, never twice, and never behind what was tapped after it.
 * Only the network is made up.
 */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const server: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => server.client,
}));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: vi.fn() }));
vi.mock("~/lib/push/notify", async (real) => ({
  ...(await real<object>()),
  notifyFollowersAfter: vi.fn(),
}));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock("../../queries", async (real) => {
  const { getScoringState, getTeamPlayers, getMatch } =
    await real<typeof import("../../queries")>();
  const online =
    <A extends unknown[], R>(read: (...a: A) => Promise<R>) =>
    async (...a: A) => {
      if (net.down) throw new TypeError("Failed to fetch");
      await net.reading();
      const out = await read(...a);
      await net.answering();
      return out;
    };
  return {
    getScoringState: online(getScoringState),
    getTeamPlayers: online(getTeamPlayers),
    getMatch: online(getMatch),
  };
});

import { toast } from "sonner";
import { sendFirst, sendWaiting, type Phone } from "../../../../../mobile/src/sending/send-waiting";
import { replayActions } from "~/app/api/scoring/replay/dispatch";
import type { BallEvent } from "~/app/matches/types";
import { ADMIN, syntheticTables } from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import { bySeq, type OversRow } from "~/lib/firebase/scorecard";
import type { InningsRow } from "~/lib/firebase/types";
import { heldBall, HOLD_MS, letGo } from "~/lib/held-ball";
import { rememberScorer } from "~/lib/offline-match-cache";
import { getDeadLetterActions, getPendingActions } from "~/lib/offline-queue";
import { onQueueFree } from "~/lib/queue-owner";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { sayWhere } from "~/lib/shot-question";
import { useScoring } from "./useScoring";

// The replay route takes no other ids.
const M = "1523c4af-11e9-40bb-90f3-c8bf28db670d";
type Screen = { current: ReturnType<typeof useScoring> };
let side: Stage2Side;
/** `lose`: so many requests from now on never get there. `gate`: they are looked at once it says so; `reading`: the same for what is read; `answering`: its answer is on its way as long. */
const good = { down: false, lose: 0, gate: async () => {}, reading: async () => {}, answering: async () => {} };
const net = { ...good };
/** Every request: what was in it, a ball by its runs and its place. */
let sent: string[][];

const said = ({ type, payload }: { type: string; payload?: unknown }) => {
  if (type !== "recordBall") return type;
  const { runsScored, shotZone } = (payload as { event: BallEvent }).event;
  return [runsScored, shotZone].filter((x) => x != null).join(" ");
};

/** Alpha (a1 to a11) bat first against Bravo (b1 to b11). */
function seed(match: object = {}) {
  const tables = JSON.stringify(
    syntheticTables({ created_at: "2026-10-01T10:00:00.000Z", overs_per_innings: 5, ...match }),
  );
  side = stage2Driver(JSON.parse(tables.split('"M"').join(`"${M}"`)), true);
  server.client = serverClientFor({
    ds: side.ds,
    db: null,
    getUser: async () =>
      ({ id: ADMIN, email: null, phone: null, user_metadata: {} }) as never,
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  Object.assign(net, good);
  sent = [];
  seed();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => !net.down);
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { matchId, actions } = JSON.parse(String(init.body)) as ReplayBatch;
    if (net.down) throw new TypeError("Failed to fetch");
    sent.push(actions.map(said));
    if (net.lose > 0) {
      net.lose -= 1;
      throw new TypeError("Failed to fetch");
    }
    await net.gate();
    const out = await replayActions(server.client as ServerClient, matchId, actions);
    return Response.json({ v: 1, ...out });
  });
});
afterEach(() => void vi.useRealTimers());

async function open(options?: Parameters<typeof useScoring>[1]): Promise<Screen> {
  const { result } = renderHook(() => useScoring(M, options));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}
async function doing<T>(work: () => Promise<T> | T): Promise<T> {
  let out!: T;
  await act(async () => void (out = await work()));
  return out;
}
const settled = () => doing(() => new Promise((done) => setTimeout(done, 50)));
/** From here on time goes by as told. */
const stopTheClock = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const bat = (r: Screen, a: string, b: string) => doing(() => r.current.handleConfirmBatsmen(a, b));
const bowl = (r: Screen, id: string) => doing(() => r.current.handleConfirmBowler(id));
/** A ball on the keys; `hold`: the app asks where it went. */
async function tap(r: Screen, runsScored: number, { hold = runsScored >= 4, ...event }: { hold?: boolean } & Partial<BallEvent> = {}) {
  const { currentBowlerId, strikerId, nonStrikerId, handleScore } = r.current;
  const res = await doing(() =>
    handleScore(currentBowlerId!, strikerId!, nonStrikerId!, { runsScored, ...event }, { hold }),
  );
  expect(res.error).toBeNull();
}
/** The batters in and b1 bowling, all of it saved. */
async function ready(options?: Parameters<typeof useScoring>[1]) {
  const r = await open(options);
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await saved();
  await settled();
  sent = [];
  return r;
}
const signal = (on: boolean) =>
  act(() => {
    net.down = !on;
    window.dispatchEvent(new Event(on ? "online" : "offline"));
  });
const saved = () => waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
const waiting = () => getPendingActions(M).map(said);
const notSaved = () => getDeadLetterActions(M).map((d) => said(d.action));
const held = () => heldBall(M) && said(heldBall(M)!);
const total = (r: Screen) => r.current.match!.innings![0]!.total_runs;
/** What the server has of the match, in the order it was scored. */
const onServer = () =>
  (side.ds.all("overs") as unknown as OversRow[])
    .flatMap((o) => o.balls)
    .sort(bySeq)
    .map((b) => [b.runs_scored, b.shot_zone].filter((x) => x != null).join(" "));
const innings = () => side.ds.all("innings") as unknown as InningsRow[];

const phone: Phone = {
  person: async () => ADMIN,
  online: () => !net.down,
  hidden: () => false,
  timeUp: () => false,
  read: async () => null,
  tellRefused: async () => undefined,
};

describe("a four held back to ask where it went", () => {
  it("counts at once, on the screen and in the phone's queue, and is not sent", async () => {
    const r = await ready();
    await tap(r, 4);
    await settled();
    expect(total(r)).toBe(4);
    expect([held(), waiting(), sent]).toEqual(["4", ["4"], []]);
    // The keys for the next ball are free.
    expect(r.current).toMatchObject({ isProcessing: false, isSaving: false, syncStuck: false, pendingCount: 1 });
  });

  it("is never said to be stuck, and goes by itself when nobody says anything", async () => {
    const r = await ready();
    stopTheClock();
    await tap(r, 4);
    for (let ms = 0; ms < HOLD_MS - 1_000; ms += 1_000) {
      await wait(1_000);
      expect(r.current).toMatchObject({ syncStuck: false, isSaving: false, isProcessing: false });
    }
    expect(sent).toEqual([]);
    await wait(1_000);
    await wait(60_000);
    expect(sent).toEqual([["4"]]);
    expect(onServer()).toEqual(["4"]);
    expect(r.current).toMatchObject({ pendingCount: 0, syncStuck: false });
  });

  it("goes with its place once that is said, and a second tap says nothing more", async () => {
    const r = await ready();
    await tap(r, 4);
    const id = getPendingActions(M)[0]!.queueId;
    await doing(() => {
      sayWhere(M, id, "cover");
      sayWhere(M, id, "point");
    });
    await saved();
    expect(sent).toEqual([["4 cover"]]);
    expect(onServer()).toEqual(["4 cover"]);
    expect(total(r)).toBe(4);
  });

  const other = { type: "penalty", runs: 5, reason: "Time wasting" } as const;
  it.each<[string, (r: Screen) => unknown, string[]]>([
    ["the next ball", (r) => tap(r, 1), ["4", "1"]],
    ["the next one held back itself", async (r) => { await tap(r, 6); act(() => letGo(M)); }, ["4", "6"]],
    ["a wicket", (r) => tap(r, 0, { isWicket: true, dismissalType: "bowled", dismissedPlayerId: "a1" }), ["4", "0"]],
    ["the batters changing ends by hand", (r) => bat(r, "a2", "a1"), ["4", "setBatsmen"]],
    ["another bowler", (r) => bowl(r, "b2"), ["4", "setBowler"]],
    ["a batter who retires", (r) => doing(() => r.current.handleRetireBatter({ playerId: "a1", type: "retired_hurt" })), ["4", "retireBatter"]],
    ["runs to the batting side", (r) => doing(() => r.current.handleAwardPenalty({ teamId: "TA", ...other })), ["4", "awardPenalty"]],
    // These wait for the server, once everything before them is there.
    ["runs to the fielding side", (r) => doing(() => r.current.handleAwardPenalty({ teamId: "TB", ...other })), ["4", "awardPenalty"]],
    ["another player for one who is in", (r) => doing(() => r.current.handleReplaceBatter({ fromId: "a1", toId: "a5" })), ["4", "replaceBatter"]],
    ["a player put in the squad", (r) => doing(() => r.current.handleAddPlayerInline("batting", "Pax", r.current.match)), ["4", "addSquadPlayer"]],
    ["the end of the innings", (r) => doing(() => r.current.handleEndInnings()), ["4", "endInnings"]],
    ["a tap on Not saved", (r) => doing(() => r.current.flushOfflineQueue()), ["4"]],
    ["a change on another page that is to come after it", () => doing(async () => expect(await sendFirst(M, async () => undefined)).toBe("sent")), ["4"]],
    ["the app in the background", () => act(() => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    }), ["4"]],
    ["the app asked for all that waits, in the background", () => doing(() => sendWaiting({ ...phone, hidden: () => true })), ["4"]],
  ])("goes at once with %s, ahead of it", async (_what, next, order) => {
    rememberScorer(M, ADMIN);
    const r = await ready();
    await tap(r, 4);
    expect(sent).toEqual([]);
    await next(r);
    expect(held()).toBeNull();
    await saved();
    await settled();
    // Each of them once.
    expect(sent.flat()).toEqual(order);
    expect(onServer()[0]).toBe("4");
    expect(notSaved()).toEqual([]);
    expect(r.current).toMatchObject({ pendingCount: 0, syncStuck: false, isProcessing: false });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("ends the innings on the server, not on the phone", async () => {
    const r = await ready();
    await tap(r, 4);
    await doing(() => r.current.handleEndInnings());
    await settled();
    expect(innings().map((i) => [i.total_runs, i.is_completed])).toEqual([[4, true], [0, false]]);
    expect(r.current.match!.current_innings).toBe(2);
    expect(vi.mocked(toast.info).mock.calls.flat().join()).not.toContain("offline");
  });

  it("taken back by Undo was never sent, and what is scored next is", async () => {
    const r = await ready();
    await tap(r, 4);
    await doing(() => r.current.handleUndo());
    expect([held(), waiting(), total(r)]).toEqual([null, [], 0]);
    await tap(r, 1);
    await saved();
    expect(sent).toEqual([["1"]]);
    expect(onServer()).toEqual(["1"]);
  });

  it("put back after an Undo goes at once: it was asked about already", async () => {
    const r = await ready();
    await tap(r, 4);
    await doing(() => r.current.handleUndo());
    await doing(() => r.current.handleRedo());
    expect(held()).toBeNull();
    await saved();
    expect(onServer()).toEqual(["4"]);
  });

  it("undone as its place is said: the ball, then the undo", async () => {
    const r = await ready();
    let go = () => undefined as void;
    net.gate = () => new Promise<void>((done) => (go = done));
    await tap(r, 4);
    act(() => sayWhere(M, getPendingActions(M)[0]!.queueId, "cover"));
    await waitFor(() => expect(sent).toHaveLength(1));
    await doing(() => r.current.handleUndo());
    expect(total(r)).toBe(0);
    net.gate = good.gate;
    go();
    await saved();
    await settled();
    expect(sent).toEqual([["4 cover"], ["undoLastBall"]]);
    expect(onServer()).toEqual([]);
    expect(total(r)).toBe(0);
  });

  const correct = (r: Screen, ballId: string, runsScored: number) =>
    doing(() => r.current.handleUpdateBall({ ballId, runsScored, extras: 0, extraType: null, isWicket: false, dismissalType: null }));
  it("corrected itself, is saved first", async () => {
    const r = await ready();
    await tap(r, 4);
    expect(await correct(r, r.current.rawDeliveries[0]!.id, 6)).toMatchObject({ error: null });
    await saved();
    await settled();
    expect(sent.flat()).toEqual(["4", "updateBall"]);
    expect(onServer()).toEqual(["6"]);
    expect(total(r)).toBe(6);
  });

  it("goes ahead of a correction of the ball before it", async () => {
    const r = await ready();
    await tap(r, 1);
    await saved();
    await settled();
    const first = r.current.rawDeliveries[0]!.id;
    await tap(r, 4);
    expect(await correct(r, first, 2)).toMatchObject({ error: null });
    await saved();
    await settled();
    expect(sent.flat()).toEqual(["1", "4", "updateBall"]);
    expect(onServer()).toEqual(["2", "4"]);
    expect(notSaved()).toEqual([]);
  });

  it("that ends the innings is not held back: what follows is the server's to say", async () => {
    seed({ overs_per_innings: 1 });
    const r = await ready();
    for (let i = 0; i < 5; i += 1) await tap(r, 0);
    await tap(r, 4);
    expect(held()).toBeNull();
    await saved();
    await settled();
    expect(innings()[0]).toMatchObject({ total_runs: 4, is_completed: true });
    expect(r.current.match!.current_innings).toBe(2);
  });

  it("asks for the next bowler while it is held, when it ends the over", async () => {
    const onNeedsBowler = vi.fn();
    const r = await ready({ onNeedsBowler });
    onNeedsBowler.mockClear();
    for (let i = 0; i < 5; i += 1) await tap(r, 0);
    let was: string | null = null;
    onNeedsBowler.mockImplementation(() => (was = held()));
    await tap(r, 4);
    // Who hears it knows that the question stands.
    expect(was).toBe("4");
  });

  it("sent straight to the server, as eight balls an over at most are, is not held back", async () => {
    seed({ max_balls_per_over: 8 });
    const r = await ready();
    await tap(r, 4);
    expect([held(), waiting(), sent, onServer()]).toEqual([null, [], [["4"]], ["4"]]);
  });

  it("the phone could not keep is sent straight away, and not held back", async () => {
    const r = await ready();
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith("cric_pending_actions_") && value.length > 2) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    });
    await tap(r, 4);
    expect(held()).toBeNull();
    expect(onServer()).toEqual(["4"]);
  });
});

describe("on a weak line, a ball held back", () => {
  it("has what came before it sent again without it, and is not itself said to be stuck", async () => {
    const r = await ready();
    stopTheClock();
    net.lose = 1;
    await tap(r, 1);
    await wait(10);
    expect(r.current.syncStuck).toBe(true);
    await tap(r, 4);
    await wait(2_500);
    // The one before it got there, asked for once more; it waits on.
    expect(sent).toEqual([["1"], ["1"]]);
    expect([held(), waiting()]).toEqual(["4", ["4"]]);
    expect(r.current).toMatchObject({ syncStuck: false, isSaving: false });
    await wait(HOLD_MS);
    expect(sent.at(-1)).toEqual(["4"]);
    expect(onServer()).toEqual(["1", "4"]);
    expect(waiting()).toEqual([]);
  });

  it("does not have the page send without end, once the one before it is there", async () => {
    const r = await ready();
    let go = () => undefined as void;
    net.gate = () => new Promise<void>((done) => (go = done));
    await tap(r, 1);
    await tap(r, 4);
    go();
    await waitFor(() => expect(waiting()).toEqual(["4"]));
    await settled();
    expect(sent).toEqual([["1"]]);
    expect(r.current).toMatchObject({ isSaving: false, syncStuck: false });
    expect(total(r)).toBe(5);
    net.gate = good.gate;
    act(() => letGo(M));
    await saved();
    expect(onServer()).toEqual(["1", "4"]);
  });

  it("let go while the page reads the score, goes after it", async () => {
    const r = await ready();
    let go = () => undefined as void;
    net.gate = () => new Promise<void>((done) => (go = done));
    await tap(r, 1);
    await tap(r, 4);
    act(() => letGo(M));
    expect(sent).toEqual([["1"]]);
    net.gate = good.gate;
    go();
    await saved();
    await settled();
    expect(sent).toEqual([["1"], ["4"]]);
    expect(onServer()).toEqual(["1", "4"]);
    expect(total(r)).toBe(5);
  });

  it("answered while the line is down goes with its place, once", async () => {
    const r = await ready();
    stopTheClock();
    net.lose = 2;
    await tap(r, 4);
    act(() => sayWhere(M, getPendingActions(M)[0]!.queueId, "long_on"));
    await wait(30_000);
    expect(sent).toEqual([["4 long_on"], ["4 long_on"], ["4 long_on"]]);
    expect(onServer()).toEqual(["4 long_on"]);
  });

  it("goes to what was not saved with the one before it, which another phone scored too", async () => {
    const r = await ready();
    let go = () => undefined as void;
    net.gate = () => new Promise<void>((done) => (go = done));
    await tap(r, 1);
    await tap(r, 4);
    const theirs = { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2", event: { runsScored: 1 } };
    await replayActions(server.client as ServerClient, M, [{ id: "by-the-other-scorer", type: "recordBall", payload: theirs }] as never);
    net.gate = good.gate;
    go();
    await waitFor(() => expect(notSaved()).toEqual(["1", "4"]));
    await settled();
    expect(held()).toBeNull();
    expect(onServer()).toEqual(["1"]);
    expect(total(r)).toBe(1);
  });
});

describe("without a signal, a ball held back", () => {
  it("is kept like any other, takes its place there, and is sent with it", async () => {
    const r = await ready();
    signal(false);
    await tap(r, 4);
    expect([held(), waiting(), total(r)]).toEqual(["4", ["4"], 4]);
    act(() => sayWhere(M, getPendingActions(M)[0]!.queueId, "cover"));
    expect(waiting()).toEqual(["4 cover"]);
    signal(true);
    await saved();
    expect(sent).toEqual([["4 cover"]]);
    expect(onServer()).toEqual(["4 cover"]);
  });

  it("taken back and put back still has the place that was said", async () => {
    const r = await ready();
    signal(false);
    await tap(r, 4);
    act(() => sayWhere(M, getPendingActions(M)[0]!.queueId, "cover"));
    await doing(() => r.current.handleUndo());
    await doing(() => r.current.handleRedo());
    expect(waiting()).toEqual(["4 cover"]);
  });

  it("lets the ones before it go when the signal is back, and goes in its turn", async () => {
    const r = await ready();
    signal(false);
    await tap(r, 1);
    await tap(r, 2);
    await tap(r, 4);
    signal(true);
    await waitFor(() => expect(waiting()).toEqual(["4"]));
    await settled();
    expect(r.current.syncStuck).toBe(false);
    act(() => letGo(M));
    await saved();
    expect(sent).toEqual([["1", "2"], ["4"]]);
    expect(onServer()).toEqual(["1", "2", "4"]);
  });

  // An innings opened on the phone: the balls in it are counted there.
  it("in an innings the phone opened itself, is held back and sent all the same", async () => {
    const r = await ready();
    signal(false);
    await tap(r, 6, { hold: false });
    await doing(() => r.current.handleEndInnings());
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await tap(r, 4);
    expect(held()).toBe("4");
    act(() => sayWhere(M, getPendingActions(M).at(-1)!.queueId, "point"));
    signal(true);
    await saved();
    await settled();
    expect(onServer()).toEqual(["6", "4 point"]);
    expect(notSaved()).toEqual([]);
  });

  it("that ends the innings there is not held back", async () => {
    seed({ overs_per_innings: 1 });
    const r = await ready();
    signal(false);
    for (let i = 0; i < 5; i += 1) await tap(r, 0);
    await tap(r, 4);
    expect(held()).toBeNull();
    signal(true);
    await saved();
    expect(innings()[0]).toMatchObject({ total_runs: 4, is_completed: true });
  });
});

describe("the page closed, or another one over it, with a ball held back", () => {
  it("has the app send it", async () => {
    rememberScorer(M, ADMIN);
    const stop = onQueueFree(() => void sendWaiting(phone));
    const r = await ready();
    await tap(r, 4);
    cleanup();
    expect(held()).toBeNull();
    await saved();
    stop();
    expect(sent).toEqual([["4"]]);
    expect(onServer()).toEqual(["4"]);
  });

  // The score kept on the phone is from before that one. With nothing to count
  // on, the ball after it was saved and not shown, and was entered once more.
  it("sent by the app, has the next one shown too while the score cannot be read", async () => {
    rememberScorer(M, ADMIN);
    const stop = onQueueFree(() => void sendWaiting(phone));
    const r = await ready();
    await tap(r, 4);
    cleanup();
    await saved();
    await settled();
    stop();
    net.reading = async () => {
      throw new TypeError("Failed to fetch");
    };
    const again = await open();
    expect(total(again)).toBe(4);
    await tap(again, 6, { hold: false });
    expect(onServer()).toEqual(["4", "6"]);
    expect(total(again)).toBe(10);
    await signal(false);
    await tap(again, 0, { isWicket: true, dismissalType: "bowled" });
    expect(total(again)).toBe(10);
    expect(again.current.strikerId).toBeNull();
    net.reading = good.reading;
    await signal(true);
    await saved();
    await settled();
    expect(onServer()).toEqual(["4", "6", "0"]);
    expect(total(again)).toBe(10);
    expect(notSaved()).toEqual([]);
  });

  // The page waits for what came before it, is closed, and then queues it.
  it("scored as the page closed, is sent by the app like any other", async () => {
    rememberScorer(M, ADMIN);
    const stop = onQueueFree(() => void sendWaiting(phone));
    const r = await ready();
    await tap(r, 0);
    await saved();
    await settled();
    signal(false);
    await doing(() => r.current.handleReplaceBatter({ fromId: "a1", toId: "a5" }));
    let fail = () => undefined as void;
    net.gate = () => new Promise<void>((_, no) => (fail = () => no(new TypeError("Failed to fetch"))));
    signal(true);
    await waitFor(() => expect(sent.at(-1)).toEqual(["replaceBatter"]));
    const { currentBowlerId, strikerId, nonStrikerId, handleScore } = r.current;
    const scored = handleScore(currentBowlerId!, strikerId!, nonStrikerId!, { runsScored: 4 }, { hold: true });
    await settled();
    cleanup();
    net.gate = good.gate;
    fail();
    await scored;
    await waitFor(() => expect(waiting()).toEqual([]), { timeout: 5_000 });
    stop();
    expect(sent.at(-1)!.at(-1)).toBe("4");
    expect(onServer()).toEqual(["0", "4"]);
  });

  it("has the page opened next send it, where nothing else does", async () => {
    const r = await ready();
    signal(false);
    await tap(r, 4);
    cleanup();
    signal(true);
    const again = await open();
    await saved();
    await settled();
    expect(sent).toEqual([["4"]]);
    expect(onServer()).toEqual(["4"]);
    expect(total(again)).toBe(4);
  });

  it("opened a second time, sends it from there, and both show it once", async () => {
    const under = await ready();
    await tap(under, 4);
    const over = await open();
    expect(held()).toBeNull();
    await saved();
    await settled();
    expect(sent).toEqual([["4"]]);
    expect(total(over)).toBe(4);
    await tap(over, 1);
    await saved();
    expect(onServer()).toEqual(["4", "1"]);
    expect(notSaved()).toEqual([]);
  });

  it("closed again over the one it lay on, leaves its ball to that one", async () => {
    // In the app: what a closed page has not sent, others do.
    const stop = onQueueFree(() => void sendWaiting(phone));
    rememberScorer(M, ADMIN);
    const under = await ready();
    const top = renderHook(() => useScoring(M));
    await waitFor(() => expect(top.result.current.loading).toBe(false));
    await tap(top.result, 4);
    top.unmount();
    expect(held()).toBeNull();
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0), { timeout: 5_000 });
    await settled();
    stop();
    expect(onServer()).toEqual(["4"]);
    expect(total(under)).toBe(4);
    await tap(under, 1);
    await saved();
    expect(onServer()).toEqual(["4", "1"]);
  });

  it("is on the screen once when the app was killed meanwhile, and is sent then", async () => {
    const r = await ready();
    await tap(r, 4);
    const queue = localStorage.getItem(`cric_pending_actions_${M}`)!;
    // Killed: nothing is told that it closed, nothing goes out any more.
    net.down = true;
    cleanup();
    localStorage.setItem(`cric_pending_actions_${M}`, queue);
    const again = await open();
    expect(total(again)).toBe(4);
    signal(true);
    await saved();
    await settled();
    expect(onServer()).toEqual(["4"]);
    expect(total(again)).toBe(4);
  });
});

describe("on a slow line, the page closed with a ball on its way", () => {
  const takes = (ms: number) => () => new Promise<void>((done) => setTimeout(done, ms));
  /** In steps: the phone's own storage takes its time too. */
  const pass = async (ms: number) => {
    for (let i = 0; i < 20; i += 1) await wait(ms / 20);
  };

  // It read the score without that ball, and never heard that it was saved:
  // the next one was refused as if another phone had scored.
  it("and opened again at once, takes the next one, unless another phone has scored it", async () => {
    const r = await ready();
    stopTheClock();
    net.gate = takes(5_000);
    net.reading = takes(800);
    await tap(r, 2);
    cleanup();
    const { result: again } = renderHook(() => useScoring(M));
    await pass(6_000);
    expect(total(again)).toBe(2);
    await tap(again, 1);
    await pass(20_000);
    expect(notSaved()).toEqual([]);
    expect(onServer()).toEqual(["2", "1"]);
    expect(total(again)).toBe(3);

    const payload = { bowlerId: "b1", batsmanId: "a2", nonStrikerId: "a1", event: { runsScored: 4 } };
    await replayActions(server.client as ServerClient, M, [{ id: "by-the-other-scorer", type: "recordBall", payload }]);
    await tap(again, 4, { hold: false });
    await pass(20_000);
    expect(notSaved()).toEqual(["4"]);
    expect(onServer()).toEqual(["2", "1", "4"]);
    expect(total(again)).toBe(7);
  });

  // It waited for the answer first, and took balls on its old score meanwhile.
  it("leaves the one underneath to take the next one at once", async () => {
    const under = await ready();
    const top = renderHook(() => useScoring(M));
    await waitFor(() => expect(top.result.current.loading).toBe(false));
    stopTheClock();
    net.gate = takes(3_000);
    await tap(top.result, 2);
    top.unmount();
    await pass(400);
    expect(total(under)).toBe(2);
    await tap(under, 1);
    await pass(20_000);
    expect(notSaved()).toEqual([]);
    expect(onServer()).toEqual(["2", "1"]);
    expect(total(under)).toBe(3);
  });

  /** A ball that waits for its answer: every one does in a match with a most of balls an over. */
  const press = (r: Screen, runsScored: number) =>
    act(async () => void r.current.handleScore("b1", "a1", "a2", { runsScored }));

  // The one underneath heard last, and wrote it down as saved and not read
  // yet. It reads nothing there, so that stayed: opened from the phone's copy,
  // the match had the 4 twice.
  it("counts it once when both pages have sent it, also opened again without a signal", async () => {
    seed({ max_balls_per_over: 8 });
    const under = await ready();
    stopTheClock();
    const answers = [6_000, 300];
    net.gate = () => takes(answers.shift() ?? 0)();
    await press(under, 4);
    const { result: over } = renderHook(() => useScoring(M));
    await pass(3_000);
    expect(total(over)).toBe(4);
    await pass(10_000);
    cleanup();
    await signal(false);
    const { result: again } = renderHook(() => useScoring(M));
    await pass(1_000);
    expect(total(again)).toBe(4);
    expect(onServer()).toEqual(["4"]);
  });

  // The one underneath took it off the queue, and the one on top did without.
  it("has the page on top count it, though that one got no answer itself", async () => {
    seed({ max_balls_per_over: 8 });
    const under = await ready();
    stopTheClock();
    net.gate = takes(3_000);
    await press(under, 2);
    net.lose = 1;
    const { result: over } = renderHook(() => useScoring(M));
    await pass(5_000);
    await press(over, 1);
    await pass(10_000);
    expect(notSaved()).toEqual([]);
    expect(onServer()).toEqual(["2", "1"]);
    expect(total(over)).toBe(3);
  });

  // Not in the queue as a ball is: only the page that had sent it knew.
  it.each<[string, boolean, boolean]>([
    ["closed, opened again", true, true],
    ["another page over it", false, true],
    ["closed, opened again, and no answer", true, false],
  ])("shows the innings ended: %s", async (_how, closes, answered) => {
    const before = await ready();
    await tap(before, 1);
    await saved();
    await settled();
    stopTheClock();
    net.gate = async () => {
      net.gate = good.gate;
      await takes(3_000)();
      if (!answered) throw new TypeError("Failed to fetch");
    };
    await act(async () => void before.current.handleEndInnings());
    if (closes) cleanup();
    const { result: now } = renderHook(() => useScoring(M));
    await pass(10_000);
    expect(innings().map((i) => i.is_completed)).toEqual([true, false]);
    expect(now.current.match!.current_innings).toBe(2);
  });

  // The closed page queued it, where the open one did not look. Missing there,
  // the ball was entered once more, and both counted.
  it("sends a ball that still waited for its turn when the page closed", async () => {
    seed({ max_balls_per_over: 8 });
    const before = await ready();
    stopTheClock();
    net.gate = takes(1_000);
    for (const [on, off] of [["a2", "a1"], ["a1", "a2"]]) {
      await act(async () => void before.current.handleConfirmBatsmen(on!, off!));
      await pass(200);
    }
    await press(before, 4);
    // After two answers the score is read, and the ball waits for that too.
    const reads = [9_000];
    net.reading = () => takes(reads.shift() ?? 0)();
    await pass(3_000);
    cleanup();
    const { result: now } = renderHook(() => useScoring(M));
    await pass(20_000);
    expect(onServer()).toEqual(["4"]);
    expect(total(now)).toBe(4);
  });

  // The answer to its first read was from before that ball, and took the note
  // of it away.
  it("keeps such a ball though the page opened since was reading the score", async () => {
    seed({ max_balls_per_over: 8 });
    const before = await ready();
    stopTheClock();
    const answers = [3_000];
    net.gate = () => takes(answers.shift() ?? 100)();
    await act(async () => void before.current.handleConfirmBatsmen("a2", "a1"));
    await act(async () => void before.current.handleScore("b1", "a2", "a1", { runsScored: 4 }));
    await pass(1_000);
    cleanup();
    net.answering = takes(2_000);
    const { result: now } = renderHook(() => useScoring(M));
    await pass(20_000);
    expect(onServer()).toEqual(["4"]);
    expect(total(now)).toBe(4);
  });

  // The other one had counted it and scored on. The copy this one came back
  // with holds the ball, and it was noted as saved and not read once more.
  it("counts it once when the page underneath is answered after the other has closed", async () => {
    seed({ max_balls_per_over: 8 });
    const under = await ready();
    stopTheClock();
    const answers = [6_000, 300];
    net.gate = () => takes(answers.shift() ?? 0)();
    await press(under, 4);
    const over = renderHook(() => useScoring(M));
    await pass(2_000);
    await press(over.result, 1);
    await pass(1_000);
    expect(total(over.result)).toBe(5);
    net.reading = takes(9_000);
    over.unmount();
    await pass(4_000);
    cleanup();
    await signal(false);
    const { result: again } = renderHook(() => useScoring(M));
    await pass(1_000);
    expect(total(again)).toBe(5);
    expect(onServer()).toEqual(["4", "1"]);
  });

  // The answer to the first ball was all that page heard, and the one open by
  // then had read the second too. It went back to the first, and what was
  // tapped there was refused as if another phone had scored.
  it("does not go back to an answer from before the score it has read", async () => {
    const before = await ready();
    stopTheClock();
    const site = fetch;
    vi.stubGlobal("fetch", async (...asked: Parameters<typeof fetch>) => {
      const n = sent.length;
      const out = await site(...asked);
      if (n > 1) return out;
      await takes(n === 0 ? 2_000 : 12_000)();
      if (n === 1) throw new TypeError("Failed to fetch");
      return out;
    });
    await tap(before, 1);
    await tap(before, 2);
    cleanup();
    const { result: now } = renderHook(() => useScoring(M));
    await pass(8_000);
    expect(total(now)).toBe(3);
    net.gate = takes(5_000);
    await tap(now, 1);
    await pass(8_000);
    expect(total(now)).toBe(4);
    await tap(now, 2);
    await pass(20_000);
    expect(notSaved()).toEqual([]);
    expect(onServer()).toEqual(["1", "2", "1", "2"]);
  });

  // It was taken to be in the queue, where a full phone had no room for it.
  it.each([["closed", true], ["covered", false]])("says so when the phone could not keep it and no answer comes: page %s", async (_how, closes) => {
    seed({ max_balls_per_over: 8 });
    const r = await ready();
    stopTheClock();
    const real = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith("cric_pending_actions_") && value.length > 2) throw new DOMException("full", "QuotaExceededError");
      real.call(this, key, value);
    });
    net.gate = async () => {
      await takes(2_000)();
      throw new TypeError("Failed to fetch");
    };
    await press(r, 4);
    if (closes) cleanup();
    renderHook(() => useScoring(M));
    await pass(5_000);
    full.mockRestore();
    expect(onServer()).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Not saved: this phone's storage/));
  });
});
