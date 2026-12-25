/**
 * The last batter bats on alone, on the scoring screen: the real hook, its
 * queue sent through the real replay dispatch to the real engine. With a
 * signal, without one, and in offline mode (the phone's own engine counts,
 * once something waits that cannot be predicted). Only the network is made up.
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
      return read(...a);
    };
  return {
    getScoringState: online(getScoringState),
    getTeamPlayers: online(getTeamPlayers),
    getMatch: online(getMatch),
  };
});

import { toast } from "sonner";
import { replayActions } from "~/app/api/scoring/replay/dispatch";
import type { BallEvent } from "~/app/matches/types";
import { ADMIN, syntheticTables } from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import type { InningsRow, MatchesRow } from "~/lib/firebase/types";
import { noteSentElsewhere, rememberScorer } from "~/lib/offline-match-cache";
import { getDeadLetterActions, getPendingActions } from "~/lib/offline-queue";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { wicketsOfInnings } from "./innings-notice";
import { useScoring } from "./useScoring";

// The replay route takes no other ids.
const M = "1523c4af-11e9-40bb-90f3-c8bf28db670d";
type Screen = { current: ReturnType<typeof useScoring> };
let side: Stage2Side;
const net = { down: false };
const asked = { batter: vi.fn(), bowler: vi.fn() };

/** Alpha (a1 to a11) bat first against Bravo (b1 to b11). */
function seed(match: Partial<MatchesRow>) {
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
  net.down = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => !net.down);
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { matchId, actions } = JSON.parse(String(init.body)) as ReplayBatch;
    if (net.down) throw new TypeError("Failed to fetch");
    const out = await replayActions(server.client as ServerClient, matchId, actions);
    return Response.json({ v: 1, ...out });
  });
});

async function open(): Promise<Screen> {
  rememberScorer(M, ADMIN);
  const { result } = renderHook(() =>
    useScoring(M, { onNeedsBatsman: asked.batter, onNeedsBowler: asked.bowler }),
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}
async function doing<T>(work: () => Promise<T> | T): Promise<T> {
  let out!: T;
  await act(async () => void (out = await work()));
  return out;
}
const settled = () => doing(() => new Promise((done) => setTimeout(done, 50)));
const signal = (on: boolean) =>
  act(() => {
    net.down = !on;
    window.dispatchEvent(new Event(on ? "online" : "offline"));
  });
const bat = (r: Screen, a: string, b: string) => doing(() => r.current.handleConfirmBatsmen(a, b));
const bowl = (r: Screen, id: string) => doing(() => r.current.handleConfirmBowler(id));
async function tap(r: Screen, runsScored: number, event: Partial<BallEvent> = {}) {
  const { currentBowlerId, strikerId, nonStrikerId, handleScore } = r.current;
  const res = await doing(() =>
    handleScore(currentBowlerId!, strikerId!, nonStrikerId, { runsScored, ...event }),
  );
  expect(res.error).toBeNull();
}
const out = (r: Screen, dismissedPlayerId = r.current.strikerId) =>
  tap(r, 0, { isWicket: true, dismissalType: "run_out", dismissedPlayerId });

const shown = (r: Screen) => {
  const { match, strikerId, nonStrikerId, batsAlone } = r.current;
  const inn = match!.innings!.find((i) => i.innings_number === match!.current_innings)!;
  return [`${inn.total_runs}/${inn.total_wickets}`, strikerId, nonStrikerId, batsAlone];
};
/** Who is out on the screen's card, how, and with what. */
const gone = (r: Screen) =>
  (r.current.match!.innings![0]!.batting_performances ?? [])
    .filter((b) => b.is_out)
    .map((b) => `${b.user_id} ${b.dismissal_type} ${b.runs_scored} (${b.balls_faced})`)
    .sort();
const stored = () => side.ds.all("innings")[0] as unknown as InningsRow;
const rule = () => (side.ds.all("matches")[0] as unknown as MatchesRow).last_man_stands;

/** a1 and a2 in and b1 bowling, all of it saved; then the signal, or the prediction, goes. */
async function ready(line: string, match: Partial<MatchesRow>) {
  seed(match);
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
  await settled();
  if (line !== "with a signal") signal(false);
  // Runs to the fielding side are the server's to work out: offline mode.
  if (line === "in offline mode") {
    await doing(() => r.current.handleAwardPenalty({ teamId: "TB", runs: 5, type: "penalty", reason: "" }));
  }
  vi.clearAllMocks();
  return r;
}

/** All of it saved, the server has what the screen showed. */
async function same(r: Screen) {
  const before = shown(r);
  signal(true);
  await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
  await settled();
  expect(getDeadLetterActions(M)).toEqual([]);
  expect(shown(r)).toEqual(before);
  expect(toast.error).not.toHaveBeenCalled();
}

afterEach(() => cleanup());

describe.each(["with a signal", "without a signal", "in offline mode"])("the last batter, %s", (line) => {
  it("bats on alone unasked, by the rule, until they are out too", async () => {
    const r = await ready(line, { last_man_stands: true, wickets_per_innings: 1 });
    await tap(r, 1);
    await out(r, "a1");
    expect(shown(r)).toEqual(["1/1", "a2", null, true]);
    expect(asked.batter).not.toHaveBeenCalled();
    // After one run, and after the over, they face again.
    await tap(r, 1);
    for (const runs of [3, 0, 1]) await tap(r, runs);
    expect(shown(r)).toEqual(["6/1", "a2", null, true]);
    expect(asked.bowler).toHaveBeenCalledTimes(1);
    expect(asked.batter).not.toHaveBeenCalled();
    await same(r);
    if (line !== "with a signal") signal(false);
    await bowl(r, "b2");
    await out(r);
    expect(asked.batter).not.toHaveBeenCalledWith({ inningsBreak: false });
    if (line !== "with a signal") {
      expect(shown(r).slice(0, 1)).toEqual(["6/2"]);
      signal(true);
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      await settled();
    }
    expect(r.current.match!.current_innings).toBe(2);
    expect(stored()).toMatchObject({ is_completed: true, total_runs: 6, total_wickets: 2, lone_batter_id: "a2" });
  });

  it("bats on alone when the scorer says so, and the match is played so from then on", async () => {
    const r = await ready(line, {});
    await tap(r, 2);
    await out(r);
    expect(shown(r)).toEqual(["2/1", null, "a2", false]);
    expect(asked.batter).toHaveBeenCalledTimes(1);
    expect(await doing(() => r.current.handleBatsAlone("a2"))).toMatchObject({ error: null });
    expect(shown(r)).toEqual(["2/1", "a2", null, true]);
    expect(r.current.match!.last_man_stands).toBe(true);
    await tap(r, 1);
    expect(shown(r)).toEqual(["3/1", "a2", null, true]);
    expect(asked.batter).toHaveBeenCalledTimes(1);
    await same(r);
    expect(rule()).toBe(true);
  });

  it("takes back a ball bowled to them, and restores it", async () => {
    const r = await ready(line, { last_man_stands: true, wickets_per_innings: 1 });
    await out(r);
    await tap(r, 3);
    expect(shown(r)).toEqual(["3/1", "a2", null, true]);
    await doing(() => r.current.handleUndo());
    expect(shown(r)).toEqual(["0/1", "a2", null, true]);
    await doing(() => r.current.handleRedo());
    expect(shown(r)).toEqual(["3/1", "a2", null, true]);
    await doing(() => r.current.handleUndo());
    // The last wicket: both are in again, and it can be put back too.
    await doing(() => r.current.handleUndo());
    expect(shown(r)).toEqual(["0/0", "a1", "a2", false]);
    await doing(() => r.current.handleRedo());
    expect(shown(r)).toEqual(["0/1", "a2", null, true]);
    await same(r);
  });

  it("has a partner again once somebody comes late", async () => {
    const r = await ready(line, { last_man_stands: true, wickets_per_innings: 1 });
    await out(r);
    await tap(r, 1);
    expect((await bat(r, "a2", "a5")).error).toBeNull();
    expect(shown(r)).toEqual(["1/1", "a2", "a5", false]);
    await tap(r, 1);
    expect(shown(r)).toEqual(["2/1", "a5", "a2", false]);
    await same(r);
  });

  it("is asked for somebody else when they retire hurt", async () => {
    const r = await ready(line, { last_man_stands: true, wickets_per_innings: 1 });
    await out(r);
    const res = await doing(() => r.current.handleRetireBatter({ playerId: "a2", type: "retired_hurt" }));
    expect(res.error).toBeNull();
    expect(shown(r)).toEqual(["0/1", null, null, false]);
    expect((await doing(() => r.current.handleBatsAlone("a7"))).error).toBeNull();
    expect(shown(r)).toEqual(["0/1", "a7", null, true]);
    await same(r);
  });

  it.each(["bowled", "retired out"])("ends the innings when they are %s: nobody else is asked for", async (how) => {
    const r = await ready(line, { last_man_stands: true, wickets_per_innings: 1 });
    await out(r);
    await tap(r, 1);
    vi.clearAllMocks();
    const go = async () => {
      if (how === "bowled") return out(r);
      const res = await doing(() => r.current.handleRetireBatter({ playerId: "a2", type: "retired_out" }));
      expect(res.error).toBeNull();
    };
    await go();
    expect(asked.batter).not.toHaveBeenCalledWith({ inningsBreak: false });
    if (line !== "with a signal") {
      const over = () => {
        const inn = r.current.match!.innings![0]!;
        return [inn.is_completed || wicketsOfInnings(r.current.match!, inn).allOut, wicketsOfInnings(r.current.match!, inn).inHand];
      };
      expect(shown(r)).toEqual(["1/2", null, null, false]);
      expect(over()).toEqual([true, 0]);
      // Taken back, they are in as before.
      await doing(() => r.current.handleUndo());
      expect(shown(r)).toEqual(["1/1", "a2", null, true]);
      expect(over()).toEqual([false, 1]);
      await go();
      expect(over()).toEqual([true, 0]);
      expect(asked.batter).not.toHaveBeenCalledWith({ inningsBreak: false });
      // The scorer ends it here, and the other side bats.
      expect((await doing(() => r.current.handleEndInnings())).error).toBeNull();
      await bat(r, "b1", "b2");
      await bowl(r, "a1");
      await tap(r, 2);
      signal(true);
    }
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await settled();
    expect(getDeadLetterActions(M)).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(r.current.match!.current_innings).toBe(2);
    expect(stored()).toMatchObject({ is_completed: true, total_runs: 1, total_wickets: 2, lone_batter_id: "a2" });
  });

  it("can have been somebody else", async () => {
    const r = await ready(line, { last_man_stands: true, wickets_per_innings: 1 });
    await out(r);
    await tap(r, 1);
    const res = await doing(() => r.current.handleReplaceBatter({ fromId: "a2", toId: "a9" }));
    expect(res.error).toBeNull();
    expect(shown(r)).toEqual(["1/1", "a9", null, true]);
    await tap(r, 1);
    expect(shown(r)).toEqual(["2/1", "a9", null, true]);
    await same(r);
  });
});

describe("the last batter, on alone", () => {
  it("still is when the page is opened again without a signal", async () => {
    const first = await ready("without a signal", { last_man_stands: true, wickets_per_innings: 1 });
    await out(first);
    await tap(first, 1);
    cleanup();
    const r = await open();
    expect(shown(r)).toEqual(["1/1", "a2", null, true]);
    await tap(r, 1);
    expect(shown(r)).toEqual(["2/1", "a2", null, true]);
    await same(r);
  });

  it("is counted on what shows when the app sent on while its page was closed", async () => {
    await ready("without a signal", { last_man_stands: true, wickets_per_innings: 1 });
    cleanup();
    // The server's score as kept here is from before that: not one to count on.
    noteSentElsewhere(M);
    const r = await open();
    await doing(() => r.current.handleAwardPenalty({ teamId: "TA", runs: 5, type: "bonus", reason: "" }));
    expect(shown(r)).toEqual(["5/0", "a1", "a2", false]);
    await out(r);
    await doing(() => r.current.handleReplaceBatter({ fromId: "a2", toId: "a9" }));
    expect(shown(r)).toEqual(["5/1", "a9", null, true]);
    await doing(() => r.current.handleRetireBatter({ playerId: "a9", type: "retired_out" }));
    expect(shown(r)).toEqual(["5/2", null, null, false]);
    expect(gone(r)).toEqual(["a1 run_out 0 (1)", "a9 retired_out 0 (0)"]);
    expect(wicketsOfInnings(r.current.match!, r.current.match!.innings![0]!).allOut).toBe(true);
  });

  it("was not the match's rule when the pick was taken back, with the page opened again too", async () => {
    const first = await ready("in offline mode", { wickets_per_innings: 2 });
    await out(first);
    await doing(() => first.current.handleBatsAlone("a2"));
    await doing(() => first.current.handleUndo());
    cleanup();
    const r = await open();
    await bat(r, "a3", "a2");
    await out(r);
    // The last wicket, as for the server: it never heard of the pick.
    expect(shown(r)).toEqual(["0/2", null, "a2", false]);
    signal(true);
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(stored()).toMatchObject({ is_completed: true, total_wickets: 2 });
    expect(rule()).toBeFalsy();
  });

  it("is not there in a super over, the match's third innings: that is over at two wickets", async () => {
    seed({ last_man_stands: true, current_innings: 3 });
    const r = await open();
    expect((await doing(() => r.current.handleBatsAlone("a2"))).error).toBe("Choose both batters");
    expect(getPendingActions(M)).toEqual([]);
  });
});

describe.each(["without a signal", "in offline mode"])("%s, the app killed and opened again", (line) => {
  afterEach(cleanup);

  it("still knows who is out, by a ball and retired, and with what", async () => {
    let r = await ready(line, {});
    await tap(r, 2);
    await tap(r, 0, { isWicket: true, dismissalType: "bowled" });
    await bat(r, "a3", "a2");
    await tap(r, 4);
    expect((await doing(() => r.current.handleRetireBatter({ playerId: "a3", type: "retired_out" }))).error).toBeNull();
    const out = ["a1 bowled 2 (2)", "a3 retired_out 4 (1)"];
    expect(gone(r)).toEqual(out);
    cleanup();
    r = await open();
    expect(shown(r)).toEqual(["6/2", null, "a2", false]);
    expect(gone(r)).toEqual(out);
    // Taken back, they are in.
    await doing(() => r.current.handleUndo());
    expect([shown(r)[1], gone(r)]).toEqual(["a3", out.slice(0, 1)]);
  });
});
