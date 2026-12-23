/**
 * The scoring screen's offline queue replayed through the real replay
 * dispatch (`replayActions`, the server actions and the engine), for the
 * structural actions whose meaning depends on what the server has by then.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const server: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => server.client,
}));
vi.mock("~/lib/push/notify", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/push/notify")>()),
  notifyFollowersAfter: vi.fn(),
}));
vi.mock("../../queries", () => ({
  getScoringState: vi.fn(),
  getMatch: vi.fn(async () => ({ data: null, error: null })),
  getTeamPlayers: vi.fn(),
}));
vi.mock("../../../teams/actions", () => ({
  createPlayerQuick: vi.fn(),
  addExistingPlayerQuick: vi.fn(),
}));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

import { replayActions } from "~/app/api/scoring/replay/dispatch";
import type { AppUser } from "~/lib/firebase/auth-types";
import {
  A,
  ADMIN,
  B,
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import type { InningsRow, MatchesRow } from "~/lib/firebase/types";
import { getDeadLetterActions, getPendingActions } from "~/lib/offline-queue";
import { applyLiveResync } from "~/lib/scoring-delta";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { getScoringState, getTeamPlayers } from "../../queries";
import { useScoring } from "./useScoring";

/** A one-over match, before its first ball, as the screen first reads it. */
const START = {
  match: {
    id: "M",
    status: "live",
    current_innings: 1,
    current_over: 0,
    current_ball: 0,
    overs_per_innings: 1,
    balls_per_over: 6,
    wickets_per_innings: 10,
    team1_id: "TA",
    team2_id: "TB",
    innings: [
      {
        id: "INN1",
        innings_number: 1,
        team_id: "TA",
        total_runs: 0,
        total_wickets: 0,
        total_balls: 0,
        batting_performances: [],
        bowling_performances: [],
      },
    ],
  },
  strikerId: null,
  nonStrikerId: null,
  bowlerId: null,
  lastOverBowlerId: null,
  thisOverDeliveries: [],
};

const squad = (team: string, ids: string[]) =>
  ids.map((id) => ({ id, team_id: team, user_id: id, user: { id, full_name: id } }));

let side: Stage2Side;

/** POST /api/scoring/replay, answered by the real dispatch over the engine. */
function routeToEngine() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const batch = JSON.parse(String(init.body)) as ReplayBatch;
      const out = await replayActions(
        server.client as ServerClient,
        batch.matchId,
        batch.actions,
      );
      return new Response(JSON.stringify({ v: 1, ...out }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
}

const storedMatch = () =>
  side.ds.all("matches").find((m) => m.id === "M") as unknown as MatchesRow;
const storedInnings = () =>
  (side.ds.all("innings") as unknown as InningsRow[])
    .map((i) => [i.innings_number, i.total_runs, i.total_balls, i.is_completed])
    .sort((a, b) => Number(a[0]) - Number(b[0]));

/**
 * `getScoringState` with the documents behind it (instant scoring's base),
 * read from the engine's store and built the way a reply's delta is.
 */
function engineState() {
  const innings = (
    side.ds.all("innings") as unknown as Array<InningsRow & { id: string }>
  ).find((i) => i.innings_number === 1)!;
  const shell = {
    ...START,
    match: { ...storedMatch(), ...START.match },
  };
  const names = new Map(
    [...A, ...B].map((id) => [id, { id, full_name: id }] as const),
  );
  const data = applyLiveResync(shell as never, [innings], [], names);
  return { data, base: { innings, overs: [] }, error: null };
}

type Screen = { current: ReturnType<typeof useScoring> };
const [BOWLER, OPENER1, OPENER2] = [B[10]!, A[0]!, A[1]!];

/** The openers, the bowler and the one over of the first innings: 12 runs. */
async function scoreFirstInnings(result: Screen) {
  await act(async () => {
    await result.current.handleConfirmBatsmen(OPENER1, OPENER2);
  });
  await act(async () => {
    await result.current.handleConfirmBowler(BOWLER);
  });
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await result.current.handleScore(BOWLER, OPENER1, OPENER2, {
        runsScored: 2,
      });
    });
  }
}

/** End innings, then the second innings' openers, bowler and a four. */
async function scoreEndAndNextBall(result: Screen) {
  await act(async () => {
    await result.current.handleEndInnings();
  });
  expect(result.current.match?.current_innings).toBe(2);
  await act(async () => {
    await result.current.handleConfirmBatsmen(B[0]!, B[1]!);
  });
  await act(async () => {
    await result.current.handleConfirmBowler(A[10]!);
  });
  await act(async () => {
    await result.current.handleScore(A[10]!, B[0]!, B[1]!, { runsScored: 4 });
  });
  expect(
    getPendingActions("M").find((a) => a.type === "endInnings")?.payload,
  ).toEqual({ inningsNumber: 1 });
}

/** The engine's match, the server client over it, and the screen's reads. */
function seed(overrides: Partial<MatchesRow> = {}) {
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  side = stage2Driver(
    syntheticTables({ overs_per_innings: 1, ...overrides }),
    true,
  );
  // Builds nothing: the match starts with an empty first innings.
  void new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  server.client = serverClientFor({
    ds: side.ds,
    db: null,
    getUser: async (): Promise<AppUser> => ({
      id: ADMIN,
      email: null,
      phone: null,
      user_metadata: {},
    }),
  });
  vi.mocked(getTeamPlayers).mockImplementation(async (team: string) => ({
    data: (team === "TA" ? squad("TA", A) : squad("TB", B)) as never,
    error: null,
  }));
  vi.mocked(getScoringState).mockResolvedValue({
    base: null,
    data: { ...START, match: { ...START.match, ...overrides } } as never,
    error: null,
  } as never);
}

describe("useScoring: offline queue replayed by the server", () => {
  beforeEach(() => seed());

  it("instant scoring offline: ends the innings a ball closed, scores the next, and replays", async () => {
    vi.mocked(getScoringState).mockResolvedValue(engineState() as never);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { result } = renderHook(() => useScoring("M"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await scoreFirstInnings(result);
    // Shown at once (predicted), with nothing left waiting for the server.
    expect(getPendingActions("M").every((a) => a.instant)).toBe(true);
    expect(result.current.isProcessing).toBe(false);
    await scoreEndAndNextBall(result);

    online.mockReturnValue(true);
    routeToEngine();
    await act(async () => {
      await result.current.flushOfflineQueue();
    });

    expect(getPendingActions("M")).toEqual([]);
    expect(getDeadLetterActions("M")).toEqual([]);
    expect(storedMatch()).toMatchObject({ status: "live", current_innings: 2 });
    expect(storedInnings()).toEqual([
      [1, 12, 6, true],
      [2, 4, 1, false],
    ]);
  });

  it("ends only the innings the scorer ended, after the last ball already did", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { result } = renderHook(() => useScoring("M"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    // No signal: the first innings, its last ball, End innings, and the
    // start of the second innings, all queued on the device.
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await scoreFirstInnings(result);
    await scoreEndAndNextBall(result);

    // Back online: the sixth ball closes the first innings on the server,
    // so the queued End innings has nothing left to end.
    online.mockReturnValue(true);
    routeToEngine();
    await act(async () => {
      await result.current.flushOfflineQueue();
    });

    expect(getPendingActions("M")).toEqual([]);
    expect(getDeadLetterActions("M")).toEqual([]);
    expect(storedMatch()).toMatchObject({ status: "live", current_innings: 2 });
    expect(storedInnings()).toEqual([
      [1, 12, 6, true],
      [2, 4, 1, false],
    ]);
  });
});

describe("useScoring: a capped over offline (max_balls_per_over)", () => {
  beforeEach(() => seed({ overs_per_innings: 2, max_balls_per_over: 8 }));

  it("offline, ends a capped over where the server ends it", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { result } = renderHook(() => useScoring("M"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => {
      await result.current.handleConfirmBatsmen(OPENER1, OPENER2);
    });
    await act(async () => {
      await result.current.handleConfirmBowler(BOWLER);
    });
    // Four wides and four dots: eight deliveries, the cap.
    const deliveries = [
      ...Array.from({ length: 4 }, () => ({ extras: 1, extraType: "wide" as const })),
      ...Array.from({ length: 4 }, () => ({ runsScored: 0 })),
    ];
    for (const event of deliveries) {
      await act(async () => {
        await result.current.handleScore(BOWLER, OPENER1, OPENER2, event);
      });
    }
    const first = () => result.current.match!.innings![0]!;
    expect(result.current.match).toMatchObject({ current_over: 1, current_ball: 0 });
    expect(first().total_balls).toBe(6);
    expect([result.current.strikerId, result.current.currentBowlerId]).toEqual([
      OPENER2,
      null,
    ]);
    await act(async () => {
      await result.current.handleConfirmBowler(B[9]!);
    });
    await act(async () => {
      await result.current.handleScore(B[9]!, OPENER2, OPENER1, { runsScored: 0 });
    });
    expect(first().total_balls).toBe(7);

    online.mockReturnValue(true);
    routeToEngine();
    await act(async () => {
      await result.current.flushOfflineQueue();
    });
    expect(getDeadLetterActions("M")).toEqual([]);
    expect(storedInnings()).toEqual([[1, 4, 7, false]]);
  });
});

describe("a phone's queue that names who bats and bowls", () => {
  beforeEach(() => seed({ overs_per_innings: 2, created_at: "2026-10-01T10:00:00.000Z" }));

  let sentBefore = 0;
  /** What the server answers to each: why it refused it, or that it is applied. */
  const send = async (...actions: Array<[type: string, payload: object]>) => {
    const { results } = await replayActions(
      server.client as ServerClient,
      "M",
      actions.map(([type, payload]) => ({ id: `queued-${(sentBefore += 1)}`, type, payload })) as never,
    );
    return results.map((r) => r.error ?? r.status);
  };
  const firstBall = () =>
    send(
      ["setBatsmen", { strikerId: OPENER1, nonStrikerId: OPENER2 }],
      ["setBowler", { bowlerId: BOWLER }],
      ["recordBall", { matchId: "M", bowlerId: BOWLER, batsmanId: OPENER1, nonStrikerId: OPENER2, event: { runsScored: 0 } }],
    );

  it("gives an over to somebody of the bowling side only", async () => {
    expect(await firstBall()).toEqual(["applied", "applied", "applied"]);
    await side.ds.insert("users", [{ id: "guest", full_name: "Guest" }]);
    const bowledBy = () => side.ds.all("overs").flatMap((o) => (o.balls as Array<{ bowler_id: string }>).map((b) => b.bowler_id));

    expect(await send(["reassignOverBowler", { bowlerId: "guest" }])).toEqual(["Add the player to the team's squad first."]);
    expect(await send(["reassignOverBowler", { bowlerId: A[8] }])).toEqual(["Selected bowler belongs to the batting team."]);
    expect(bowledBy()).toEqual([BOWLER]);
    expect(await send(["reassignOverBowler", { bowlerId: B[9] }])).toEqual(["applied"]);
    expect(bowledBy()).toEqual([B[9]]);
  });

  it("is saved for somebody taken out of the squad while it waited", async () => {
    for (const id of [A[8]!, B[9]!]) {
      await (server.client as ServerClient).from("team_players").delete().eq("user_id", id);
    }
    expect(side.ds.all("team_players").map((p) => p.user_id)).not.toContain(B[9]);
    expect(
      await send(["setBowler", { bowlerId: B[9] }], ["setBatsmen", { strikerId: A[8], nonStrikerId: OPENER2 }]),
    ).toEqual(["applied", "applied"]);
  });
});
