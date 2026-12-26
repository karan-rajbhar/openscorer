/**
 * Who bats and who bowls, on a phone that scored without a signal or on a
 * weak one: the real screen hook, its queue sent through the real replay
 * dispatch to the real engine, and the real reads. Only the network is made up.
 */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
/** Why the server puts nobody in a squad; null: it does. */
const squads: { refuse: string | null } = { refuse: null };
vi.mock("~/app/teams/actions", async (real) => {
  const actions = await real<typeof import("~/app/teams/actions")>();
  return {
    ...actions,
    addSquadPlayerQueued: async (...a: Parameters<typeof actions.addSquadPlayerQueued>) =>
      squads.refuse ? { error: squads.refuse, refused: true } : actions.addSquadPlayerQueued(...a),
  };
});
vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock("../../queries", async (real) => {
  const { getScoringState, getTeamPlayers, getMatch } =
    await real<typeof import("../../queries")>();
  const online =
    <A extends unknown[], R>(read: (...a: A) => Promise<R>) =>
    async (...a: A) => {
      if (!navigator.onLine || !net.reads) throw new TypeError("Failed to fetch");
      return read(...a);
    };
  return {
    getScoringState: async (...a: Parameters<typeof getScoringState>) => {
      await net.state();
      return online(getScoringState)(...a);
    },
    getTeamPlayers: async (...a: Parameters<typeof getTeamPlayers>) => {
      await net.squads();
      return online(getTeamPlayers)(...a);
    },
    getMatch: async (...a: Parameters<typeof getMatch>) => {
      const read = await online(getMatch)(...a);
      // The server reads it for itself, with options.
      if (!a[1]) await net.match();
      return read;
    },
  };
});

import { toast } from "sonner";
import { replayActions } from "~/app/api/scoring/replay/dispatch";
import { ADMIN, syntheticTables } from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import type { OversRow } from "~/lib/firebase/scorecard";
import type { InningsRow } from "~/lib/firebase/types";
import { onCardFor } from "~/lib/match-players";
import type { CachedMatchData } from "~/lib/offline-match-cache";
import { getDeadLetterActions, getPendingActions } from "~/lib/offline-queue";
import { reportClientError } from "~/lib/report-error";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { useScoring } from "./useScoring";

// The replay route takes no other ids.
const M = "1523c4af-11e9-40bb-90f3-c8bf28db670d";
type Screen = { current: ReturnType<typeof useScoring> };
let side: Stage2Side;
/**
 * `answers`: how many more requests get one. `lost`: they are taken, and the
 * answer lost. `reads`: what is read gets one. `state`, `squads`: the score, a
 * squad comes after it. `match`: the match by itself, read before it, does.
 */
const good = { down: false, answers: Infinity, lost: false, reads: true, state: async () => {}, squads: async () => {}, match: async () => {} };
const net = { ...good };

const send = async (init: RequestInit) => {
  const { matchId, actions } = JSON.parse(String(init.body)) as ReplayBatch;
  const out = await replayActions(server.client as ServerClient, matchId, actions);
  return Response.json({ v: 1, ...out });
};

/** Alpha (a1 to a11) bat first against Bravo (b1 to b11). */
function seed(match: object = {}) {
  const tables = JSON.stringify(
    syntheticTables({ created_at: "2026-10-01T10:00:00.000Z", ...match }),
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
  squads.refuse = null;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => !net.down);
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (net.down || net.answers-- <= 0) throw new TypeError("Failed to fetch");
    const answer = await send(init);
    if (net.lost) throw new TypeError("Failed to fetch");
    return answer;
  });
});

async function open(options?: Parameters<typeof useScoring>[1]): Promise<Screen> {
  const { result } = renderHook(() => useScoring(M, options));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}
async function doing<T>(work: () => Promise<T>): Promise<T> {
  let out!: T;
  await act(async () => void (out = await work()));
  return out;
}
const settled = () => doing(() => new Promise((done) => setTimeout(done, 50)));
const bat = (r: Screen, a: string, b: string) =>
  doing(async () => (await r.current.handleConfirmBatsmen(a, b)).error);
const bowl = (r: Screen, id: string) =>
  doing(async () => (await r.current.handleConfirmBowler(id))?.error);
const add = (r: Screen, name: string, id: string) =>
  doing(() => r.current.handleAddPlayerInline("bowling", name, r.current.match, id));
/** The same ball, so many times: taken by the screen each time. */
async function balls(r: Screen, times: number, event: object) {
  for (let i = 0; i < times; i += 1) {
    const { currentBowlerId, strikerId, nonStrikerId, handleScore } = r.current;
    const said = await doing(() =>
      handleScore(currentBowlerId!, strikerId!, nonStrikerId!, event as never),
    );
    expect(said.error).toBeNull();
  }
}
const signal = (on: boolean) =>
  act(() => {
    net.down = !on;
    window.dispatchEvent(new Event(on ? "online" : "offline"));
  });
const saved = () => waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
async function signalBack(r: Screen) {
  signal(true);
  await doing(() => r.current.flushOfflineQueue());
  await saved();
  await settled();
}
/** What is sent from now on is taken, and answered, once this is called. */
function held() {
  let go!: () => void;
  const waits = new Promise<void>((done) => (go = done));
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    await waits;
    return send(init);
  });
  return go;
}
let others = 0;
/** What the other scorer enters is taken. */
async function byTheOther(type: string, payload: object) {
  const id = `by-the-other-scorer-${(others += 1)}`;
  const said = await replayActions(server.client as ServerClient, M, [{ id, type, payload }] as never);
  expect(said.results[0]).toMatchObject({ status: "applied" });
}
const notSaved = () => getDeadLetterActions(M).map((d) => d.action.type);
const ballsStored = () =>
  (side.ds.all("innings") as unknown as InningsRow[]).map((i) => i.total_balls);

/** An over by Alpha, its last five balls without a signal; End innings on the phone. */
async function inningsEndedOnThePhone() {
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 1, { runsScored: 6 });
  await saved();
  signal(false);
  await balls(r, 5, { runsScored: 0 });
  await doing(() => r.current.handleEndInnings());
  return r;
}

/** Pax, one of "Your players", bowls an over without a signal, b2 the next. */
async function twoOvers() {
  const r = await open();
  await bat(r, "a1", "a2");
  signal(false);
  await add(r, "Pax", "pax");
  expect(await bowl(r, "pax")).toBeNull();
  await balls(r, 6, { runsScored: 1 });
  expect(await bowl(r, "b2")).toBeNull();
  await balls(r, 6, { runsScored: 1 });
  return r;
}

/** The scorer plays for Charlie, which somebody else leads; so does Pax, who has no account. */
async function seedWithPax() {
  seed({ overs_per_innings: 5 });
  await side.ds.insert("teams", [
    { id: "TC", name: "Charlie", created_by: "else", captain_id: "else" },
  ]);
  await side.ds.insert("users", [
    { id: "pax", full_name: "Pax", is_placeholder: true },
  ]);
  await side.ds.insert("team_players", [
    { id: "c1", team_id: "TC", user_id: "pax" },
    { id: "c2", team_id: "TC", user_id: ADMIN },
  ]);
}

it("a bowler of somebody else's team, added without a signal, is in the squad once there is one", async () => {
  await seedWithPax();
  const r = await twoOvers();
  await signalBack(r);
  expect(ballsStored()).toEqual([12]);
  expect(notSaved()).toEqual([]);
  expect(toast.error).not.toHaveBeenCalled();
  expect(r.current.bowlingTeamPlayers.map((p) => p.user_id)).toContain("pax");
  const his = side.ds.all("team_players").filter((p) => p.user_id === "pax");
  expect(his.map((p) => [p.team_id, p.guest ?? false])).toEqual([
    ["TC", false],
    ["TB", true],
  ]);
});

describe("a bowler added without a signal whom the server does not put in the squad", () => {
  beforeEach(async () => {
    await seedWithPax();
    squads.refuse = "This player cannot be added.";
  });

  it("has his balls saved, and those after, and bowls on", async () => {
    const r = await twoOvers();
    await signalBack(r);
    expect(ballsStored()).toEqual([12]);
    expect(notSaved()).toEqual(["addSquadPlayer"]);
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      [
        expect.stringMatching(
          /^Pax plays on in this match, but could not be added to the squad: This player cannot be added/,
        ),
      ],
    ]);
    // In no squad, and on the card by his name.
    const { match, bowlingTeamPlayers } = r.current;
    expect(bowlingTeamPlayers.map((p) => p.user_id)).not.toContain("pax");
    expect(onCardFor(match!, "TB")).toContain("pax");
    expect(
      match!.innings![0]!.bowling_performances!.map((b) => b.user?.full_name),
    ).toEqual(["Pax", "Player B2"]);
    expect(await bowl(r, "pax")).toBeNull();
    await balls(r, 1, { runsScored: 4 });
    await saved();
    expect(ballsStored()).toEqual([13]);
  });

  it("stays on the screen with his balls while they are on their way", async () => {
    const r = await twoOvers();
    // The answer that refuses him comes, the next one does not.
    net.answers = 1;
    signal(true);
    await waitFor(() => expect(notSaved()).toEqual(["addSquadPlayer"]));
    await settled();
    expect(getPendingActions(M).length).toBeGreaterThan(12);
    expect(ballsStored()).toEqual([0]);
    expect(r.current.match!.innings![0]!.total_balls).toBe(12);
    expect(r.current.currentBowlerId).toBeNull();
    net.answers = Infinity;
    await signalBack(r);
    expect(ballsStored()).toEqual([12]);
  });

  it("has them saved in an innings the phone opened itself too", async () => {
    await side.ds.update("matches", M, { overs_per_innings: 1 });
    const r = await inningsEndedOnThePhone();
    await bat(r, "b1", "b2");
    await add(r, "Pax", "pax");
    expect(await bowl(r, "pax")).toBeNull();
    await balls(r, 4, { runsScored: 1 });
    await signalBack(r);
    expect(ballsStored()).toEqual([6, 4]);
    expect(notSaved()).toEqual(["addSquadPlayer"]);
  });
});

it("Undo of the bowler picked in an innings the phone opened leaves nobody bowling", async () => {
  seed({ overs_per_innings: 1 });
  const r = await inningsEndedOnThePhone();
  await bat(r, "b3", "b2");
  await bowl(r, "a11");
  // It was b1, not b3, who opened.
  await doing(() => r.current.handleUndo());
  await doing(() => r.current.handleUndo());
  await bat(r, "b1", "b2");
  expect(r.current.currentBowlerId).toBeNull();
  expect(await bowl(r, "a11")).toBeNull();
  await balls(r, 4, { runsScored: 1 });
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([6, 4]);
});

describe("one of the batting side who helps out in the field can still bat", () => {
  beforeEach(() => seed({ overs_per_innings: 5 }));

  it("tapped as the bowler by mistake, and changed before a ball", async () => {
    await side.ds.insert("team_players", [
      { id: "x", team_id: "TB", user_id: "a9" },
    ]);
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "a9");
    await bowl(r, "b1");
    await balls(r, 1, {
      isWicket: true,
      dismissalType: "bowled",
      dismissedPlayerId: "a1",
    });
    expect(await bat(r, "a9", "a2")).toBeNull();
    await saved();
    expect(notSaved()).toEqual([]);
  });

  it("with a catch, also once the page is opened again", async () => {
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await add(r, "Player A9", "a9");
    await balls(r, 1, {
      isWicket: true,
      dismissalType: "caught",
      fielderId: "a9",
      dismissedPlayerId: "a1",
    });
    await saved();
    const again = await open();
    expect(await bat(again, "a9", "a2")).toBeNull();
    await saved();
    expect(notSaved()).toEqual([]);
  });
});

/** The innings on the screen, its first batter and its first bowler. */
const lists = ({ current: { match, battingTeamPlayers, bowlingTeamPlayers } }: Screen) =>
  [match?.current_innings, battingTeamPlayers[0]?.user_id, bowlingTeamPlayers[0]?.user_id];

describe("an innings opened on the phone, while only some of the one before is sent", () => {
  /** Two overs by Alpha, End innings and a two by Bravo, all but the first ball without a signal. */
  async function intoTheNextInnings() {
    seed({ overs_per_innings: 2 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 1, { runsScored: 6 });
    await saved();
    signal(false);
    await balls(r, 5, { runsScored: 0 });
    await bowl(r, "b2");
    await balls(r, 6, { runsScored: 0 });
    await doing(() => r.current.handleEndInnings());
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await balls(r, 1, { runsScored: 2 });
    return r;
  }
  const shown = (r: Screen) => {
    const { match, strikerId, nonStrikerId, currentBowlerId } = r.current;
    const inn = match?.innings?.find((i) => i.innings_number === match.current_innings);
    return [...lists(r), inn?.total_runs, inn?.total_balls, strikerId, nonStrikerId, currentBowlerId];
  };
  const IN_PLAY = [2, "b1", "a1", 2, 1, "b1", "b2", "a11"];
  /** Ten go with a request; the next request gets no answer. */
  async function tenSent(stored = [10]) {
    net.answers = 1;
    signal(true);
    await waitFor(() => expect(getPendingActions(M).length).toBeLessThan(10));
    await settled();
    expect(ballsStored()).toEqual(stored);
  }
  async function scoredOn(r: Screen) {
    await balls(r, 2, { runsScored: 1 });
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([12, 3]);
  }

  it("stays on the screen, and what is scored there is saved", async () => {
    const r = await intoTheNextInnings();
    expect(shown(r)).toEqual(IN_PLAY);
    await tenSent();
    expect(shown(r)).toEqual(IN_PLAY);
    await scoredOn(r);
  });

  it("keeps the others when its last ball is undone", async () => {
    seed({ overs_per_innings: 5 });
    const r = await inningsEndedOnThePhone();
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await balls(r, 4, { runsScored: 1 });
    await tenSent([6, 2]);
    await doing(() => r.current.handleUndo());
    expect(shown(r)).toEqual([2, "b1", "a1", 3, 3, "b2", "b1", "a11"]);
  });

  it("is there when the page is opened again", async () => {
    await intoTheNextInnings();
    cleanup();
    net.answers = 0;
    signal(true);
    const r = await open();
    expect(shown(r)).toEqual(IN_PLAY);
    await tenSent();
    expect(shown(r)).toEqual(IN_PLAY);
    await scoredOn(r);
  });
});

it("the squads do not come: a ball is on the screen at once, and the next one is sent", async () => {
  seed({ overs_per_innings: 5 });
  const before = await open();
  await bat(before, "a1", "a2");
  await bowl(before, "b1");
  await balls(before, 1, { runsScored: 1 });
  await saved();
  cleanup();
  net.squads = async () => {
    throw new TypeError("Failed to fetch");
  };
  const r = await open();
  net.squads = () => new Promise(() => {});
  await balls(r, 1, { runsScored: 4 });
  await settled();
  expect(r.current.match!.innings![0]!.total_runs).toBe(5);
  await balls(r, 1, { runsScored: 4 });
  await saved();
  expect(ballsStored()).toEqual([3]);
});

it("End innings is saved, and no read after it gets an answer: the next innings opens all the same", async () => {
  seed({ overs_per_innings: 5 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 1, { runsScored: 6 });
  await saved();
  await settled();
  net.reads = false;
  await doing(() => r.current.handleEndInnings());
  expect(lists(r)).toEqual([2, "b1", "a1"]);
  expect(toast.info).toHaveBeenLastCalledWith("Innings break: choose the openers and the bowler for the next innings.");
  await bat(r, "b1", "b2");
  await bowl(r, "a11");
  await balls(r, 1, { runsScored: 1 });
  net.reads = true;
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([1, 1]);
});

describe("the two squads are the right way round", () => {
  it("when the other scorer has the same side follow on meanwhile", async () => {
    seed({ overs_per_innings: 1, innings_per_side: 2, days: 1 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 12, { runsScored: 6, extras: 1, extraType: "no_ball" });
    await balls(r, 6, { runsScored: 0 });
    await saved();
    await waitFor(() => expect(r.current.match?.current_innings).toBe(2));
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await balls(r, 1, { runsScored: 0 });
    await saved();
    signal(false);
    await balls(r, 5, { runsScored: 0 });
    await doing(() => r.current.handleEndInnings());
    // Saved, but the answer is lost.
    let lost = false;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const answer = await send(init);
      if (lost) return answer;
      lost = true;
      await byTheOther("setFollowOn", { enforce: true });
      throw new TypeError("Failed to fetch");
    });
    signal(true);
    await settled();
    await signalBack(r);
    expect(r.current.match?.innings?.find((i) => i.innings_number === 3)?.team_id).toBe("TB");
    expect(lists(r)).toEqual([3, "b1", "a1"]);
  });
});

describe("a correction", () => {
  beforeEach(() => seed({ overs_per_innings: 5 }));
  const asked = vi.fn();

  /** b1 bowls to a1 and a2: these runs, saved. */
  async function bowled(...runs: number[]) {
    const r = await open({ onNeedsBatsman: asked });
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    for (const runsScored of runs) await balls(r, 1, { runsScored });
    await saved();
    await settled();
    return r;
  }
  const idOf = (r: Screen, ball: number) => r.current.rawDeliveries[ball - 1]!.id;
  const correct = (r: Screen, ballId: string, event: object) =>
    doing(() =>
      r.current.handleUpdateBall({
        ballId,
        runsScored: 0,
        extras: 0,
        extraType: null,
        isWicket: false,
        dismissalType: null,
        ...event,
      }),
    );
  const atTheCrease = ({ current: { strikerId, nonStrikerId } }: Screen) => [strikerId, nonStrikerId];
  const total = (r: Screen) => r.current.match!.innings![0]!.total_runs;
  const stored = () => {
    const [inn] = side.ds.all("innings") as unknown as InningsRow[];
    const runs = Object.fromEntries(inn!.batting!.map((b) => [b.user_id, b.runs_scored]));
    return [inn!.total_balls, inn!.total_runs, runs];
  };

  /** The most balls in an over, wides and no-balls included: a match setting. */
  const LIMITS = [null, 8];
  it.each(LIMITS)("of who crossed, without a signal: the other one faces, and is given what comes next (limit %s)", async (limit) => {
    seed({ overs_per_innings: 5, max_balls_per_over: limit });
    const r = await bowled(0);
    signal(false);
    expect(await correct(r, idOf(r, 1), { runsScored: 1 })).toMatchObject({ error: null, queued: true });
    expect(total(r)).toBe(1);
    expect(atTheCrease(r)).toEqual(["a2", "a1"]);
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([2, 5, { a1: 1, a2: 4 }]);
  });

  it.each(LIMITS)("to a wicket, without a signal: asks who comes in (limit %s)", async (limit) => {
    seed({ overs_per_innings: 5, max_balls_per_over: limit });
    const r = await bowled(0);
    signal(false);
    asked.mockClear();
    await correct(r, idOf(r, 1), {
      isWicket: true,
      dismissalType: "bowled",
      dismissedPlayerId: "a1",
    });
    expect(asked).toHaveBeenCalledTimes(1);
    expect(atTheCrease(r)).toEqual([null, "a2"]);
    expect(await bat(r, "a3", "a2")).toBeNull();
    await balls(r, 1, { runsScored: 2 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([2, 2, { a1: 0, a2: 0, a3: 2 }]);
  });

  it("whose new score is not read after it was saved: the other one faces all the same", async () => {
    const r = await bowled(0);
    net.reads = false;
    await correct(r, idOf(r, 1), { runsScored: 1 });
    await saved();
    await settled();
    expect(atTheCrease(r)).toEqual(["a2", "a1"]);
    await balls(r, 1, { runsScored: 4 });
    net.reads = true;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([2, 5, { a1: 1, a2: 4 }]);
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it.each<[string, (r: Screen) => Promise<unknown>, (string | null)[]]>([
    [
      "another batter for one who is in",
      (r) => doing(() => r.current.handleReplaceBatter({ fromId: "a1", toId: "a5" })),
      ["a2", "a5", "b2"],
    ],
    [
      "the over's last balls by another bowler",
      (r) => doing(() => r.current.handleReassignOverBowler("b3")),
      ["a2", "a1", "b3"],
    ],
  ])("the server works out is on the screen with its answer: %s", async (_what, change, now) => {
    const r = await bowled(0);
    await bowl(r, "b2");
    await balls(r, 1, { runsScored: 1 });
    await saved();
    await settled();
    // The signal goes once it is saved: nothing more is read.
    net.reads = false;
    await change(r);
    expect([...atTheCrease(r), r.current.currentBowlerId]).toEqual(now);
    signal(false);
    await balls(r, 2, { runsScored: 1 });
    net.reads = true;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()[0]).toBe(4);
  });

  it("of the over before, and the other scorer has scored since: that ball is shown too", async () => {
    const r = await bowled(1, 0, 0, 0, 0, 0);
    const first = idOf(r, 1);
    await bowl(r, "b2");
    await balls(r, 1, { runsScored: 0 });
    await saved();
    await settled();
    const { strikerId, nonStrikerId } = r.current;
    const at = { bowlerId: "b2", batsmanId: strikerId, nonStrikerId };
    await byTheOther("recordBall", { ...at, event: { runsScored: 4 } });
    await correct(r, first, { runsScored: 3 });
    await saved();
    await settled();
    expect(total(r)).toBe(7);
    expect(r.current.rawDeliveries.map((d) => d.runs_scored)).toEqual([0, 4]);
  });

  it("on its way does not hold the next ball up", async () => {
    const r = await bowled(0);
    const go = held();
    await correct(r, idOf(r, 1), { runsScored: 1 });
    expect(r.current.isProcessing).toBe(false);
    await balls(r, 1, { runsScored: 4 });
    expect(total(r)).toBe(5);
    go();
    await saved();
    expect(stored()).toEqual([2, 5, { a1: 1, a2: 4 }]);
  });

  it("waits, and both scorers enter the next ball: it counts once", async () => {
    const r = await bowled(0);
    signal(false);
    await correct(r, idOf(r, 1), { runsScored: 6 });
    await balls(r, 1, { runsScored: 4 });
    await byTheOther("recordBall", {
      bowlerId: "b1",
      batsmanId: "a1",
      nonStrikerId: "a2",
      event: { runsScored: 4 },
    });
    await signalBack(r);
    expect(notSaved()).toEqual(["recordBall"]);
    expect(stored()).toEqual([2, 10, { a1: 10, a2: 0 }]);
  });

  it.each(LIMITS)("waits, and Undo takes back the last ball (limit %s)", async (limit) => {
    seed({ overs_per_innings: 5, max_balls_per_over: limit });
    const r = await bowled(2, 4);
    signal(false);
    await correct(r, idOf(r, 1), { runsScored: 6 });
    expect(total(r)).toBe(10);
    await doing(() => r.current.handleUndo());
    expect(total(r)).toBe(6);
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([1, 6, { a1: 6, a2: 0 }]);
  });

  it("saved with the ball after it, is still there when that ball is undone", async () => {
    const r = await bowled(0);
    signal(false);
    await correct(r, idOf(r, 1), { runsScored: 2 });
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    signal(false);
    await doing(() => r.current.handleUndo());
    expect(total(r)).toBe(2);
    await balls(r, 1, { runsScored: 6 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([2, 8, { a1: 8, a2: 0 }]);
  });

  it("of who was at the other end is still there when the last ball is undone", async () => {
    const r = await bowled(0, 0);
    await doing(() => r.current.handleReplaceBatter({ fromId: "a2", toId: "a5" }));
    signal(false);
    await doing(() => r.current.handleUndo());
    expect(atTheCrease(r)).toEqual(["a1", "a5"]);
  });

  it("is still there when runs to the fielding side after it are undone", async () => {
    const r = await bowled(0);
    signal(false);
    await correct(r, idOf(r, 1), { runsScored: 1 });
    // The phone does not work these out: Undo rebuilds the score.
    await doing(() =>
      r.current.handleAwardPenalty({ teamId: "TB", type: "penalty", runs: 5, reason: "Time wasting" }),
    );
    await doing(() => r.current.handleUndo());
    expect(total(r)).toBe(1);
    expect(atTheCrease(r)).toEqual(["a2", "a1"]);
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([2, 5, { a1: 1, a2: 4 }]);
  });

  const WIDE = { runsScored: 0, extras: 1, extraType: "wide" };
  it.each([
    ["a dot was a wide", null, { runsScored: 0 }, WIDE, 2],
    ["a dot was a wide", 8, { runsScored: 0 }, WIDE, 2],
    ["a wide was a dot", null, WIDE, { runsScored: 0 }, 3],
    ["a wide was a dot", 8, WIDE, { runsScored: 0 }, 3],
  ])("and two more balls without a signal: %s (balls an over at most: %s)", async (_what, limit, was, is, now) => {
    seed({ overs_per_innings: 5, max_balls_per_over: limit });
    const r = await bowled();
    await balls(r, 1, was);
    await saved();
    await settled();
    signal(false);
    await correct(r, idOf(r, 1), is);
    await balls(r, 2, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([now]);
  });

  /**
   * Three overs and two balls, and the page opened again: it has two overs, so
   * what the first ball, a wide, becomes is for the server to work out.
   */
  async function wideOversAgo() {
    const before = await bowled();
    await balls(before, 1, WIDE);
    const wide = idOf(before, 1);
    await balls(before, 6, { runsScored: 0 });
    for (const [bowler, times] of [["b2", 6], ["b1", 6], ["b2", 2]] as const) {
      await bowl(before, bowler);
      await balls(before, times, { runsScored: 0 });
    }
    await saved();
    cleanup();
    const r = await open();
    await settled();
    return { r, toBall: () => correct(r, wide, { runsScored: 0 }) };
  }

  it("of a ball overs ago is on the screen with its answer", async () => {
    const { r, toBall } = await wideOversAgo();
    net.reads = false;
    await toBall();
    const [inn] = r.current.match!.innings!;
    expect([inn!.total_balls, inn!.total_runs]).toEqual([21, 0]);
  });

  it("of a ball overs ago, without a signal: what is scored on is taken", async () => {
    const { r, toBall } = await wideOversAgo();
    signal(false);
    await toBall();
    await balls(r, 2, { runsScored: 0 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([23]);
  });

  it("of a ball overs ago, saved before the rest: what is scored on is taken", async () => {
    const { r, toBall } = await wideOversAgo();
    signal(false);
    await toBall();
    await balls(r, 2, { runsScored: 0 });
    await balls(r, 9, WIDE);
    // Ten go, the correction with them; the others get no answer yet.
    net.answers = 1;
    signal(true);
    await waitFor(() => expect(getPendingActions(M).length).toBeLessThan(10));
    await settled();
    await balls(r, 1, { runsScored: 0 });
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([24]);
  });

  it.each([
    ["swapped them too: once", "swapBatters", null, { a1: 0, a2: 1 }],
    ["said it was a5, not a1: still swapped", "replaceBatter", { fromId: "a1", toId: "a5" }, { a2: 1, a5: 0 }],
  ])("of wrong ends, when the other scorer has %s", async (_what, type, payload, runs) => {
    const r = await bowled(1, 0);
    const swap = {
      inningsId: r.current.match!.innings![0]!.id,
      fromBallId: idOf(r, 1),
      toBallId: null,
      strikerId: "a1",
    };
    await byTheOther(type, payload ?? swap);
    await doing(() => r.current.handleSwapBatters(swap));
    await saved();
    await settled();
    expect(stored()).toEqual([2, 1, runs]);
    expect(atTheCrease(r)).toEqual([Object.keys(runs).find((id) => id !== "a2"), "a2"]);
  });

  it("of wrong ends three times without a signal, there and back and there: the third counts too", async () => {
    const r = await bowled(0, 0);
    const [first, inningsId] = [idOf(r, 1), r.current.match!.innings![0]!.id];
    signal(false);
    for (const strikerId of ["a1", "a2", "a1"]) {
      await doing(() => r.current.handleSwapBatters({ inningsId, fromBallId: first, toBallId: null, strikerId }));
    }
    expect(atTheCrease(r)).toEqual(["a2", "a1"]);
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([3, 4, { a1: 0, a2: 4 }]);
  });

  it("refused, takes nothing with it that stands without it", async () => {
    const r = await bowled(0, 0);
    signal(false);
    await doing(() =>
      r.current.handleSwapBatters({
        inningsId: r.current.match!.innings![0]!.id,
        fromBallId: idOf(r, 1),
        toBallId: idOf(r, 1),
        strikerId: "a1",
      }),
    );
    await balls(r, 1, { runsScored: 4 });
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const [first] = (JSON.parse(String(init.body)) as ReplayBatch).actions;
      if (first!.type !== "swapBatters") return send(init);
      const refused = { id: first!.id, status: "failed", code: "action_refused", error: "No" };
      return Response.json({ v: 1, results: [refused], delta: null });
    });
    await signalBack(r);
    expect(notSaved()).toEqual(["swapBatters"]);
    expect(stored()).toEqual([3, 4, { a1: 4, a2: 0 }]);
  });

  const penalty = (r: Screen) =>
    doing(() =>
      r.current.handleAwardPenalty({ teamId: "TB", type: "penalty", runs: 5, reason: "Time wasting" }),
    );
  it.each<[string, number | null, (r: Screen) => Promise<unknown>, unknown[]]>([
    ["runs to the fielding side", null, penalty, [0, "a1", "a2"]],
    [
      "another batter for one who is in",
      null,
      (r) => doing(() => r.current.handleReplaceBatter({ fromId: "a1", toId: "a5" })),
      [0, "a5", "a2"],
    ],
    ["a ball, eight an over at most", 8, (r) => balls(r, 1, { runsScored: 1 }), [1, "a1", "a2"]],
  ])("behind what the phone does not work out ahead shows all the same: %s", async (_what, limit, change, now) => {
    seed({ overs_per_innings: 5, max_balls_per_over: limit });
    const r = await bowled(1);
    signal(false);
    await change(r);
    await correct(r, idOf(r, 1), { runsScored: 0 });
    expect([total(r), ...atTheCrease(r)]).toEqual(now);
    expect(r.current.lastBalls[0]).toBe("0");
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()[1]).toBe(Number(now[0]) + 4);
    // Taken back, it is off the screen as well.
    expect(total(r)).toBe(Number(now[0]) + 4);
  });

  it("behind such a ball can end the over: another one bowls", async () => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await bowled(0, 0, 0, 0, 0, 0);
    await bowl(r, "b2");
    await balls(r, 1, WIDE);
    await balls(r, 4, { runsScored: 0 });
    await saved();
    signal(false);
    await balls(r, 1, { runsScored: 0 });
    await correct(r, idOf(r, 1), { runsScored: 0 });
    expect(r.current).toMatchObject({ currentBowlerId: null, lastOverBowlerIds: ["b2"] });
    await bowl(r, "b1");
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored().slice(0, 2)).toEqual([13, 4]);
  });

  const LATER = "This correction needs a connection. Try again when you have signal.";
  it("behind such a ball leaves a strike turned by hand", async () => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await bowled(0);
    signal(false);
    await balls(r, 1, { runsScored: 1 });
    await bat(r, "a1", "a2");
    await correct(r, idOf(r, 1), { runsScored: 2 });
    expect([total(r), ...atTheCrease(r)]).toEqual([3, "a1", "a2"]);
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([3, 7, { a1: 7, a2: 0 }]);
  });

  it("is not begun when the phone cannot tell who faces after it, and what is scored on is taken", async () => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await bowled();
    await balls(r, 1, WIDE);
    await balls(r, 4, { runsScored: 0 });
    await saved();
    await settled();
    const [wide, inningsId] = [idOf(r, 1), r.current.match!.innings![0]!.id];
    signal(false);
    await balls(r, 1, { runsScored: 0 });
    // It goes on into the ball that waits.
    const ends = { inningsId, fromBallId: wide, toBallId: null, strikerId: "a1" };
    expect(await doing(() => r.current.handleSwapBatters(ends))).toEqual({ error: LATER, queued: false });
    // The over would be full with it, and the strike is turned by hand.
    await bat(r, "a2", "a1");
    expect(await correct(r, wide, { runsScored: 0 })).toMatchObject({ error: LATER });
    await balls(r, 1, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([6, 5, { a1: 0, a2: 4 }]);
  });

  // They are in the innings' own log: the ball is not the last one there.
  it("behind runs to the batting side is not begun when another batter would face", async () => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await bowled(0, 2);
    signal(false);
    await doing(() =>
      r.current.handleAwardPenalty({ teamId: "TA", type: "penalty", runs: 5, reason: "Time wasting" }),
    );
    expect(await correct(r, idOf(r, 2), { runsScored: 1 })).toMatchObject({ error: LATER });
    expect(await correct(r, idOf(r, 2), { runsScored: 4 })).toMatchObject({ error: null });
    await balls(r, 1, { runsScored: 6 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([3, 15, { a1: 10, a2: 0 }]);
  });

  it("behind an Undo that is left over is not begun either", async () => {
    const r = await bowled(0);
    signal(false);
    await balls(r, 9, WIDE);
    await correct(r, idOf(r, 1), { runsScored: 2 });
    await doing(() => r.current.handleUndo());
    // Ten go, and nothing after them gets an answer.
    net.answers = 1;
    signal(true);
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(1));
    await settled();
    signal(false);
    expect(await correct(r, idOf(r, 2), { runsScored: 1 })).toMatchObject({ error: LATER });
    await balls(r, 1, { runsScored: 4 });
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([2, 14, { a1: 6, a2: 0 }]);
  });

  /** One over an innings: these runs by Alpha, Bravo's opening pair in, and these by them. */
  async function chase(first: number[], then: number[]) {
    seed({ overs_per_innings: 1 });
    const r = await bowled(...first);
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    for (const runsScored of then) await balls(r, 1, { runsScored });
    await saved();
    await settled();
    return r;
  }
  /** The innings in play on the screen: which, its balls and its runs. */
  const inPlay = ({ current: { match } }: Screen) => {
    const inn = match!.innings![match!.current_innings - 1]!;
    return [inn.innings_number, inn.total_balls, inn.total_runs];
  };
  const runsStored = () =>
    (side.ds.all("innings") as unknown as InningsRow[]).map((i) => i.total_runs);

  it("that takes a win back, without a signal: scoring goes on", async () => {
    const r = await chase([2, 0, 0, 0, 0, 0], [1]);
    signal(false);
    await balls(r, 1, { runsScored: 2 });
    await correct(r, idOf(r, 1), { runsScored: 0 });
    expect(inPlay(r)).toEqual([2, 2, 2]);
    await balls(r, 1, { runsScored: 0 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored(), runsStored()]).toEqual([[6, 3], [2, 2]]);
    expect(r.current.match!.status).toBe("live");
  });

  it.each([
    ["wins the match", () => chase([1, 0, 0, 0, 0, 0], [0]), { runsScored: 2 }, 1],
    [
      "ends the innings",
      async () => {
        seed({ overs_per_innings: 5, wickets_per_innings: 1 });
        return bowled(0);
      },
      { isWicket: true, dismissalType: "bowled", dismissedPlayerId: "a1" },
      0,
    ],
  ])("by mistake %s, without a signal: put right, and scoring goes on", async (_what, start, wrong, at) => {
    const r = await start();
    signal(false);
    await correct(r, idOf(r, 1), wrong);
    await correct(r, idOf(r, 1), { runsScored: 0 });
    await balls(r, 1, { runsScored: 1 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored()[at], runsStored()[at]]).toEqual([2, 1]);
  });

  it("once the innings' last ball waits: the chase is for the right total", async () => {
    seed({ overs_per_innings: 1 });
    const r = await bowled(0, 0, 0, 0, 0);
    signal(false);
    await balls(r, 1, { runsScored: 1 });
    await correct(r, idOf(r, 1), { runsScored: 4 });
    expect(inPlay(r)).toEqual([1, 6, 5]);
    await doing(() => r.current.handleEndInnings());
    expect(r.current.match!.innings![1]!.target_runs).toBe(6);
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await balls(r, 2, { runsScored: 2 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored(), runsStored()]).toEqual([[6, 2], [5, 4]]);
  });

  it.each(LIMITS)("once the next innings was opened here, on a line without answers: the chase is for the right total (limit %s)", async (limit) => {
    seed({ overs_per_innings: 5, max_balls_per_over: limit });
    const r = await bowled(1, 1, 1);
    const first = idOf(r, 1);
    net.answers = 0;
    await doing(() => r.current.handleEndInnings());
    const innings = () => r.current.match!.innings!.map((i) => [i.total_runs, i.target_runs ?? null]);
    expect(innings()).toEqual([[3, null], [0, 4]]);
    await correct(r, first, { runsScored: 7 });
    expect(innings()).toEqual([[9, null], [0, 10]]);
    await correct(r, first, { runsScored: 6 });
    expect(innings()).toEqual([[8, null], [0, 9]]);
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await balls(r, 1, { runsScored: 4 });
    // The old target: the innings is not over here.
    const { handleScore } = r.current;
    const more = await doing(() => handleScore("a11", "b1", "b2", { runsScored: 1 } as never));
    expect(more.error).toBeNull();
    expect(innings()).toEqual([[8, null], [5, 9]]);
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored(), runsStored()]).toEqual([[3, 2], [8, 5]]);
  });

  it("that leaves a ball to come in an innings that is over: it stays over, until Undo", async () => {
    seed({ overs_per_innings: 1 });
    const r = await bowled(0, 0, 0, 0, 0);
    signal(false);
    await balls(r, 1, { runsScored: 1 });
    await correct(r, idOf(r, 1), WIDE);
    // The next innings opened here, and taken back: as before.
    await doing(() => r.current.handleEndInnings());
    await doing(() => r.current.handleUndo());
    expect(inPlay(r)).toEqual([1, 5, 2]);
    expect(r.current.match!.innings![0]!.is_completed).toBe(true);
    const { handleScore } = r.current;
    const said = await doing(() => handleScore("b2", "a1", "a2", { runsScored: 4 } as never));
    expect(said.error).toBe("Innings is complete");
    await doing(() => r.current.handleUndo());
    expect(inPlay(r)).toEqual([1, 4, 1]);
    await balls(r, 2, { runsScored: 3 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored(), runsStored()]).toEqual([[6, 0], [7, 0]]);
  });

  /** The first ball, a six, was a four: put right overs later without a signal, and more scored. */
  async function putRightOversLater(...more: object[]) {
    const r = await bowled(6, 0, 0, 0, 0, 0);
    const first = idOf(r, 1);
    for (const bowler of ["b2", "b1", "b2"]) {
      await bowl(r, bowler);
      await balls(r, 6, { runsScored: 0 });
    }
    await saved();
    signal(false);
    await correct(r, first, { runsScored: 4 });
    await bowl(r, "b1");
    for (const event of more) await balls(r, 1, event);
    return r;
  }
  /** The page opened again: read, but nothing that is sent gets an answer. */
  async function openOnAWeakLine() {
    cleanup();
    net.answers = 0;
    signal(true);
    const r = await open();
    await settled();
    return r;
  }

  it("of an over long ago stays on the screen, and the keys on, when the page is opened on a weak line", async () => {
    const r = await putRightOversLater({ runsScored: 2 });
    expect(total(r)).toBe(6);
    const again = await openOnAWeakLine();
    expect(total(again)).toBe(6);
    expect(again.current.isProcessing).toBe(false);
    await balls(again, 1, { runsScored: 1 });
    net.answers = Infinity;
    await signalBack(again);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([26, 7, { a1: 7, a2: 0 }]);
  });

  it("of an over long ago, and the page opened on a weak line: every Undo shows, and can be taken back", async () => {
    const twos = Array.from({ length: 5 }, () => ({ runsScored: 2 }));
    await putRightOversLater(...twos, ...twos.map(() => WIDE));
    // The other scorer picks the bowler too: what is read is not what the phone had.
    await byTheOther("setBowler", { bowlerId: "b3" });
    const r = await openOnAWeakLine();
    signal(false);
    const over = r.current.lastBalls;
    await doing(() => r.current.handleUndo());
    await doing(() => r.current.handleUndo());
    expect(r.current.lastBalls).toEqual(over.slice(0, -2));
    expect(r.current.undoNotice).toMatchObject({ canRedo: true });
    await doing(() => r.current.handleRedo());
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(stored()).toEqual([29, 18, { a1: 14, a2: 0 }]);
  });
});

describe("Undo of an innings' last ball that is not saved yet", () => {
  async function fiveBalls(match: object = {}) {
    seed({ overs_per_innings: 1, ...match });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 5, { runsScored: 0 });
    await saved();
    await settled();
    return r;
  }

  it("the right one takes its place", async () => {
    const r = await fiveBalls();
    const go = held();
    await balls(r, 1, { runsScored: 4 });
    await doing(() => r.current.handleUndo());
    await balls(r, 1, { runsScored: 1 });
    go();
    await saved();
    await settled();
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([6, 0]);
    expect(r.current.match!.innings![0]!.total_runs).toBe(1);
  });

  it.each([null, 8])("leaves what the other scorer has scored since (balls an over at most: %s)", async (limit) => {
    const r = await fiveBalls({ max_balls_per_over: limit });
    net.lost = true;
    await balls(r, 1, { runsScored: 4 });
    net.down = true;
    const at = { bowlerId: "a11", batsmanId: "b1", nonStrikerId: "b2" };
    await byTheOther("setBatsmen", { strikerId: "b1", nonStrikerId: "b2" });
    await byTheOther("setBowler", { bowlerId: "a11" });
    await byTheOther("recordBall", { ...at, event: { runsScored: 6 } });
    await doing(() => r.current.handleUndo());
    net.lost = false;
    await signalBack(r);
    expect(ballsStored()).toEqual([6, 1]);
    expect(notSaved()).toEqual(["undoLastBall"]);
  });
});

it.each([
  ["at once", true],
  ["as soon as it is known that this scorer may", false],
])("an innings' last ball, saved and not read back: the page opened again reads it %s", async (_when, known) => {
  seed({ overs_per_innings: 1 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 5, { runsScored: 0 });
  await saved();
  net.reads = false;
  await balls(r, 1, { runsScored: 0 });
  await saved();
  await settled();
  cleanup();
  let may = known;
  const again = await open({ maySend: () => may });
  await settled();
  expect(again.current.isProcessing).toBe(true);
  net.reads = true;
  may = true;
  if (!known) await doing(() => again.current.sendQueued());
  await waitFor(() => expect(again.current.isProcessing).toBe(false), { timeout: 4_000 });
  expect(again.current.match!.current_innings).toBe(2);
});

it("the keys wait for a ball that is sent behind what was kept", async () => {
  seed({ overs_per_innings: 5 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 1, { runsScored: 2 });
  await saved();
  signal(false);
  // To the fielding side: the phone does not work it out.
  const penalty = { teamId: "TB", type: "penalty" as const, runs: 5, reason: "Time wasting" };
  await doing(() => r.current.handleAwardPenalty(penalty));
  const answers: Array<() => void> = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    await new Promise<void>((go) => answers.push(go));
    return send(init);
  });
  signal(true);
  await waitFor(() => expect(answers).toHaveLength(1));
  let tapped!: Promise<unknown>;
  act(() => void (tapped = r.current.handleScore("b1", "a1", "a2", { runsScored: 0 } as never)));
  answers[0]!();
  await waitFor(() => expect(answers).toHaveLength(2));
  await settled();
  expect(r.current.isProcessing).toBe(true);
  answers[1]!();
  await doing(() => tapped);
  expect(r.current.isProcessing).toBe(false);
  expect(ballsStored()).toEqual([2]);
});

describe("Undo on a line without answers", () => {
  const SAVING = "Still saving the last change. Try again in a moment.";
  const undo = (r: Screen) => doing(() => r.current.handleUndo());

  /** Two singles, saved, in a match the phone does not predict; then nothing is answered. */
  async function noAnswers() {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 2, { runsScored: 1 });
    await saved();
    await settled();
    net.answers = 0;
    return r;
  }
  async function answersAgain(r: Screen) {
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
  }

  it("takes back an End innings tapped by mistake that was not sent, and scoring goes on", async () => {
    const r = await noAnswers();
    signal(false);
    await doing(() => r.current.handleEndInnings());
    expect(lists(r)).toEqual([2, "b1", "a1"]);
    await undo(r);
    expect(lists(r)).toEqual([1, "a1", "b1"]);
    await balls(r, 2, { runsScored: 1 });
    await answersAgain(r);
    expect(ballsStored()).toEqual([4]);
  });

  it.each([
    ["has it", { answers: Infinity, lost: true }],
    ["does not have it yet", {}],
  ])("leaves an End innings that was sent, and says why: the server %s", async (_what, line) => {
    const r = await noAnswers();
    Object.assign(net, line);
    await doing(() => r.current.handleEndInnings());
    await undo(r);
    await settled();
    expect(toast.error).toHaveBeenLastCalledWith(
      "The innings may be over already. Undo works again once there is a signal.",
    );
    expect(lists(r)).toEqual([2, "b1", "a1"]);
    Object.assign(net, { answers: Infinity, lost: false });
    // Undo opens the innings again, as after any End innings.
    await undo(r);
    expect(lists(r)[0]).toBe(1);
    expect(ballsStored()).toEqual([1]);
  });

  it("takes back a wrong ball after the next bowler was picked", async () => {
    const r = await noAnswers();
    await balls(r, 4, { runsScored: 4 });
    await bowl(r, "b2");
    await undo(r);
    expect(r.current.currentBowlerId).toBeNull();
    await undo(r);
    expect(r.current.currentBowlerId).toBe("b1");
    await balls(r, 1, { runsScored: 0 });
    await answersAgain(r);
    const [inn] = r.current.match!.innings!;
    expect([inn!.total_balls, inn!.total_runs]).toEqual([6, 14]);
  });

  it("takes back nothing of the other scorer's when the server refuses the ball it was for", async () => {
    const r = await noAnswers();
    await balls(r, 1, { runsScored: 2 });
    const at = { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2" };
    await byTheOther("recordBall", { ...at, event: { runsScored: 4 } });
    await undo(r);
    await answersAgain(r);
    expect(ballsStored()).toEqual([3]);
    const [inn] = r.current.match!.innings!;
    expect([inn!.total_balls, inn!.total_runs]).toEqual([3, 6]);
  });

  it.each<[string, (r: Screen) => Promise<unknown>]>([
    ["another bowler in the over", (r) => bowl(r, "b2")],
    ["the two batters the other way round", (r) => bat(r, "a2", "a1")],
    ["another batter for one who is in", (r) => doing(() => r.current.handleReplaceBatter({ fromId: "a1", toId: "a5" }))],
  ])("leaves what the server may have changed: %s", async (_what, change) => {
    const r = await noAnswers();
    await balls(r, 1, { runsScored: 2 });
    await change(r);
    const { strikerId, nonStrikerId, currentBowlerId } = r.current;
    await undo(r);
    expect(toast.error).toHaveBeenLastCalledWith(SAVING);
    expect(r.current).toMatchObject({ strikerId, nonStrikerId, currentBowlerId });
    await balls(r, 1, { runsScored: 1 });
    await answersAgain(r);
    expect(ballsStored()).toEqual([4]);
  });
});

/** Both sides make none in their one over. */
async function tie(r: Screen) {
  for (const [first, second, bowler] of [["a1", "a2", "b1"], ["b1", "b2", "a11"]] as const) {
    await bat(r, first, second);
    await bowl(r, bowler);
    await balls(r, 6, { runsScored: 0 });
    await saved();
    await settled();
  }
  expect(r.current.match).toMatchObject({ status: "completed", result_type: "tie" });
}

it("a super over sent without an answer opens here, and is not there to start again", async () => {
  seed({ overs_per_innings: 1 });
  const r = await open();
  await tie(r);
  net.lost = true;
  await doing(() => r.current.handleStartSuperOver());
  expect(r.current.match).toMatchObject({ status: "live", current_innings: 3 });
  await bat(r, "b1", "b2");
  net.lost = false;
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(r.current.match).toMatchObject({ status: "live", current_innings: 3 });
  expect(ballsStored()).toEqual([6, 6, 0]);
});

// Killed at any moment, the app opens again with the last one.
it("opened again on a line without answers: who has just come in is there, with the balls since", async () => {
  seed({ overs_per_innings: 5 });
  const r = await open();
  net.answers = 0;
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 2, { runsScored: 2 });
  cleanup();
  const { current } = await open();
  expect([current.strikerId, current.nonStrikerId, current.currentBowlerId]).toEqual(["a1", "a2", "b1"]);
  expect(current.match!.innings![0]!.total_runs).toBe(4);
  expect(current.isProcessing).toBe(false);
});

// The picture from before that ball was put over it, and the next one named
// the batters of then: refused as if another phone had changed them.
it("the score is read once more while scoring opens: a ball tapped before the squads came again stays", async () => {
  seed({ overs_per_innings: 5 });
  const before = await open();
  await bat(before, "a1", "a2");
  await bowl(before, "b1");
  await balls(before, 1, { runsScored: 2 });
  await saved();
  cleanup();
  const squads: Array<() => void> = [];
  net.squads = () => new Promise((come) => void squads.push(come));
  const { result: r } = renderHook(() => useScoring(M));
  await waitFor(() => expect(squads).toHaveLength(2));
  void r.current.syncFromDb();
  await waitFor(() => expect(squads).toHaveLength(4));
  await doing(async () => squads.slice(0, 2).forEach((come) => come()));
  await waitFor(() => expect(r.current.loading).toBe(false));
  await balls(r, 1, { runsScored: 1 });
  await saved();
  await doing(async () => squads.slice(2).forEach((come) => come()));
  await settled();
  expect(r.current.match!.innings![0]!.total_runs).toBe(3);
  await balls(r, 1, { runsScored: 1 });
  await saved();
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([3]);
});

it("opened again on a line without answers while the innings' last ball waits: no bowler is asked for", async () => {
  seed({ overs_per_innings: 1 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 5, { runsScored: 0 });
  await saved();
  await settled();
  net.answers = 0;
  await balls(r, 1, { runsScored: 0 });
  cleanup();
  const onNeedsBowler = vi.fn();
  await open({ onNeedsBowler });
  expect(onNeedsBowler).not.toHaveBeenCalled();
});

it("every copy the phone keeps of the screen is one that was on it", async () => {
  const kept = vi.spyOn(IDBObjectStore.prototype, "put");
  seed({ overs_per_innings: 1 });
  const shown = new Set<string>();
  const { result: r } = renderHook(() => {
    const screen = useScoring(M);
    const { match, strikerId, nonStrikerId, currentBowlerId, lastBalls } = screen;
    shown.add(JSON.stringify([match, strikerId, nonStrikerId, currentBowlerId, lastBalls]));
    return screen;
  });
  await waitFor(() => expect(r.current.loading).toBe(false));
  await tie(r);
  signal(false);
  await doing(() => r.current.handleStartSuperOver());
  await bat(r, "b1", "b2");
  await bowl(r, "a11");
  await balls(r, 2, { runsScored: 1 });
  await settled();
  const copies = kept.mock.calls
    .map(([row]) => row as { kind: string; json: string })
    .filter(({ kind }) => kind === "match")
    .map(({ json }) => JSON.parse(json) as CachedMatchData);
  const neverShown = copies.filter(
    (c) => !shown.has(JSON.stringify([c.match, c.strikerId, c.nonStrikerId, c.bowlerId, c.lastBalls])),
  );
  expect(neverShown).toHaveLength(0);
  expect(copies.at(-1)).toMatchObject({
    match: { current_innings: 3, current_ball: 2 },
    lastBalls: ["1", "1"],
    deliveriesInOver: 2,
  });
});

describe("without a signal the app is killed just after a tap", () => {
  /** The queue has what was tapped, and no copy of the screen after it was kept. */
  async function killedAfter(tap: () => Promise<unknown>) {
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new Error("killed");
    });
    await tap();
    cleanup();
    await new Promise((done) => setTimeout(done, 50));
    put.mockRestore();
  }
  const seen = ({ current }: Screen) => {
    const { match, strikerId, nonStrikerId, currentBowlerId, lastBalls } = current;
    const { total_balls, total_runs, total_wickets } = match!.innings![match!.current_innings - 1]!;
    const at = [strikerId, nonStrikerId, currentBowlerId, lastBalls];
    return [match!.current_innings, total_balls, total_runs, total_wickets, ...at];
  };

  it.each<[string, (r: Screen) => Promise<unknown>]>([
    ["a ball", (r) => balls(r, 1, { runsScored: 1 })],
    ["a wide", (r) => balls(r, 1, { runsScored: 0, extras: 1, extraType: "wide" })],
    ["a wicket", (r) => balls(r, 1, { isWicket: true, dismissalType: "bowled", dismissedPlayerId: "b1" })],
    ["the last ball of an over", (r) => balls(r, 1, { runsScored: 1 })],
    [
      "runs to the batting side",
      (r) =>
        doing(() =>
          r.current.handleAwardPenalty({ teamId: "TB", type: "penalty", runs: 5, reason: "Time wasting" }),
        ),
    ],
    ["Undo", (r) => doing(() => r.current.handleUndo())],
  ])("%s: the score opens with it, and with the balls of the over", async (what, tap) => {
    seed({ overs_per_innings: 5 });
    const r = await inningsEndedOnThePhone();
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await balls(r, what.startsWith("the last") ? 5 : 2, { runsScored: 0 });
    await settled();
    await killedAfter(() => tap(r));
    const again = await open();
    expect(seen(again)).toEqual(seen(r));
    const { strikerId, currentBowlerId } = again.current;
    if (!strikerId) await bat(again, "b3", "b2");
    if (!currentBowlerId) await bowl(again, "a10");
    await balls(again, 1, { runsScored: 1 });
    const [, , runs] = seen(again);
    await signalBack(again);
    expect(notSaved()).toEqual([]);
    expect(seen(again)[2]).toBe(runs);
  });

  /** Each innings, and which side is listed to bat in the one in play. */
  const order = ({ current: { match, battingTeamPlayers } }: Screen) => [
    match!.innings!.map((i) => [i.team_id, i.total_runs, i.target_runs ?? null, i.is_completed]),
    battingTeamPlayers[0]!.team_id,
  ];
  const ends = (r: Screen) => doing(() => r.current.handleEndInnings());
  const opened = async (r: Screen, side: "a" | "b", bowler: string) => {
    await bat(r, `${side}1`, `${side}2`);
    await bowl(r, bowler);
    await balls(r, 1, { runsScored: 4 });
  };

  it.each<[string, (r: Screen) => Promise<unknown>]>([
    ["End innings", ends],
    ["End innings, and a ball of the next one", async (r) => { await ends(r); await opened(r, "b", "a11"); }],
    ["a ball, End innings, and a ball of the next one", async (r) => {
      await balls(r, 1, { runsScored: 3 });
      await ends(r);
      await opened(r, "b", "a11");
    }],
  ])("%s: the next innings is open", async (_what, tap) => {
    seed({ overs_per_innings: 5 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 2, { runsScored: 6 });
    await saved();
    await settled();
    signal(false);
    await balls(r, 1, { runsScored: 2 });
    await settled();
    await killedAfter(() => tap(r));
    const asks = { onNeedsBatsman: vi.fn(), onNeedsBowler: vi.fn() };
    const again = await open(asks);
    expect(seen(again)).toEqual(seen(r));
    expect(order(again)).toEqual(order(r));
    // Nobody is asked for who is in already.
    expect(asks.onNeedsBatsman).toHaveBeenCalledTimes(again.current.strikerId ? 0 : 1);
    expect(asks.onNeedsBowler).not.toHaveBeenCalled();
    if (!again.current.strikerId) await opened(again, "b", "a11");
    await balls(again, 1, { runsScored: 1 });
    await signalBack(again);
    expect(notSaved()).toEqual([]);
    expect(seen(again).slice(0, 4)).toEqual([2, 2, 5, 0]);
  });

  it("Undo of End innings: the innings is open again", async () => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 1, { runsScored: 6 });
    await saved();
    signal(false);
    await balls(r, 1, { runsScored: 6 });
    await ends(r);
    await settled();
    await killedAfter(() => doing(() => r.current.handleUndo()));
    const again = await open();
    expect(seen(again).slice(0, 7)).toEqual([1, 2, 12, 0, "a1", "a2", "b1"]);
    expect(order(again)).toEqual(order(r));
    await balls(again, 1, { runsScored: 1 });
    await signalBack(again);
    expect(notSaved()).toEqual([]);
    expect(seen(again).slice(0, 4)).toEqual([1, 3, 13, 0]);
  });

  it.each<[string, (r: Screen) => Promise<Screen>]>([
    [
      "the app killed",
      async (r) => {
        await killedAfter(() => ends(r));
        return open();
      },
    ],
    [
      "a line without answers, and scoring opened again",
      async (r) => {
        net.answers = 0;
        signal(true);
        await ends(r);
        await settled();
        cleanup();
        return open();
      },
    ],
    [
      "a ball of it put right",
      async (r) => {
        await ends(r);
        await doing(() =>
          r.current.handleUpdateBall({
            ballId: r.current.rawDeliveries[0]!.id,
            runsScored: 2,
            extras: 0,
            extraType: null,
            isWicket: false,
            dismissalType: null,
          }),
        );
        return r;
      },
    ],
  ])("the chase is ended, then %s: it stays over", async (_what, then) => {
    seed({ overs_per_innings: 5 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 2, { runsScored: 6 });
    await ends(r);
    await saved();
    await settled();
    await opened(r, "b", "a11");
    await saved();
    await settled();
    signal(false);
    const now = await then(r);
    await settled();
    const { match, strikerId, nonStrikerId, currentBowlerId } = now.current;
    expect(match!.innings![1]!.is_completed).toBe(true);
    expect([strikerId, nonStrikerId, currentBowlerId]).toEqual([null, null, null]);
    net.answers = Infinity;
    await signalBack(now);
    expect(notSaved()).toEqual([]);
    expect(now.current.match!.status).toBe("completed");
  });

  it.each<[string, (r: Screen) => Promise<unknown>]>([
    ["the super over", (r) => doing(() => r.current.handleStartSuperOver())],
    [
      "the super over, and a ball of it",
      async (r) => {
        await doing(() => r.current.handleStartSuperOver());
        await opened(r, "b", "a11");
      },
    ],
  ])("%s: it is open", async (_what, tap) => {
    seed({ overs_per_innings: 1 });
    const r = await open();
    for (const [side, bowler] of [["a", "b1"], ["b", "a11"]] as const) {
      await bat(r, `${side}1`, `${side}2`);
      await bowl(r, bowler);
      await balls(r, 6, { runsScored: 0 });
      await saved();
      await settled();
    }
    signal(false);
    await killedAfter(() => tap(r));
    const again = await open();
    expect(seen(again)).toEqual(seen(r));
    expect(order(again)).toEqual(order(r));
    expect(again.current.match!.status).toBe("live");
    if (!again.current.strikerId) await opened(again, "b", "a11");
    await balls(again, 1, { runsScored: 1 });
    await signalBack(again);
    expect(notSaved()).toEqual([]);
    expect(seen(again).slice(0, 4)).toEqual([3, 2, 5, 0]);
  });
});

describe("without a signal, in a match with a limit of balls an over", () => {
  /** What each batter and each bowler has in the innings in play. */
  const figures = ({ current: { match } }: Screen) => {
    const inn = match!.innings![match!.current_innings - 1]!;
    return [
      ...inn.batting_performances!.map((b) => [b.user_id, b.runs_scored, b.balls_faced]),
      ...inn.bowling_performances!.map((b) => [b.user_id, b.overs_bowled, b.runs_conceded, b.wickets_taken]),
    ].sort();
  };
  const retired = (r: Screen, playerId: string) =>
    doing(() => r.current.handleRetireBatter({ playerId, type: "retired_hurt" }));
  const aTwo = (r: Screen) => balls(r, 1, { runsScored: 2 });

  it.each<[string, (r: Screen) => Promise<Screen | void>]>([
    [
      "a bowler's second over",
      async (r) => {
        await balls(r, 4, { runsScored: 2 });
        await bowl(r, "b2");
        await balls(r, 6, { runsScored: 0 });
        await bowl(r, "b1");
        await aTwo(r);
      },
    ],
    [
      "the page opened again in an over",
      async () => {
        await settled();
        cleanup();
        const again = await open();
        await aTwo(again);
        return again;
      },
    ],
    [
      "Undo in the second bowler's over",
      async (r) => {
        await balls(r, 4, { runsScored: 2 });
        await bowl(r, "b2");
        await balls(r, 2, { runsScored: 0 });
        await doing(() => r.current.handleUndo());
      },
    ],
    [
      "the batters changed round by hand",
      async (r) => {
        await bat(r, "a2", "a1");
        await aTwo(r);
      },
    ],
    [
      "one retired, and another in",
      async (r) => {
        await retired(r, "a1");
        await bat(r, "a3", "a2");
        await aTwo(r);
      },
    ],
    [
      "one retired who comes back",
      async (r) => {
        await retired(r, "a1");
        await bat(r, "a3", "a2");
        await aTwo(r);
        await retired(r, "a3");
        await bat(r, "a1", "a2");
        await aTwo(r);
      },
    ],
  ])("everybody has their own runs, balls and overs: %s", async (_what, scored) => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 1, { runsScored: 4 });
    await saved();
    await settled();
    signal(false);
    await aTwo(r);
    const last = (await scored(r)) ?? r;
    const shown = figures(last);
    await signalBack(last);
    expect(notSaved()).toEqual([]);
    expect(shown).toEqual(figures(last));
  });
});

it("a ball put back without a signal brings back who came in and who bowled", async () => {
  seed({ overs_per_innings: 5 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 5, { runsScored: 0 });
  await balls(r, 1, { isWicket: true, dismissalType: "bowled", dismissedPlayerId: "a1" });
  await bat(r, "a2", "a3");
  await bowl(r, "b2");
  await balls(r, 1, { runsScored: 2 });
  await saved();
  signal(false);
  await doing(() => r.current.handleUndo());
  await doing(() => r.current.handleUndo());
  await doing(() => r.current.handleRedo());
  expect([r.current.strikerId, r.current.nonStrikerId, r.current.currentBowlerId]).toEqual(["a2", null, null]);
  await doing(() => r.current.handleRedo());
  expect([r.current.strikerId, r.current.nonStrikerId, r.current.currentBowlerId]).toEqual(["a2", "a3", "b2"]);
  await balls(r, 1, { runsScored: 4 });
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([8]);
});

it.each<[string, (r: Screen) => Promise<{ error: string | null }>, number[]]>([
  [
    "runs to the batting side",
    (r) => r.current.handleAwardPenalty({ teamId: "TA", type: "penalty", runs: 5, reason: "Time wasting" }),
    [5, 0],
  ],
  [
    "a batter who retires out",
    (r) => r.current.handleRetireBatter({ playerId: "a1", type: "retired_out" }),
    [0, 1],
  ],
])("%s: in the score at once, without a signal in a match with a limit of balls an over", async (_what, enter, [runs, wickets]) => {
  seed({ overs_per_innings: 5, max_balls_per_over: 8 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await saved();
  signal(false);
  const score = () => {
    const { total_balls, total_runs, total_wickets } = r.current.match!.innings![0]!;
    return [total_balls, total_runs, total_wickets];
  };
  await balls(r, 1, { runsScored: 0 });
  expect((await doing(() => enter(r))).error).toBeNull();
  expect(score()).toEqual([1, runs, wickets]);
  await doing(() => r.current.handleUndo());
  expect(score()).toEqual([1, 0, 0]);
  expect([r.current.strikerId, r.current.nonStrikerId]).toEqual(["a1", "a2"]);
  expect((await doing(() => enter(r))).error).toBeNull();
  if (wickets) await bat(r, "a3", "a2");
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(score()).toEqual([1, runs, wickets]);
});

it("runs to the side that has not batted yet are taken back without a signal", async () => {
  seed({ overs_per_innings: 5 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 1, { runsScored: 2 });
  await doing(() =>
    r.current.handleAwardPenalty({ teamId: "TB", type: "penalty", runs: 5, reason: "Time wasting" }),
  );
  await saved();
  await settled();
  signal(false);
  await doing(() => r.current.handleUndo());
  expect(toast.error).not.toHaveBeenCalled();
  await balls(r, 1, { runsScored: 4 });
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  const log = (side.ds.all("overs") as unknown as OversRow[]).flatMap((o) => o.balls);
  expect(log.map((b) => b.extra_type ?? b.runs_scored)).toEqual([2, 4]);
});

it.each([null, 8])("nobody who bowled in the last over is taken for the next one, without a signal (balls an over at most: %s)", async (max) => {
  seed({ overs_per_innings: 5, max_balls_per_over: max });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 3, { runsScored: 0 });
  await bowl(r, "b2");
  await balls(r, 3, { runsScored: 0 });
  await saved();
  signal(false);
  expect(r.current.lastOverBowlerIds).toEqual(["b2", "b1"]);
  expect(await bowl(r, "b1")).toBe("This bowler bowled the last over. Choose someone else.");
  expect(await bowl(r, "b3")).toBeNull();
  await balls(r, 1, { runsScored: 2 });
  // Nor in the middle of it, when the last over is off the strip.
  expect(r.current.lastOverBowlerIds).toEqual(["b2", "b1"]);
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([7]);
});

describe.each([null, 8])("bowled the whole over, without a signal (balls an over at most: %s)", (max) => {
  beforeEach(() => seed({ overs_per_innings: 5, max_balls_per_over: max }));
  const dots = { runsScored: 0 };
  /** Who bowled each over, as saved. */
  const bowlers = () =>
    (side.ds.all("overs") as unknown as OversRow[]).map((o) => [
      ...new Set(o.balls.map((b) => b.bowler_id)),
    ]);
  async function wrongBowler() {
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 3, dots);
    await saved();
    await settled();
    signal(false);
    const said = await doing(() => r.current.handleReassignOverBowler("b5"));
    expect(said).toEqual({ error: null, queued: true });
    expect(r.current.currentBowlerId).toBe("b5");
    return r;
  }

  it("bowls on, also when a ball is taken back", async () => {
    const r = await wrongBowler();
    await balls(r, 1, { runsScored: 4 });
    await doing(() => r.current.handleUndo());
    expect(r.current.currentBowlerId).toBe("b5");
    await balls(r, 1, { runsScored: 2 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored(), bowlers()]).toEqual([[4], [["b5"]]]);
  });

  it("is still that over when the other scorer has gone on to the next", async () => {
    const r = await wrongBowler();
    const ball = { batsmanId: "a1", nonStrikerId: "a2", event: dots };
    for (let i = 0; i < 3; i += 1) await byTheOther("recordBall", { ...ball, bowlerId: "b1" });
    await byTheOther("setBowler", { bowlerId: "b2" });
    await byTheOther("recordBall", { batsmanId: "a2", nonStrikerId: "a1", event: dots, bowlerId: "b2" });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect([ballsStored(), bowlers()]).toEqual([[7], [["b5"], ["b2"]]]);
  });
});

it.each([null, 8])("back on the first of two open pages of a match, what was scored on the second is there (balls an over at most: %s)", async (limit) => {
  seed({ overs_per_innings: 5, max_balls_per_over: limit });
  const first = await open();
  await bat(first, "a1", "a2");
  await bowl(first, "b1");
  await balls(first, 1, { runsScored: 0 });
  await saved();
  const over = renderHook(() => useScoring(M));
  await waitFor(() => expect(over.result.current.loading).toBe(false));
  await balls(over.result, 1, { runsScored: 1 });
  await saved();
  signal(false);
  await balls(over.result, 1, { runsScored: 3 });
  over.unmount();
  await settled();
  const { match, strikerId, nonStrikerId } = first.current;
  expect([match!.innings![0]!.total_balls, match!.innings![0]!.total_runs]).toEqual([3, 4]);
  expect([strikerId, nonStrikerId]).toEqual(["a1", "a2"]);
  await balls(first, 1, { runsScored: 4 });
  await signalBack(first);
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([4]);
});

/** The match's scoring page once more, over the one that is open. */
async function openOver() {
  const { result, unmount } = renderHook(() => useScoring(M));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return { over: result, close: unmount };
}

it.each([
  [null, "with", true],
  [null, "without", false],
  [8, "with", true],
  [8, "without", false],
])("a ball taken back on the first of two open pages and scored on the second is not put back too (balls an over at most: %s, %s a signal)", async (limit, _what, on) => {
  seed({ overs_per_innings: 5, max_balls_per_over: limit });
  const first = await open();
  await bat(first, "a1", "a2");
  await bowl(first, "b1");
  await balls(first, 2, { runsScored: 4 });
  await doing(() => first.current.handleUndo());
  await saved();
  // By then the phone has kept it, and the second page offers it as well.
  await doing(() => new Promise((done) => setTimeout(done, 500)));
  const { over, close } = await openOver();
  expect(over.current.undoNotice?.canRedo).toBe(true);
  if (!on) signal(false);
  await balls(over, 1, { runsScored: 4 });
  await settled();
  close();
  await settled();
  expect(first.current.undoNotice).toBeNull();
  await doing(() => first.current.handleRedo());
  await signalBack(first);
  expect(ballsStored()).toEqual([2]);
});

it("of two open pages the one on top sends, and the first goes on once that is closed", async () => {
  seed({ overs_per_innings: 5 });
  const first = await open();
  await bat(first, "a1", "a2");
  await bowl(first, "b1");
  await saved();
  const { over, close } = await openOver();
  net.lost = true;
  await balls(over, 1, { runsScored: 4 });
  await settled();
  net.lost = false;
  // The first page is the one whose turn it is to try again.
  await doing(() => first.current.flushOfflineQueue());
  expect(over.current.pendingCount).toBe(0);
  await balls(over, 1, { runsScored: 2 });
  await saved();
  await settled();
  expect(notSaved()).toEqual([]);
  expect(ballsStored()).toEqual([2]);
  net.answers = 0;
  await balls(over, 1, { runsScored: 1 });
  close();
  net.answers = Infinity;
  await waitFor(() => expect(getPendingActions(M)).toEqual([]), { timeout: 4_000 });
  expect(ballsStored()).toEqual([3]);
});

it("a ball taken back without a signal stays away when scoring is closed at once and opened again", async () => {
  seed({ overs_per_innings: 5 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 1, { runsScored: 4 });
  await saved();
  await settled();
  signal(false);
  await doing(() => r.current.handleUndo());
  cleanup();
  const again = await open();
  expect(again.current.match!.innings![0]!.total_runs).toBe(0);
  expect(again.current.strikerId).toBe("a1");
});

it("Undo of the other scorer's ball that ended the innings, read with a correction of theirs: the correction stays", async () => {
  seed({ overs_per_innings: 1 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 5, { runsScored: 0 });
  await saved();
  await settled();
  const [first] = r.current.rawDeliveries;
  await byTheOther("updateBall", {
    ballId: first!.id,
    runsScored: 6,
    extras: 0,
    extraType: null,
    isWicket: false,
    dismissalType: null,
  });
  await byTheOther("recordBall", { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2", event: { runsScored: 0 } });
  await doing(() => r.current.syncFromDb());
  net.answers = 0;
  await doing(() => r.current.handleUndo());
  const total = () => r.current.match!.innings![0]!.total_runs;
  expect(total()).toBe(6);
  net.answers = Infinity;
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect([r.current.match!.current_innings, total()]).toEqual([1, 6]);
  expect(ballsStored()[0]).toBe(5);
});

it("one's own ball that ended the innings goes without a signal too, in a match with a limit of balls an over", async () => {
  seed({ overs_per_innings: 1, max_balls_per_over: 8 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 6, { runsScored: 0 });
  await saved();
  await settled();
  expect(r.current.match!.current_innings).toBe(2);
  signal(false);
  await doing(() => r.current.handleUndo());
  expect([r.current.match!.current_innings, r.current.match!.innings![0]!.total_balls]).toEqual([1, 5]);
  await balls(r, 1, { runsScored: 4 });
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(ballsStored()[0]).toBe(6);
  expect((side.ds.all("innings") as unknown as InningsRow[])[0]!.total_runs).toBe(4);
});

it.each<[string, number, (r: Screen) => Promise<unknown>]>([
  [
    "a correction",
    4,
    (r) =>
      doing(() =>
        r.current.handleUpdateBall({
          ballId: r.current.rawDeliveries[0]!.id,
          runsScored: 4,
          extras: 0,
          extraType: null,
          isWicket: false,
          dismissalType: null,
        }),
      ),
  ],
  ["another bowler", 0, (r) => bowl(r, "b2")],
])("one's own ball that ended the innings, saved together with %s: Undo does not show the score without that", async (_what, total, before) => {
  seed({ overs_per_innings: 1, max_balls_per_over: 8 });
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await balls(r, 5, { runsScored: 0 });
  await saved();
  signal(false);
  await before(r);
  const bowler = r.current.currentBowlerId;
  await balls(r, 1, { runsScored: 0 });
  await signalBack(r);
  net.answers = 0;
  await doing(() => r.current.handleUndo());
  expect(r.current.match!.innings![0]!.total_runs).toBe(total);
  expect([bowler, null]).toContain(r.current.currentBowlerId);
  net.answers = Infinity;
  await signalBack(r);
  expect(notSaved()).toEqual([]);
  expect(r.current.match!.innings![0]).toMatchObject({ total_balls: 5, total_runs: total });
  expect(r.current.currentBowlerId).toBe(bowler);
});

/** Sent on its own before it is shown, as nearly everything is in a match with a limit. */
describe("a ball on its way in a match with a limit of balls an over", () => {
  /** A four. Its request is answered, or not, once `end` says so; `online` takes all others. */
  async function onItsWay() {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await saved();
    const sent = vi.fn();
    const online = fetch;
    let end!: (answered: boolean) => void;
    const ends = new Promise<boolean>((done) => (end = done));
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent();
      if (!(await ends)) throw new TypeError("Failed to fetch");
      return online(url, init);
    });
    act(() => void r.current.handleScore("b1", "a1", "a2", { runsScored: 4 } as never));
    await settled();
    return { r, sent, end, online };
  }
  const score = (r: Screen) => {
    const { total_balls, total_runs } = r.current.match!.innings![0]!;
    return [total_balls, total_runs];
  };
  const runsStored = () =>
    (side.ds.all("overs") as unknown as OversRow[]).flatMap((o) => o.balls).map((b) => b.runs_scored);

  it.each([
    ["the app was killed then", false],
    ["it was closed then, and the answer came after", true],
  ])("shows when scoring is opened again without a signal, and counts once: %s", async (_what, answered) => {
    const { end, online } = await onItsWay();
    cleanup();
    if (answered) end(true);
    await settled();
    vi.stubGlobal("fetch", online);
    signal(false);
    const r = await open();
    expect(score(r)).toEqual([1, 4]);
    expect(r.current.lastBalls).toEqual(["4"]);
    await balls(r, 1, { runsScored: 1 });
    expect(score(r)).toEqual([2, 5]);
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(runsStored()).toEqual([4, 1]);
    expect(score(r)).toEqual([2, 5]);
  });

  it.each([
    ["gets its answer", true],
    ["gets none", false],
  ])("keeps its place when scoring is closed and opened again, and the first request %s", async (_what, answered) => {
    const { end, online } = await onItsWay();
    cleanup();
    vi.stubGlobal("fetch", online);
    net.answers = 0;
    const r = await open();
    expect(score(r)).toEqual([1, 4]);
    await balls(r, 1, { runsScored: 1 });
    // The page that was closed hears of it only now.
    net.answers = Infinity;
    end(answered);
    await settled();
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(runsStored()).toEqual([4, 1]);
    expect(score(r)).toEqual([2, 5]);
  });

  it("shows once when the other scorer has entered the same one, and scoring is opened again", async () => {
    const { online } = await onItsWay();
    cleanup();
    vi.stubGlobal("fetch", online);
    const at = { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2" };
    await byTheOther("recordBall", { ...at, event: { runsScored: 4 } });
    // The score is read, and what is sent gets no answer yet.
    net.answers = 0;
    const r = await open();
    await settled();
    expect(score(r)).toEqual([1, 4]);
    net.answers = Infinity;
    await signalBack(r);
    expect(score(r)).toEqual([1, 4]);
    expect(runsStored()).toEqual([4]);
  });

  // The app has its keys on the screen as soon as this phone's copy is there.
  it("shows at once when scoring is opened again and the score cannot be read yet", async () => {
    await onItsWay();
    cleanup();
    net.state = () => new Promise(() => {});
    const { result: r } = renderHook(() => useScoring(M));
    await waitFor(() => expect(r.current.match).not.toBeNull());
    expect(score(r)).toEqual([1, 4]);
    expect(r.current.loading).toBe(true);
  });

  it("counts once when the score is read with it before its own answer is lost", async () => {
    seed({ overs_per_innings: 5, max_balls_per_over: 8 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await saved();
    let read!: () => void;
    net.state = () => new Promise((go) => (read = go));
    act(() => void r.current.syncFromDb());
    await settled();
    net.state = async () => {};
    const online = fetch;
    let lose!: () => void;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      await online(url, init);
      await new Promise<void>((go) => (lose = go));
      throw new TypeError("Failed to fetch");
    });
    act(() => void r.current.handleScore("b1", "a1", "a2", { runsScored: 4 } as never));
    await settled();
    await doing(async () => read());
    await settled();
    expect(score(r)).toEqual([1, 4]);
    vi.stubGlobal("fetch", online);
    net.answers = 0;
    await doing(async () => lose());
    await settled();
    expect(score(r)).toEqual([1, 4]);
    await balls(r, 1, { runsScored: 1 });
    net.answers = Infinity;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(runsStored()).toEqual([4, 1]);
    expect(score(r)).toEqual([2, 5]);
  });

  it.each([
    ["the next innings is there once it is read", async () => {}],
    ["End innings is tapped meanwhile", (r: Screen) => doing(() => r.current.handleEndInnings())],
  ])("shows when it is saved, ends the innings, and the score cannot be read after it: %s", async (_what, meanwhile) => {
    seed({ overs_per_innings: 1, max_balls_per_over: 8 });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 5, { runsScored: 0 });
    net.reads = false;
    await balls(r, 1, { runsScored: 4 });
    expect(getPendingActions(M)).toEqual([]);
    expect(score(r)).toEqual([6, 4]);
    await meanwhile(r);
    net.reads = true;
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([6, 0]);
    expect(r.current.match!.current_innings).toBe(2);
    expect(score(r)).toEqual([6, 4]);
  });

  it("is sent once, also when the queue is sent meanwhile", async () => {
    const { r, sent, end } = await onItsWay();
    act(() => void r.current.flushOfflineQueue());
    await settled();
    expect(sent).toHaveBeenCalledTimes(1);
    end(true);
    await saved();
    await settled();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(r.current.pendingCount).toBe(0);
    expect(score(r)).toEqual([1, 4]);
    expect(ballsStored()).toEqual([1]);
  });
});

describe("the match is read once more after the ball that won it", () => {
  /** One over an innings, Alpha made none, and Bravo are in. That read waits for `read`. */
  async function toWin(limit: number | null) {
    seed({ overs_per_innings: 1, max_balls_per_over: limit });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 6, { runsScored: 0 });
    await saved();
    await settled();
    await bat(r, "b1", "b2");
    await bowl(r, "a11");
    await saved();
    const waits = { read: () => {} };
    net.match = () => new Promise((go) => (waits.read = go));
    return { r, waits };
  }
  const chase = ({ current: { match } }: Screen) => [match!.status, match!.innings![1]!.total_runs];

  it.each([
    ["with its answer", Infinity],
    ["without one yet", 0],
  ])("and that ball is taken back meanwhile, %s", async (_how, answers) => {
    const { r, waits } = await toWin(null);
    await balls(r, 1, { runsScored: 1 });
    await saved();
    await settled();
    expect(chase(r)).toEqual(["completed", 1]);
    net.answers = answers;
    await doing(() => r.current.handleUndo());
    await settled();
    expect(chase(r)).toEqual(["live", 0]);
    await doing(async () => waits.read());
    await settled();
    expect(chase(r)).toEqual(["live", 0]);
  });

  // An error nobody takes fails the whole run.
  it("and that read gets no answer", async () => {
    const { r } = await toWin(null);
    net.reads = false;
    await balls(r, 1, { runsScored: 1 });
    await saved();
    await settled();
    expect(chase(r)).toEqual(["completed", 1]);
  });

  it("and that ball still waits", async () => {
    const { r, waits } = await toWin(8);
    net.answers = 0;
    await balls(r, 1, { runsScored: 1 });
    expect(chase(r)).toEqual(["completed", 1]);
    await doing(async () => waits.read());
    await settled();
    expect(chase(r)).toEqual(["completed", 1]);
  });
});

describe("both scorers enter the same two balls, one of them without a signal", () => {
  /** To the fielding side: the phone does not work it out. */
  const PENALTY = { teamId: "TB", type: "penalty" as const, runs: 5, reason: "Time wasting" };

  async function oneBall(match: object = {}) {
    seed({ overs_per_innings: 5, ...match });
    const r = await open();
    await bat(r, "a1", "a2");
    await bowl(r, "b1");
    await balls(r, 1, { runsScored: 6 });
    await saved();
    await settled();
    signal(false);
    return r;
  }

  const NOT_PREDICTED: Array<[string, object, (r: Screen) => Promise<unknown>]> = [
    [
      "behind runs to the fielding side",
      {},
      (r) => doing(() => r.current.handleAwardPenalty(PENALTY)),
    ],
    ["in a match with a limit of balls an over", { max_balls_per_over: 8 }, async () => {}],
  ];
  it.each(NOT_PREDICTED)("they count once: %s", async (_where, match, first) => {
    const r = await oneBall(match);
    await first(r);
    for (const runsScored of [0, 4]) {
      await balls(r, 1, { runsScored });
      const at = { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2" };
      await byTheOther("recordBall", { ...at, event: { runsScored } });
    }
    await signalBack(r);
    expect(ballsStored()).toEqual([3]);
    expect(notSaved().slice(-2)).toEqual(["recordBall", "recordBall"]);
  });

  it.each(NOT_PREDICTED)("they count once, the page opened again between them: %s", async (_where, match, first) => {
    const before = await oneBall(match);
    await first(before);
    await balls(before, 1, { runsScored: 0 });
    cleanup();
    const r = await open();
    await balls(r, 1, { runsScored: 4 });
    for (const runsScored of [0, 4]) {
      const at = { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2" };
      await byTheOther("recordBall", { ...at, event: { runsScored } });
    }
    await signalBack(r);
    expect(ballsStored()).toEqual([3]);
    expect(notSaved().slice(-2)).toEqual(["recordBall", "recordBall"]);
  });

  it("they count once: in the innings after End innings", async () => {
    const r = await oneBall();
    await doing(() => r.current.handleEndInnings());
    await byTheOther("endInnings", { inningsNumber: 1 });
    const [strikerId, nonStrikerId, bowlerId] = ["b1", "b2", "a11"] as const;
    await bat(r, strikerId, nonStrikerId);
    await bowl(r, bowlerId);
    await byTheOther("setBatsmen", { strikerId, nonStrikerId });
    await byTheOther("setBowler", { bowlerId });
    for (const runsScored of [0, 4]) {
      await balls(r, 1, { runsScored });
      const at = { bowlerId, batsmanId: strikerId, nonStrikerId };
      await byTheOther("recordBall", { ...at, event: { runsScored } });
    }
    await signalBack(r);
    expect(ballsStored()).toEqual([1, 2]);
    expect(notSaved()).toEqual(["setBatsmen", "setBowler", "recordBall", "recordBall"]);
  });

  it.each([null, 8])("the one refused is off the screen before the score is read (balls an over at most: %s)", async (max_balls_per_over) => {
    const r = await oneBall({ max_balls_per_over });
    await balls(r, 1, { runsScored: 4 });
    const at = { bowlerId: "b1", batsmanId: "a1", nonStrikerId: "a2" };
    await byTheOther("recordBall", { ...at, event: { runsScored: 4 } });
    let read = () => {};
    net.state = () => new Promise((go) => (read = go));
    signal(true);
    await waitFor(() => expect(notSaved()).toEqual(["recordBall"]));
    await settled();
    const shown = () => r.current.match!.innings![0]!.total_runs;
    expect(shown()).toBe(6);
    await doing(async () => read());
    await settled();
    expect(shown()).toBe(10);
  });

  it("one of them alone, all of it is taken", async () => {
    const r = await oneBall();
    await doing(() => r.current.handleAwardPenalty(PENALTY));
    await balls(r, 5, { runsScored: 0 });
    await bowl(r, "b2");
    await balls(r, 1, { runsScored: 0, extras: 1, extraType: "wide" });
    await balls(r, 2, { runsScored: 4 });
    await signalBack(r);
    expect(notSaved()).toEqual([]);
    expect(ballsStored()).toEqual([8]);
  });
});
