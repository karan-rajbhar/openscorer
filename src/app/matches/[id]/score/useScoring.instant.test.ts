import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_KEPT_ON_PHONE } from "./saving/queueing";
import { ballBehind } from "./fix-mistake";
import { useScoring } from "./useScoring";
import { getCachedMatchData } from "~/lib/offline-match-cache";
import { getScoringState, getTeamPlayers } from "../../queries";
import { recordBall, startMatch, undoLastBall } from "../../mutations";
import { createPlayerQuick } from "../../../teams/actions";
import { squadPlayerIdOf } from "~/lib/squad-player-id";
import {
  enqueueAction,
  getDeadLetterCount,
  getPendingActions,
  skipHeadAction,
  type AddSquadPlayerPayload,
  type AwardPenaltyPayload,
  type RetireBatterPayload,
  type UpdateBallPayload,
} from "~/lib/offline-queue";
import { keepMyPlayers, keptMyPlayers, noteMyPlayers } from "~/lib/my-players";
import { recentPlayers, rememberPlayer } from "~/lib/recent-players";
import { reportClientError } from "~/lib/report-error";
import {
  ballDocsAfter,
  battingWithCrease,
  bowlingWithBowler,
  checkBallArgs,
  editedBall,
  eventDocsAfter,
  newEventBall,
  penaltyFields,
  retirementFields,
} from "~/lib/firebase/scoring/ball-docs";
import { overDocId, type OversRow } from "~/lib/firebase/scorecard";
import type { InningsRow, MatchesRow } from "~/lib/firebase/types";
import { applyLiveResync, type ScoringDelta } from "~/lib/scoring-delta";
import { recordBallArgsOf } from "~/lib/scoring-prediction";
import type { ReplayBatch, ReplayBatchAction } from "~/lib/scoring-replay/protocol";
import { sameScoreBasis, scoreBasisOf } from "~/lib/score-basis";
import { friendlyError } from "../../errors";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: vi.fn() }));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));

vi.mock("../../queries", () => ({
  getScoringState: vi.fn(),
  getMatch: vi.fn(async () => ({ data: null, error: null })),
  getTeamPlayers: vi.fn(),
}));

vi.mock("../../mutations", () => ({
  startMatch: vi.fn(),
  recordBall: vi.fn(),
  updateBall: vi.fn(),
  undoLastBall: vi.fn(),
  setCurrentBatsmen: vi.fn(),
  setCurrentBowler: vi.fn(),
  endInnings: vi.fn(),
  startSuperOver: vi.fn(),
  retirePlayer: vi.fn(),
  awardTeamPenalty: vi.fn(),
  reassignCurrentOverBowler: vi.fn(),
}));

vi.mock("../../../teams/actions", () => ({
  createPlayerQuick: vi.fn(),
  addExistingPlayerQuick: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

import { toast } from "sonner";

const M = "1523c4af-11e9-40bb-90f3-c8bf28db670d";
const INN = "inn-1";
const T1 = "team-1";
const T2 = "team-2";
const NOW = "2026-10-19T10:00:00.000Z";

const batter = (id: string, pos: number, striker: boolean) => ({
  user_id: id,
  batting_position: pos,
  runs_scored: 0,
  balls_faced: 0,
  minutes_batted: 0,
  fours: 0,
  sixes: 0,
  is_out: false,
  dismissal_type: null,
  bowler_id: null,
  fielder_id: null,
  is_current_batsman: true,
  is_striker: striker,
});

const bowler = (id: string, current: boolean) => ({
  user_id: id,
  overs_bowled: 0,
  balls_bowled: 0,
  runs_conceded: 0,
  wickets_taken: 0,
  maidens: 0,
  wides: 0,
  no_balls: 0,
  is_current_bowler: current,
});

const MATCH = {
  id: M,
  status: "live",
  current_innings: 1,
  team1_id: T1,
  team2_id: T2,
  balls_per_over: 6,
  overs_per_innings: 20,
  wickets_per_innings: 10,
  max_balls_per_over: null,
  last_ball_seq: null,
};

function freshInnings(): InningsRow & { id: string } {
  return {
    id: INN,
    match_id: M,
    team_id: T1,
    innings_number: 1,
    total_runs: 0,
    total_wickets: 0,
    total_overs: 0,
    total_balls: 0,
    extras_total: 0,
    extras_byes: 0,
    extras_leg_byes: 0,
    extras_wides: 0,
    extras_no_balls: 0,
    extras_penalties: 0,
    extras_bonuses: 0,
    is_completed: false,
    target_runs: null,
    created_at: NOW,
    updated_at: NOW,
    batting: [batter("p1", 1, true), batter("p2", 2, false)],
    bowling: [bowler("b1", true)],
    fall_of_wickets: [],
    partnerships: [],
    last_ball: null,
    last_over_bowler_id: null,
    last_ball_seq: 0,
  };
}

/** Names the server has (x9: someone the other scorer added to a squad). */
const NAMES = new Map(
  ["p1", "p2", "p3", "b1", "b2", "x9"].map((id) => [
    id,
    { id, full_name: `Player ${id}` },
  ]),
);

const squad = (team: string, ids: string[]) =>
  ids.map((id) => ({
    id: `${team}-${id}`,
    team_id: team,
    user_id: id,
    user: { id, full_name: `Player ${id}` },
  }));

/** `getScoringState` for the server's documents (built the way a delta is). */
function scoringStateOf(innings: InningsRow & { id: string }, overs: OversRow[]) {
  const shell = {
    match: {
      ...MATCH,
      innings: [{ id: INN, innings_number: 1, team_id: T1, total_balls: 0 }],
    },
    strikerId: null,
    nonStrikerId: null,
    bowlerId: null,
    lastOverBowlerId: null,
    thisOverDeliveries: [] as unknown[],
  };
  const snapshot = applyLiveResync(
    shell,
    [innings],
    overs.map((o) => [o.id, o] as const),
    NAMES,
  )!;
  return { data: snapshot, base: { innings, overs }, error: null };
}

const retire = (inn: InningsRow, p: RetireBatterPayload) =>
  retirementFields(inn, p.playerId, p.type, p.reason);
const penalty = (inn: InningsRow, p: AwardPenaltyPayload) =>
  penaltyFields(inn, p.runs, p.type, p.reason);

/**
 * A stand-in for the server: its own copy of the documents, changed by the
 * engine's functions (with its own ids and clock), answering the replay
 * route with the documents it committed.
 */
class FakeServer {
  innings = freshInnings();
  overs: OversRow[] = [];
  /** Per action: undefined applies it; a string fails it with that error. */
  fail: (a: ReplayBatchAction) => string | undefined = () => undefined;
  /** Changes the committed innings before it is answered (a drift). */
  tamper: ((inn: InningsRow & { id: string }) => void) | null = null;
  batches: ReplayBatch[] = [];
  /** Players put in a squad through the queue, in the order they came. */
  squad: AddSquadPlayerPayload[] = [];
  /** `fail`'s errors are refusals by the rules (final), not passing failures. */
  refuses = false;
  /** Hold replies until `release()` (to look at the screen meanwhile). */
  hold = false;
  private waiting: Array<() => void> = [];
  private n = 0;
  /** Ids of the actions applied: a resent one is a duplicate, as on the server. */
  private applied = new Set<string>();

  release() {
    const w = this.waiting;
    this.waiting = [];
    for (const r of w) r();
  }

  state() {
    return scoringStateOf(this.innings, this.overs);
  }

  /** Server states before each ball, for its undo. */
  private history: Array<{ innings: InningsRow & { id: string }; overs: OversRow[] }> = [];

  /** A ball recorded by someone else (a co-scorer), not through this screen. */
  recordElsewhere(payload: Record<string, unknown>) {
    this.apply({ id: `other-${Math.random()}`, type: "recordBall", payload });
  }

  private apply(a: ReplayBatchAction): ScoringDelta | null {
    if (a.type === "undoLastBall") {
      const prev = this.history.pop()!;
      // As the engine: a ball's number is never given again.
      const seq = this.innings.last_ball_seq;
      this.innings = { ...prev.innings, last_ball_seq: seq };
      this.overs = prev.overs;
      this.tamper?.(this.innings);
      // Like the real route: an undo answers without its documents.
      return null;
    }
    if (a.type === "recordBall") {
      this.history.push({ innings: this.innings, overs: this.overs });
    }
    const now = `2026-10-19T10:00:${String((this.n += 1)).padStart(2, "0")}.000Z`;
    if (a.type === "recordBall") {
      const args = recordBallArgsOf(M, a.payload as never);
      const checked = checkBallArgs(args);
      if (!checked.ok) throw new Error(checked.code);
      const over = Math.floor((this.innings.total_balls ?? 0) / 6);
      const id = overDocId(INN, over);
      const docs = ballDocsAfter({
        match: MATCH as unknown as MatchesRow,
        innings: this.innings,
        overDoc: this.overs.find((o) => o.id === id) ?? null,
        args,
        checked: checked.checked,
        ballRandom: `srv${this.n}`,
        now,
      })!;
      this.innings = { ...this.innings, ...docs.inningsPatch };
      const overDoc = { ...docs.overDoc, id };
      this.overs = [...this.overs.filter((o) => o.id !== id), overDoc];
      this.tamper?.(this.innings);
      return {
        match: MATCH as never,
        innings: [this.innings],
        overs: [overDoc],
      };
    }
    if (a.type === "retireBatter" || a.type === "awardPenalty") {
      // As the server logs them; applied by the functions the event tests
      // check against its recompute (scoring/event-docs.test.ts).
      this.history.push({ innings: this.innings, overs: this.overs });
      const fields =
        a.type === "retireBatter"
          ? retire(this.innings, a.payload as RetireBatterPayload)
          : penalty(this.innings, a.payload as AwardPenaltyPayload);
      const event = newEventBall(MATCH as never, this.innings, fields, now, `srv${this.n}`);
      const id = overDocId(INN, event.over_number);
      const docs = eventDocsAfter({
        match: MATCH as unknown as MatchesRow,
        innings: this.innings,
        overDoc: this.overs.find((o) => o.id === id) ?? null,
        event,
        now,
      })!;
      this.innings = { ...this.innings, ...docs.inningsPatch };
      const overDoc = { ...docs.overDoc, id };
      this.overs = [...this.overs.filter((o) => o.id !== id), overDoc];
      return { match: MATCH as never, innings: [this.innings], overs: [overDoc] };
    }
    if (a.type === "setBowler") {
      const next = bowlingWithBowler(
        this.innings.bowling ?? [],
        (a.payload as { bowlerId: string }).bowlerId,
      );
      if (next) this.innings = { ...this.innings, bowling: next };
      return { match: MATCH as never, innings: [this.innings], overs: [] };
    }
    if (a.type === "setBatsmen") {
      const { strikerId, nonStrikerId } = a.payload as { strikerId: string; nonStrikerId: string };
      const next = battingWithCrease(this.innings.batting ?? [], strikerId, nonStrikerId);
      if (next) this.innings = { ...this.innings, batting: next };
      return { match: MATCH as never, innings: [this.innings], overs: [] };
    }
    if (a.type === "updateBall") {
      // The ball alone: the figures are the engine's (rpc/update-ball.test.ts).
      const edit = a.payload as UpdateBallPayload;
      this.overs = this.overs.map((o) => ({
        ...o,
        balls: o.balls.map((b) => (b.id === edit.ballId ? (editedBall(b as never, edit) as typeof b) : b)),
      }));
      return { match: MATCH as never, innings: [this.innings], overs: this.overs };
    }
    throw new Error(`unexpected ${a.type}`);
  }

  install() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        expect(url).toBe("/api/scoring/replay");
        const batch = JSON.parse(String(init.body)) as ReplayBatch;
        this.batches.push(batch);
        if (this.hold) await new Promise<void>((r) => this.waiting.push(r));
        const results = [];
        const deltas: Array<ScoringDelta | null> = [];
        for (const action of batch.actions) {
          if (this.applied.has(action.id)) {
            // Like the real route: a duplicate's documents are unknown.
            results.push({ id: action.id, status: "duplicate" });
            deltas.push(null);
            continue;
          }
          // As the engine: an action entered against a score that has
          // moved on (another phone scored meanwhile) is refused.
          const now = scoreBasisOf(this.innings);
          if (action.basis && now && !sameScoreBasis(action.basis, now)) {
            results.push({
              id: action.id,
              status: "failed",
              code: "action_refused",
              error: friendlyError("scored_elsewhere"),
            });
            break;
          }
          const error = this.fail(action);
          if (error) {
            results.push({
              id: action.id,
              status: "failed",
              code: this.refuses ? "action_refused" : "action_failed",
              error,
            });
            break;
          }
          if (action.type === "addSquadPlayer") {
            // As the route: put in the squad, no scoring document written.
            this.squad.push(action.payload as AddSquadPlayerPayload);
            this.applied.add(action.id);
            results.push({ id: action.id, status: "applied" });
            continue;
          }
          deltas.push(this.apply(action));
          this.applied.add(action.id);
          results.push({ id: action.id, status: "applied" });
        }
        const last = deltas.at(-1);
        const delta = last && !deltas.includes(null)
          ? {
              match: last.match,
              innings: [this.innings],
              overs: this.overs.filter((o) =>
                deltas.some((d) => d!.overs.some((w) => w.id === o.id)),
              ),
            }
          : null;
        return new Response(JSON.stringify({ v: 1, results, delta }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  }
}

const currentInnings = (match: { innings?: unknown[] } | null) =>
  match?.innings?.[0] as
    | { total_runs: number; total_balls: number; total_wickets: number }
    | undefined;

describe("useScoring: instant scoring", () => {
  let server: FakeServer;

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    server = new FakeServer();
    server.install();
    vi.mocked(getTeamPlayers).mockImplementation(async (team: string) => ({
      data: team === T1 ? squad(T1, ["p1", "p2", "p3"]) : squad(T2, ["b1", "b2"]),
      error: null,
    }));
    vi.mocked(getScoringState).mockImplementation(async () => server.state() as never);
  });

  async function open(options?: Parameters<typeof useScoring>[1]) {
    const hook = renderHook(() => useScoring(M, options));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  }

  it("shows a ball at once and saves it in the background", async () => {
    const { result } = await open();
    server.hold = true;

    await act(async () => {
      const res = await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
      expect(res.error).toBeNull();
    });
    // On screen before the server has answered.
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    expect(result.current.lastBalls).toEqual(["4"]);
    expect(result.current.isProcessing).toBe(false);
    expect(server.batches).toHaveLength(1);
    expect(server.batches[0]!.actions[0]).toMatchObject({ type: "recordBall" });
    expect(recordBall).not.toHaveBeenCalled();

    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await waitFor(() => expect(result.current.isSaving).toBe(false));
    // The confirmed state is the server's (its ball id), same figures.
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    expect(result.current.rawDeliveries[0]!.id).toContain("~srv");
    expect(reportClientError).not.toHaveBeenCalled();
    // The reply's documents were enough: no re-read.
    expect(getScoringState).toHaveBeenCalledTimes(1);
  });

  describe("when the phone's storage does not answer", () => {
    /** An IndexedDB whose open never answers (an iPhone back from sleep). */
    const hangingIndexedDb = () => {
      // A real request that no event ever comes to.
      const open = vi.fn(() => new IDBOpenDBRequest());
      vi.stubGlobal("indexedDB", { open });
      return open;
    };

    it("opens from the server at once, without waiting for it", async () => {
      hangingIndexedDb();
      const hook = renderHook(() => useScoring(M));
      // The server is asked straight away, not after the storage gave up.
      await waitFor(() => expect(getScoringState).toHaveBeenCalledTimes(1), {
        timeout: 500,
      });
      // And the screen shows within a moment, storage or no storage.
      await waitFor(() => expect(hook.result.current.loading).toBe(false), {
        timeout: 2500,
      });
      expect(hook.result.current.match?.id).toBe(M);
    });

    it("still scores and saves", async () => {
      hangingIndexedDb();
      const hook = renderHook(() => useScoring(M));
      await waitFor(() => expect(hook.result.current.loading).toBe(false), {
        timeout: 2500,
      });
      await act(async () => {
        const res = await hook.result.current.handleScore("b1", "p1", "p2", {
          runsScored: 4,
        });
        expect(res.error).toBeNull();
      });
      expect(currentInnings(hook.result.current.match)?.total_runs).toBe(4);
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.innings.total_runs).toBe(4);
    });
  });

  it("asks the server who may score with its first read of the state, and only then", async () => {
    vi.mocked(getScoringState).mockImplementation(
      async (_id, options) =>
        ({
          ...server.state(),
          ...(options?.access ? { access: { uid: "u1", canScore: true } } : {}),
        }) as never,
    );
    const { result } = await open();
    expect(getScoringState).toHaveBeenCalledTimes(1);
    expect(getScoringState).toHaveBeenCalledWith(M, { access: true });
    expect(result.current.access).toEqual({ uid: "u1", canScore: true });

    // A later read of the state does not ask again.
    await act(async () => {
      await result.current.syncFromDb();
    });
    expect(vi.mocked(getScoringState).mock.calls[1]).toEqual([M, undefined]);
    expect(result.current.access).toEqual({ uid: "u1", canScore: true });
  });

  it("asks again once the answer is five minutes old, so someone taken off the match does not keep the keypad", async () => {
    let canScore = true;
    vi.mocked(getScoringState).mockImplementation(
      async (_id, options) =>
        ({
          ...server.state(),
          ...(options?.access ? { access: { uid: "u1", canScore } } : {}),
        }) as never,
    );
    const { result } = await open();
    expect(result.current.access).toEqual({ uid: "u1", canScore: true });
    // The match's owner takes this scorer off it meanwhile.
    canScore = false;
    const clock = vi.spyOn(Date, "now");
    try {
      const opened = Date.now();
      clock.mockReturnValue(opened + 4 * 60_000);
      await act(async () => {
        await result.current.syncFromDb();
      });
      expect(result.current.access).toEqual({ uid: "u1", canScore: true });
      clock.mockReturnValue(opened + 6 * 60_000);
      await act(async () => {
        await result.current.syncFromDb();
      });
      expect(result.current.access).toEqual({ uid: "u1", canScore: false });
    } finally {
      clock.mockRestore();
    }
  });

  it("asks again at once when the server refuses what this screen sent", async () => {
    let canScore = true;
    vi.mocked(getScoringState).mockImplementation(
      async (_id, options) =>
        ({
          ...server.state(),
          ...(options?.access ? { access: { uid: "u1", canScore } } : {}),
        }) as never,
    );
    const { result } = await open();
    canScore = false;
    server.refuses = true;
    server.fail = () => "Only this match's scorers can score it";
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    await waitFor(() =>
      expect(result.current.access).toEqual({ uid: "u1", canScore: false }),
    );
  });

  it("asks again when the read that asked got no answer at all", async () => {
    vi.mocked(getScoringState).mockRejectedValueOnce(new Error("Failed to fetch"));
    const hook = renderHook(() => useScoring(M));
    await waitFor(() => expect(getScoringState).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    await act(async () => {
      await hook.result.current.syncFromDb();
    });
    expect(vi.mocked(getScoringState).mock.calls.at(-1)).toEqual([M, { access: true }]);
  });

  it("asks again when the server could not say who was asking", async () => {
    const { result } = await open();
    expect(result.current.access).toBeNull();
    await act(async () => {
      await result.current.syncFromDb();
    });
    expect(vi.mocked(getScoringState).mock.calls[1]).toEqual([M, { access: true }]);
  });

  describe("a player missing from the squad", () => {
    const bowlingMatch = () =>
      ({ ...MATCH, innings: [{ innings_number: 1, team_id: T1 }] }) as never;

    it("is in the squad and can bowl at once, the addition sent ahead of the over that names them", async () => {
      const { result } = await open();
      server.hold = true;
      let added: { data: { user_id: string } | null } | null = null;
      await act(async () => {
        added = (await result.current.handleAddPlayerInline(
          "bowling",
          "  Sam   Lee ",
          bowlingMatch(),
        )) as typeof added;
      });
      const id = added!.data!.user_id;
      // The id the server will work out for this request, known here already.
      expect(id).toBe(await squadPlayerIdOf(T2, getPendingActions(M)[0]!.queueId));
      // In the squad on screen, before the server has answered; nothing waits.
      expect(result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toContain(
        "Sam Lee",
      );
      expect(result.current.isProcessing).toBe(false);
      expect(createPlayerQuick).not.toHaveBeenCalled();

      // And a ball is scored meanwhile, as ever.
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
      });
      expect(currentInnings(result.current.match)?.total_runs).toBe(4);

      await act(async () => {
        server.hold = false;
        server.release();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      await waitFor(() => expect(result.current.isSaving).toBe(false));
      // In the order they were made: the player first.
      const types = server.batches.flatMap((b) => b.actions.map((a) => a.type));
      expect(types).toEqual(["addSquadPlayer", "recordBall"]);
      expect(server.squad).toEqual([
        { teamId: T2, userId: id, name: "Sam Lee", isNew: true },
      ]);
      expect(server.innings.total_runs).toBe(4);
      // Nothing had to be read again, and nothing was announced as offline work.
      expect(getScoringState).toHaveBeenCalledTimes(1);
      expect(toast.success).not.toHaveBeenCalled();
      expect(reportClientError).not.toHaveBeenCalled();
    });

    it("shows and sends a pasted name without the phone number in it, and asks for one when there is nothing else", async () => {
      const { result } = await open();
      const add = (name: string) =>
        act(async () => void (await result.current.handleAddPlayerInline("bowling", name, bowlingMatch())));
      await add("98765 43210");
      expect(toast.error).toHaveBeenCalledWith("Enter the player's name");
      expect(result.current.bowlingTeamPlayers).toHaveLength(2);
      await add("Asha Rao 98765 43210");
      expect(result.current.bowlingTeamPlayers.at(-1)?.user?.full_name).toBe("Asha Rao");
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.squad.map((p) => p.name)).toEqual(["Asha Rao"]);
    });

    it("stays in the squad on screen when the squads are read again before the addition was sent", async () => {
      const { result } = await open();
      server.hold = true;
      await act(async () => {
        await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
      });
      // The server's squads, which do not have the player yet.
      await act(async () => {
        await result.current.loadPlayers(bowlingMatch());
      });
      expect(result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toEqual([
        "Player b1",
        "Player b2",
        "Sam Lee",
      ]);
      await act(async () => {
        server.hold = false;
        server.release();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    });

    it("is not taken off the screen by a read of the squads that began before the server had them", async () => {
      const { result } = await open();
      // A read of the squads on its way (an innings break, say)...
      let answer: (v: unknown) => void = () => undefined;
      vi.mocked(getTeamPlayers).mockImplementationOnce(
        () => new Promise((resolve) => (answer = resolve)) as never,
      );
      let reading: Promise<void> = Promise.resolve();
      act(() => {
        reading = result.current.loadPlayers(bowlingMatch());
      });
      // ...the player is added and the addition sent meanwhile...
      await act(async () => {
        await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.squad.map((p) => p.name)).toEqual(["Sam Lee"]);
      // ...and the older read comes back without them.
      await act(async () => {
        answer({ data: squad(T1, ["p1", "p2", "p3"]), error: null });
        await reading;
      });
      expect(result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toContain(
        "Sam Lee",
      );

      // A read that began after the server had them is its word: here the
      // player was taken out of the squad again from the other phone.
      await new Promise((r) => setTimeout(r, 5));
      await act(async () => {
        await result.current.loadPlayers(bowlingMatch());
      });
      expect(
        result.current.bowlingTeamPlayers.map((p) => p.user?.full_name),
      ).not.toContain("Sam Lee");
    });

    it("says so, and reads the squads again, when an addition queued in offline mode is given up", async () => {
      const { result } = await open();
      const squadReads = vi.mocked(getTeamPlayers).mock.calls.length;
      // Queued the way offline-mode work is (not shown at once).
      enqueueAction(M, "addSquadPlayer", {
        teamId: T2,
        userId: "u-ravi",
        name: "Ravi Kumar",
        isNew: false,
      });
      server.refuses = true;
      server.fail = () => "Only an admin of a team this player is in can add them";
      await act(async () => {
        await result.current.flushOfflineQueue();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/^Ravi Kumar could not be added to the squad: Only an admin/),
      );
      expect(vi.mocked(getTeamPlayers).mock.calls.length).toBeGreaterThan(squadReads);
    });

    it("reads the squads again when someone is bowling whom this screen does not know", async () => {
      const hook = await open();
      expect(hook.result.current.currentBowlerId).toBe("b1");
      const squadReads = vi.mocked(getTeamPlayers).mock.calls.length;
      // The other scorer added a bowler from their phone, and they bowl.
      server.innings = {
        ...server.innings,
        bowling: [bowler("b1", false), bowler("x9", true)],
      };
      vi.mocked(getTeamPlayers).mockImplementation(async (team: string) => ({
        data: team === T1 ? squad(T1, ["p1", "p2", "p3"]) : squad(T2, ["b1", "b2", "x9"]),
        error: null,
      }));
      await act(async () => {
        await hook.result.current.syncFromDb();
      });
      expect(hook.result.current.currentBowlerId).toBe("x9");
      // Both squads read again, behind the screen, and the bowler can be
      // found in the list.
      await waitFor(() =>
        expect(hook.result.current.bowlingTeamPlayers.map((p) => p.user_id)).toContain(
          "x9",
        ),
      );
      expect(vi.mocked(getTeamPlayers).mock.calls.length).toBe(squadReads + 2);
      // Known now: showing them again reads nothing.
      await act(async () => {
        await hook.result.current.syncFromDb();
      });
      expect(vi.mocked(getTeamPlayers).mock.calls.length).toBe(squadReads + 2);
    });

    it("is still in the squad when the screen is opened again without signal before they were sent", async () => {
      const first = await open();
      first.unmount();
      // The addition is in the queue (kept the moment it is made), but the
      // device's copy of the squads is from before it: a slow or full
      // storage keeps the queue and loses the copy.
      enqueueAction(
        M,
        "addSquadPlayer",
        { teamId: T2, userId: "u-sam", name: "Sam Lee", isNew: true },
        undefined,
        { instant: true },
      );
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

      // The page reloaded with no signal: it opens from that copy.
      vi.mocked(getScoringState).mockRejectedValue(new Error("Failed to fetch"));
      const again = await open();
      expect(again.result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toEqual([
        "Player b1",
        "Player b2",
        "Sam Lee",
      ]);
    });

    it("can be added without signal, and reaches the server when it is back", async () => {
      const { result } = await open();
      const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await act(async () => {
        const res = await result.current.handleAddPlayerInline(
          "bowling",
          "Sam Lee",
          bowlingMatch(),
        );
        expect(res?.error).toBeNull();
      });
      expect(result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toContain(
        "Sam Lee",
      );
      expect(server.batches).toHaveLength(0);
      expect(getPendingActions(M).map((a) => a.type)).toEqual(["addSquadPlayer"]);

      online.mockReturnValue(true);
      await act(async () => {
        await result.current.flushOfflineQueue();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.squad.map((p) => p.name)).toEqual(["Sam Lee"]);
    });

    it.each([
      ["", true],
      [", also when the over before is not at hand", false],
    ])("bowls without signal in the middle of an over, and is checked against the score%s", async (_, overBefore) => {
      // One over and a ball of the next are bowled, all of it saved.
      const first = await open();
      let { result } = first;
      const play = async (bowlerId: string, striker: string, other: string, runs: number) => {
        await act(async () => {
          await result.current.handleScore(bowlerId, striker, other, { runsScored: runs });
        });
        await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      };
      for (let i = 0; i < 6; i += 1) await play("b1", "p1", "p2", 0);
      await act(async () => {
        await result.current.handleConfirmBowler("b2");
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      await play("b2", "p2", "p1", 2);
      if (!overBefore) {
        first.unmount();
        localStorage.clear();
        vi.mocked(getScoringState).mockImplementation(async () => {
          const state = server.state();
          return { ...state, base: { ...state.base, overs: state.base.overs.slice(-1) } } as never;
        });
        result = (await open()).result;
      }

      // The signal goes; a new player takes the over on.
      const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      let id = "";
      await act(async () => {
        const res = await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
        id = res!.data!.user_id!;
      });
      await act(async () => {
        await result.current.handleConfirmBowler(id);
      });
      await act(async () => {
        await result.current.handleScore(id, "p2", "p1", { runsScored: 1 });
      });
      const basis = { innings: 1, balls: 7, runs: 2, wickets: 0 };
      expect(getPendingActions(M)).toMatchObject([
        { type: "addSquadPlayer" },
        { type: "setBowler", basis },
        { type: "recordBall", basis },
      ]);

      // The other scorer scored that delivery meanwhile: it is not on twice.
      server.recordElsewhere({
        matchId: M,
        bowlerId: "b2",
        batsmanId: "p2",
        nonStrikerId: "p1",
        event: { runsScored: 0 },
      });
      online.mockReturnValue(true);
      await act(async () => {
        await result.current.flushOfflineQueue();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.innings).toMatchObject({ total_balls: 8, total_runs: 2 });
      expect(getDeadLetterCount(M)).toBe(2);
    });

    it("bowls or bats at once, by the tap that takes them from the other side's squad", async () => {
      const { result } = await open();
      // The tap goes on with the handlers it began with.
      const tap = result.current;
      await act(async () => {
        await tap.handleAddPlayerInline("bowling", "Player p3", bowlingMatch(), "p3");
        expect((await tap.handleConfirmBowler("p3")).error).toBeNull();
        await tap.handleAddPlayerInline("batting", "Player b2", bowlingMatch(), "b2");
        expect((await tap.handleConfirmBatsmen("p1", "b2")).error).toBeNull();
      });
      expect(result.current.currentBowlerId).toBe("p3");
      expect(result.current.nonStrikerId).toBe("b2");
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("adds someone who has a profile under their own id", async () => {
      const { result } = await open();
      await act(async () => {
        const res = await result.current.handleAddPlayerInline(
          "batting",
          "Ravi Kumar",
          bowlingMatch(),
          "u-ravi",
        );
        expect(res?.data).toEqual({ user_id: "u-ravi", full_name: "Ravi Kumar" });
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.squad).toEqual([
        { teamId: T1, userId: "u-ravi", name: "Ravi Kumar", isNew: false },
      ]);
      expect(result.current.battingTeamPlayers.map((p) => p.user_id)).toContain("u-ravi");
    });

    it("leaves the squad as the server has it when the addition is refused", async () => {
      const { result } = await open();
      server.refuses = true;
      server.fail = (a) =>
        a.type === "addSquadPlayer" ? "Only an admin of a team this player is in can add them" : undefined;
      const squadReads = vi.mocked(getTeamPlayers).mock.calls.length;
      await act(async () => {
        await result.current.handleAddPlayerInline("bowling", "Ravi Kumar", bowlingMatch(), "u-ravi");
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      await waitFor(() =>
        expect(result.current.bowlingTeamPlayers.map((p) => p.user_id)).not.toContain("u-ravi"),
      );
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("Only an admin of a team this player is in can add them"),
      );
      // The squads were read again from the server.
      expect(vi.mocked(getTeamPlayers).mock.calls.length).toBeGreaterThan(squadReads);
    });

    describe("whom the server never got", () => {
      const inSquad = (hook: Awaited<ReturnType<typeof open>>) =>
        hook.result.current.bowlingTeamPlayers.map((p) => p.user?.full_name);

      /** Added while a ball is on its way that the other scorer has saved already. */
      async function givenUp(meanwhile = () => undefined as unknown) {
        const hook = await open();
        keepMyPlayers("me", []);
        server.hold = true;
        await act(async () => {
          await hook.result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
        });
        await act(async () => {
          const added = await hook.result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
          // As the picker does.
          const sam = { id: added!.data!.user_id, name: "Sam Lee" };
          rememberPlayer(sam);
          noteMyPlayers([sam], "Lions");
        });
        expect(inSquad(hook)).toContain("Sam Lee");
        expect(keptMyPlayers("me")?.players).toHaveLength(1);
        server.recordElsewhere({ matchId: M, bowlerId: "b1", batsmanId: "p1", nonStrikerId: "p2", event: { runsScored: 2 } });
        meanwhile();
        await act(async () => {
          server.hold = false;
          server.release();
        });
        await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
        await waitFor(() => expect(hook.result.current.isSaving).toBe(false));
        expect(getDeadLetterCount(M)).toBe(2);
        return hook;
      }

      it("is offered nowhere any more, whether the squads can be read again or not", async () => {
        const hook = await givenUp(() =>
          vi.mocked(getTeamPlayers).mockRejectedValue(new TypeError("Failed to fetch")),
        );
        expect(inSquad(hook)).toEqual(["Player b1", "Player b2"]);
        expect(recentPlayers()).toEqual([]);
        expect(keptMyPlayers("me")?.players).toEqual([]);
      });

      it("is back in the squad once it is sent again and the server has them", async () => {
        const hook = await givenUp();
        vi.mocked(getTeamPlayers).mockImplementation(async (team: string) => ({
          data: [
            ...(team === T1 ? squad(T1, ["p1", "p2", "p3"]) : squad(T2, ["b1", "b2"])),
            ...server.squad.filter((p) => p.teamId === team).map((p) => ({ id: p.userId, team_id: team, user_id: p.userId, user: { id: p.userId, full_name: p.name } })),
          ],
          error: null,
        }));
        await act(async () => {
          await hook.result.current.handleResendDeadLetters();
        });
        await waitFor(() => expect(inSquad(hook)).toEqual(["Player b1", "Player b2", "Sam Lee"]));
      });

      it("is not in the squad of a page opened without signal, when no page was open as they were given up", async () => {
        const first = await open();
        vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
        await act(async () => {
          await first.result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
        });
        first.unmount();
        // As the app does with what is refused while it sends for a closed match.
        skipHeadAction(M);
        const again = await open();
        expect(inSquad(again)).toEqual(["Player b1", "Player b2"]);
      });

      it("leaves the squad when the scorer throws the addition away, not the other side's", async () => {
        const hook = await open();
        enqueueAction(M, "addSquadPlayer", { teamId: T2, userId: "p3", name: "Player p3", isNew: false });
        await act(async () => {
          await hook.result.current.loadPlayers(bowlingMatch());
        });
        expect(inSquad(hook)).toContain("Player p3");
        server.fail = () => "Something went wrong";
        await act(async () => {
          await hook.result.current.flushOfflineQueue();
        });
        vi.mocked(getTeamPlayers).mockRejectedValue(new TypeError("Failed to fetch"));
        await act(async () => {
          await hook.result.current.handleSkipHeadAction();
        });
        expect(getPendingActions(M)).toHaveLength(0);
        expect(inSquad(hook)).toEqual(["Player b1", "Player b2"]);
        expect(hook.result.current.battingTeamPlayers.map((p) => p.user_id)).toContain("p3");
      });
    });

    it("is not taken back by Undo without signal: the ball before it is", async () => {
      const { result } = await open();
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
      });
      await act(async () => {
        await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
      });
      expect(getPendingActions(M).map((a) => a.type)).toEqual(["recordBall", "addSquadPlayer"]);
      await act(async () => {
        await result.current.handleUndo();
      });
      // The player stays in the squad and queued; the ball is gone.
      expect(getPendingActions(M).map((a) => a.type)).toEqual(["addSquadPlayer"]);
      expect(result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toContain(
        "Sam Lee",
      );
    });

    // The phone app is no browser: it has no WebCrypto to work the id out with.
    it("is there at once without signal in the phone app too", async () => {
      const { result } = await open();
      vi.stubGlobal("crypto", undefined);
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await act(async () => {
        const res = await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
        expect(res?.data?.user_id).toBeTruthy();
      });
      expect(result.current.bowlingTeamPlayers.map((p) => p.user?.full_name)).toContain("Sam Lee");
      expect(getPendingActions(M).map((a) => a.type)).toEqual(["addSquadPlayer"]);
    });

    it("is asked of the server when the phone's storage is full, and never leaves the screen locked", async () => {
      const { result } = await open();
      fillStorageWithNothingToFree();
      vi.mocked(createPlayerQuick).mockRejectedValueOnce(new TypeError("Failed to fetch"));
      await act(async () => {
        const res = await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
        expect(res).toBeNull();
      });
      expect(toast.error).toHaveBeenCalledWith("Could not reach the server. Try again.");
      // Before, a throw here left the scoring screen locked until a reload.
      expect(result.current.isProcessing).toBe(false);

      vi.mocked(createPlayerQuick).mockResolvedValueOnce({
        data: { user_id: "srv-1", full_name: "Sam Lee" },
        error: null,
      } as never);
      await act(async () => {
        await result.current.handleAddPlayerInline("bowling", "Sam Lee", bowlingMatch());
      });
      // Under a request id: asked again after no answer, it is one player.
      expect(vi.mocked(createPlayerQuick).mock.calls.at(-1)).toEqual([
        T2,
        "Sam Lee",
        M,
        expect.stringMatching(/^[\w-]{8,64}$/),
      ]);
      expect(result.current.bowlingTeamPlayers.map((p) => p.user_id)).toContain("srv-1");
      expect(getPendingActions(M)).toHaveLength(0);
    });
  });

  describe("who may bat and bowl", () => {
    it("is somebody of that side's squad: nobody else is sent", async () => {
      const { result } = await open();
      const sent = async (work: () => Promise<{ error: string | null } | null>) => {
        let error: string | null | undefined;
        await act(async () => {
          error = (await work())?.error;
        });
        await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
        return error ?? server.batches.at(-1)?.actions[0]?.payload;
      };
      expect(await sent(() => result.current.handleConfirmBatsmen("p1", "b2"))).toBe("A player of the bowling side cannot bat");
      expect(await sent(() => result.current.handleConfirmBowler("p3"))).toBe("A player of the batting side cannot bowl");
      const gone = "Not in the squad any more. Choose somebody else";
      expect(await sent(() => result.current.handleConfirmBatsmen("p1", "x9"))).toBe(gone);
      expect(await sent(() => result.current.handleConfirmBowler("x9"))).toBe(gone);
      expect(server.batches).toHaveLength(0);

      expect(await sent(() => result.current.handleConfirmBatsmen("p1", "p3"))).toEqual({ strikerId: "p1", nonStrikerId: "p3" });
      expect(await sent(() => result.current.handleConfirmBowler("b2"))).toEqual({ bowlerId: "b2" });
    });

    it("is also who is on the scorecard already, taken out of the squad since", async () => {
      server.innings = { ...server.innings, bowling: [bowler("b1", true), bowler("b2", false)] };
      vi.mocked(getTeamPlayers).mockImplementation(async (team: string) => ({
        data: team === T1 ? squad(T1, ["p1", "p3"]) : squad(T2, ["b1"]),
        error: null,
      }));
      const { result } = await open();
      await act(async () => {
        expect((await result.current.handleConfirmBatsmen("p2", "p1")).error).toBeNull();
        expect((await result.current.handleConfirmBowler("b2")).error).toBeNull();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(result.current).toMatchObject({ strikerId: "p2", nonStrikerId: "p1", currentBowlerId: "b2" });
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("can still be chosen when the squads could not be read again", async () => {
      const { result } = await open();
      vi.mocked(getTeamPlayers).mockResolvedValue({ data: null, error: "Failed to load players" });
      await act(async () => {
        await result.current.loadPlayers({ ...MATCH, innings: [{ innings_number: 1, team_id: T1 }] } as never);
      });
      expect(result.current.battingTeamPlayers.map((p) => p.user_id)).toEqual(["p1", "p2", "p3"]);
      expect(result.current.bowlingTeamPlayers.map((p) => p.user_id)).toEqual(["b1", "b2"]);
    });
  });

  describe("a ball opened to correct it while it is being saved", () => {
    const six = { runsScored: 6, extras: 0, extraType: null, isWicket: false, dismissalType: null };
    const onServer = () => server.overs.map((o) => o.balls.map((b) => b.runs_scored));

    /** A single, then `last`, whose sheet is open before the server has it. */
    async function opened(last: () => Promise<unknown>) {
      const { result } = await open();
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      server.hold = true;
      await act(async () => {
        await result.current.handleScore("b1", "p2", "p1", { runsScored: 4 });
      });
      const { id } = result.current.rawDeliveries.at(-1)!;
      await act(async () => {
        await last();
        server.hold = false;
        server.release();
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      await waitFor(() => expect(result.current.isSaving).toBe(false));
      return { result, id };
    }

    it("is corrected from there once it is saved", async () => {
      const { result, id } = await opened(async () => undefined);
      expect(result.current.rawDeliveries.map((d) => d.id)).not.toContain(id);
      await act(async () => {
        expect((await result.current.handleUpdateBall({ ballId: id, ...six })).error).toBeNull();
      });
      expect(onServer()).toEqual([[1, 6]]);
    });

    it("is not, when it was refused: the ball in its place is the other scorer's", async () => {
      const { result, id } = await opened(async () =>
        server.recordElsewhere({ matchId: M, bowlerId: "b1", batsmanId: "p2", nonStrikerId: "p1", event: { runsScored: 2 } }),
      );
      expect(onServer()).toEqual([[1, 2]]);
      await act(async () => {
        expect((await result.current.handleUpdateBall({ ballId: id, ...six })).error).toBe("This ball is no longer there. Open the one to correct.");
      });
      expect(onServer()).toEqual([[1, 2]]);
    });

    it("is kept to be sent when the signal goes after it was saved", async () => {
      const { result, id } = await opened(async () => undefined);
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await act(async () => {
        expect(await result.current.handleUpdateBall({ ballId: id, ...six })).toMatchObject({ error: null, queued: true });
      });
      expect(getPendingActions(M)).toMatchObject([{ type: "updateBall", payload: { ballId: server.overs[0]!.balls[1]!.id } }]);
    });
  });

  it("corrects the last ball of an over also when the next one has begun meanwhile", async () => {
    const { result } = await open();
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        await result.current.handleScore("b1", result.current.strikerId!, result.current.nonStrikerId!, { runsScored: 0 });
      });
    }
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    const { id } = result.current.rawDeliveries.at(-1)!;
    await act(async () => {
      await result.current.handleConfirmBowler("b2");
      server.hold = false;
      server.release();
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await act(async () => {
      await result.current.handleUpdateBall({ ballId: id, runsScored: 6, extras: 0, extraType: null, isWicket: false, dismissalType: null });
    });
    expect(server.overs[0]!.balls.map((b) => b.runs_scored)).toEqual([0, 0, 0, 0, 0, 6]);
  });

  it("never stays on Saving when a reply cannot be put on screen", async () => {
    const { result } = await open();
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    // A reply whose documents the screen cannot read (a field of a shape
    // no build of the app expects).
    server.tamper = (inn) => {
      (inn as unknown as { batting: unknown }).batting = 7;
    };
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    server.tamper = null;
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    // The save status settles, whatever the reply held.
    await waitFor(() => expect(result.current.isSaving).toBe(false));
    await new Promise((r) => setTimeout(r, 20));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("retires a batter at once, keeping the partner at their end", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    server.hold = true;

    await act(async () => {
      const res = await result.current.handleRetireBatter({
        playerId: "p1",
        type: "retired_hurt",
      });
      expect(res).toEqual({ error: null, queued: false });
    });
    // Before the server answers: p1 has left, p2 stays at the other end.
    expect(result.current.strikerId).toBeNull();
    expect(result.current.nonStrikerId).toBe("p2");
    expect(server.batches.at(-1)!.actions[0]).toMatchObject({ type: "retireBatter" });

    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(result.current.strikerId).toBeNull();
    expect(result.current.nonStrikerId).toBe("p2");
    expect(reportClientError).not.toHaveBeenCalled();
    // The reply's documents were enough: no re-read.
    expect(getScoringState).toHaveBeenCalledTimes(1);
  });

  it.each(["retired_out", "retired_hurt"] as const)(
    "retires a batter once when the button is tapped twice (%s)",
    async (type) => {
      const { result } = await open();
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      const before = server.batches.flatMap((b) => b.actions).length;
      await act(async () => {
        const { handleRetireBatter } = result.current;
        const taps = [1, 2].map(() => handleRetireBatter({ playerId: "p1", type }));
        // The second one is told nothing: what they asked for has happened.
        expect(await Promise.all(taps)).toEqual([
          { error: null, queued: false },
          { error: null, queued: false },
        ]);
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.batches.flatMap((b) => b.actions)).toHaveLength(before + 1);
      expect(currentInnings(result.current.match)?.total_wickets).toBe(
        type === "retired_out" ? 1 : 0,
      );
    },
  );

  it("undoes a retirement at once and says so in words", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    await act(async () => {
      await result.current.handleRetireBatter({ playerId: "p2", type: "retired_out" });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(currentInnings(result.current.match)?.total_wickets).toBe(1);

    await act(async () => {
      await result.current.handleUndo();
    });
    // Back at once: p2 at the crease again, the wicket gone.
    expect(currentInnings(result.current.match)?.total_wickets).toBe(0);
    expect([result.current.strikerId, result.current.nonStrikerId].sort()).toEqual(["p1", "p2"]);
    expect(result.current.undoNotice).toMatchObject({
      heading: "Retirement",
      label: "Player p2, retired out",
      players: null,
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
  });

  it("adds penalty runs to the batting side at once", async () => {
    const { result } = await open();
    server.hold = true;
    await act(async () => {
      await result.current.handleAwardPenalty({
        teamId: T1,
        runs: 5,
        reason: "Ball hit the helmet",
        type: "penalty",
      });
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(5);
    // Not a ball: the over and the crease are as they were.
    expect(currentInnings(result.current.match)?.total_balls).toBe(0);
    expect(result.current.strikerId).toBe("p1");

    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(currentInnings(result.current.match)?.total_runs).toBe(5);
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it("waits for the server for penalty runs to the fielding side", async () => {
    const { result } = await open();
    server.fail = (a) => (a.type === "awardPenalty" ? "not now" : undefined);
    await act(async () => {
      await result.current.handleAwardPenalty({
        teamId: T2,
        runs: 5,
        reason: "Time wasting",
        type: "penalty",
      });
    });
    // Sent straight away (not shown first): the server refused it.
    expect(server.batches.at(-1)!.actions[0]).toMatchObject({ type: "awardPenalty" });
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);
    expect(getPendingActions(M)).toHaveLength(0);
  });

  it("keeps scoring while earlier balls are still being saved, in order", async () => {
    const { result } = await open();
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    // Strike rotated: the next ball is faced by p2, from the prediction.
    expect(result.current.strikerId).toBe("p2");
    await act(async () => {
      await result.current.handleScore("b1", "p2", "p1", { runsScored: 6 });
      await result.current.handleScore("b1", "p2", "p1", { runsScored: 0 });
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(7);
    expect(currentInnings(result.current.match)?.total_balls).toBe(3);

    await act(async () => server.release());
    await waitFor(() => expect(server.batches).toHaveLength(2));
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    // The first request had one ball; the two tapped meanwhile went next.
    expect(server.batches.map((b) => b.actions.length)).toEqual([1, 2]);
    expect(server.innings.total_runs).toBe(7);
    expect(currentInnings(result.current.match)?.total_runs).toBe(7);
    expect(reportClientError).not.toHaveBeenCalled();
  });

  /** Nothing refused, nothing put aside, and the screen as the server has it. */
  async function savedAll(
    result: { current: ReturnType<typeof useScoring> },
    score: { runs: number; balls: number },
  ) {
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await waitFor(() => expect(result.current.isSaving).toBe(false));
    expect(toast.error).not.toHaveBeenCalled();
    expect(getDeadLetterCount(M)).toBe(0);
    expect(server.innings).toMatchObject({
      total_runs: score.runs,
      total_balls: score.balls,
    });
    expect(currentInnings(result.current.match)).toMatchObject({
      total_runs: score.runs,
      total_balls: score.balls,
    });
  }

  it("takes a ball tapped while the second of two saves is on its way (it said another phone had scored)", async () => {
    const { result } = await open();
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    // The first is saved; the second is sent, and not answered yet.
    await act(async () => server.release());
    await waitFor(() => expect(server.batches).toHaveLength(2));
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 6, total_balls: 2 });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 6 });
    });
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 12, total_balls: 3 });
    server.hold = false;
    await act(async () => server.release());
    await savedAll(result, { runs: 12, balls: 3 });
  });

  it("takes a ball tapped just after an undo was saved, before the score was read again", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    // An undo is answered without its documents: the screen reads them.
    let answer = () => undefined as void;
    vi.mocked(getScoringState).mockImplementationOnce(async () => {
      const state = server.state();
      await new Promise<void>((r) => (answer = r));
      return state as never;
    });
    await act(async () => {
      await result.current.handleUndo();
    });
    await waitFor(() => expect(getScoringState).toHaveBeenCalledTimes(2));
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 0, total_balls: 0 });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 2, total_balls: 1 });
    await act(async () => answer());
    await savedAll(result, { runs: 2, balls: 1 });
  });

  it("reads the score again by itself when the read after a saved ball got no answer, rather than leaving the keypad waiting", async () => {
    server.innings = { ...freshInnings(), total_wickets: 9 };
    const { result } = await open();
    // The reply is lost, and the ball is sent again: a duplicate, answered
    // without its documents.
    const post = globalThis.fetch;
    let lost = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const res = await post(url, init);
      if ((lost += 1) === 1) throw new TypeError("Network request failed");
      return res;
    });
    vi.mocked(getScoringState).mockRejectedValueOnce(new Error("No answer from the server"));
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", {
        runsScored: 0,
        isWicket: true,
        dismissalType: "bowled",
        dismissedPlayerId: "p1",
      });
    });
    // The ball ended the innings: the keypad waits for the server.
    expect(result.current.awaitingServer).toBe(true);
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0), { timeout: 8_000 });
    await waitFor(() => expect(result.current.awaitingServer).toBe(false), { timeout: 8_000 });
    expect(currentInnings(result.current.match)).toMatchObject({ total_wickets: 10, total_balls: 1 });
  }, 20_000);

  it("sends a ball tapped while only the score was being read again", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    // The undo is saved, and the read after it gets no answer.
    vi.mocked(getScoringState).mockRejectedValueOnce(new Error("No answer from the server"));
    await act(async () => {
      await result.current.handleUndo();
    });
    await waitFor(() => expect(server.innings.total_balls).toBe(0));
    // Read again by itself, slowly: nothing else is on its way.
    let answer = () => {};
    let reading = false;
    vi.mocked(getScoringState).mockImplementationOnce(async () => {
      const state = server.state();
      reading = true;
      await new Promise<void>((r) => (answer = r));
      return state as never;
    });
    await waitFor(() => expect(reading).toBe(true), { timeout: 8_000 });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 6 });
    });
    expect(getPendingActions(M)).toHaveLength(1);
    await act(async () => answer());
    // No other tap comes to send it.
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0), { timeout: 8_000 });
    await savedAll(result, { runs: 6, balls: 1 });
  }, 20_000);

  it("opens without signal on the score it showed, when an undo was saved and not read back", async () => {
    const first = await open();
    for (const runsScored of [4, 6]) {
      await act(async () => {
        await first.result.current.handleScore("b1", "p1", "p2", { runsScored });
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    }
    vi.mocked(getScoringState).mockRejectedValue(new Error("No answer from the server"));
    await act(async () => {
      await first.result.current.handleUndo();
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings).toMatchObject({ total_runs: 4, total_balls: 1 });
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    first.unmount();

    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { result } = await open();
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 4, total_balls: 1 });
    // To be read again whatever its score: other things may have changed.
    expect(result.current.fromDevice).toBe(true);
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 6, total_balls: 2 });

    // Back in signal: taken, not refused as another phone's.
    online.mockReturnValue(true);
    vi.mocked(getScoringState).mockImplementation(async () => server.state() as never);
    await act(async () => {
      await result.current.flushOfflineQueue();
    });
    await savedAll(result, { runs: 6, balls: 2 });
    expect(getDeadLetterCount(M)).toBe(0);
    expect(result.current.fromDevice).toBe(false);
  }, 20_000);

  it("does not count a ball twice when the reply to it is lost just after an undo was saved", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    const post = globalThis.fetch;
    let lose = false;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const res = await post(url, init);
      if (lose) throw new TypeError("Network request failed");
      return res;
    });
    server.hold = true;
    await act(async () => {
      await result.current.handleUndo();
    });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 6 });
    });
    // The undo is saved and answered; the ball reaches the server, and the
    // reply to it does not come back.
    await act(async () => server.release());
    await waitFor(() => expect(server.batches).toHaveLength(3));
    lose = true;
    await act(async () => server.release());
    await waitFor(() => expect(result.current.isSaving).toBe(false));
    expect(server.innings).toMatchObject({ total_runs: 6, total_balls: 1 });
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 6, total_balls: 1 });
    lose = false;
    server.hold = false;
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0), { timeout: 8_000 });
    await savedAll(result, { runs: 6, balls: 1 });
  }, 20_000);

  it("sends an undo again by itself when the reply to it is lost, and shows it", async () => {
    // Scored before this screen was opened.
    server.recordElsewhere({ matchId: M, bowlerId: "b1", batsmanId: "p1", nonStrikerId: "p2", event: { runsScored: 4 } });
    const { result } = await open();
    const post = globalThis.fetch;
    let sent = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const res = await post(url, init);
      if ((sent += 1) === 1) throw new TypeError("Network request failed");
      return res;
    });
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(getPendingActions(M)).toHaveLength(1);
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0), { timeout: 8_000 });
    await savedAll(result, { runs: 0, balls: 0 });
  }, 20_000);

  it("does not go back to a state read before two quick balls were saved", async () => {
    const { result } = await open();
    let answer = () => undefined as void;
    vi.mocked(startMatch).mockResolvedValue({ data: null, error: null } as never);
    vi.mocked(getScoringState).mockImplementationOnce(async () => {
      const state = server.state();
      await new Promise<void>((r) => (answer = r));
      return state as never;
    });
    // Anything that reads the state for a reason of its own.
    let started: Promise<unknown> = Promise.resolve();
    await act(async () => {
      started = result.current.handleStartMatch(T1, "bat");
    });
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    await act(async () => server.release());
    await waitFor(() => expect(server.batches).toHaveLength(2));
    // The first is saved, the second on its way, and now that old read.
    await act(async () => answer());
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 6, total_balls: 2 });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 6 });
    });
    server.hold = false;
    await act(async () => {
      server.release();
      await started;
    });
    await savedAll(result, { runs: 12, balls: 3 });
  });

  it.each(
    Array.from({ length: Number(process.env.THUMBS ?? 3) }, (_, i) => i + 1),
  )("takes everything a quick thumb does while earlier taps are being saved and the score is read again (%i)", async (thumb) => {
    const { result } = await open();
    const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
    const post = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const res = await post(url, init);
      await new Promise((r) => setTimeout(r, 30));
      return res;
    });
    vi.mocked(getScoringState).mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 15));
      const state = server.state();
      await new Promise((r) => setTimeout(r, 15));
      return state as never;
    });
    let runs: number[] = [];
    let seed = thumb * 7919;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 60; i += 1) {
      await waitFor(() => expect(result.current.isProcessing).toBe(false));
      const { strikerId, nonStrikerId } = result.current;
      if (next(3) === 0 && runs.length) {
        await act(async () => void (await result.current.handleUndo()));
        runs = runs.slice(0, -1);
      } else if (runs.length < 5) {
        const run = [0, 1, 2, 4, 6][next(5)]!;
        await act(async () => void (await result.current.handleScore("b1", strikerId!, nonStrikerId!, { runsScored: run })));
        runs = [...runs, run];
      }
      expect(currentInnings(result.current.match)).toMatchObject({
        total_runs: runs.reduce((a, b) => a + b, 0),
        total_balls: runs.length,
      });
      // As after a dialog's own save, or to follow another phone.
      if (next(6) === 0) void result.current.syncFromDb();
      await wait(next(45));
    }
    await savedAll(result, { runs: runs.reduce((a, b) => a + b, 0), balls: runs.length });
  }, 20_000);

  it("asks for the next batsman and bowler straight from the prediction", async () => {
    const onNeedsBatsman = vi.fn();
    const onNeedsBowler = vi.fn();
    const { result } = await open({ onNeedsBatsman, onNeedsBowler });
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", {
        runsScored: 0,
        isWicket: true,
        dismissalType: "bowled",
        dismissedPlayerId: "p1",
      });
    });
    expect(onNeedsBatsman).toHaveBeenCalledTimes(1);
    expect(result.current.strikerId).toBeNull();
    expect(currentInnings(result.current.match)?.total_wickets).toBe(1);
    await act(async () => server.release());
  });

  it("prompts for the bowler when an over ends, and predicts the bowler change", async () => {
    const onNeedsBowler = vi.fn();
    const { result } = await open({ onNeedsBowler });
    for (let i = 0; i < 6; i++) {
      const s = result.current.strikerId!;
      const ns = result.current.nonStrikerId!;
      await act(async () => {
        await result.current.handleScore("b1", s, ns, { runsScored: 0 });
      });
    }
    expect(onNeedsBowler).toHaveBeenCalled();
    expect(result.current.currentBowlerId).toBeNull();
    server.hold = true;
    await act(async () => {
      expect(await result.current.handleConfirmBowler("b2")).toEqual({ error: null });
    });
    expect(result.current.currentBowlerId).toBe("b2");
    // The new over starts empty on screen.
    expect(result.current.lastBalls).toEqual([]);
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.bowling?.find((b) => b.is_current_bowler)?.user_id).toBe("b2");
  });

  it("refuses the same bowler for the next over, and sends nothing", async () => {
    const { result } = await open();
    for (let i = 0; i < 6; i++) {
      const s = result.current.strikerId!;
      const ns = result.current.nonStrikerId!;
      await act(async () => {
        await result.current.handleScore("b1", s, ns, { runsScored: 0 });
      });
    }
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    const sent = server.batches.length;
    await act(async () => {
      await result.current.handleConfirmBowler("b1");
    });
    expect(server.batches).toHaveLength(sent);
    expect(toast.error).toHaveBeenCalledWith(
      "This bowler bowled the last over. Choose someone else.",
    );
    expect(result.current.currentBowlerId).toBeNull();
    expect(getPendingActions(M)).toHaveLength(0);
  });

  /** Fills the site's storage to the last character, as weeks of matches did. */
  function fillStorage(prefix: string) {
    let n = 0;
    let size = 400_000;
    while (size >= 1) {
      try {
        localStorage.setItem(`${prefix}${n}`, "x".repeat(size));
        n++;
      } catch {
        size = Math.floor(size / 2);
      }
    }
  }

  /**
   * Full, with nothing the app may remove to make room: the match copies
   * it would free first are gone, the rest is other data.
   */
  function fillStorageWithNothingToFree() {
    fillStorage("someone_else_");
    for (const key of Object.keys(localStorage)) {
      if (/^cric_(match_cache|confirmed_state|undo_history)_/.test(key)) {
        localStorage.removeItem(key);
      }
    }
    fillStorage("someone_else_more_");
  }

  async function bowlAnOver(result: { current: ReturnType<typeof useScoring> }) {
    for (let i = 0; i < 6; i++) {
      const s = result.current.strikerId!;
      const ns = result.current.nonStrikerId!;
      await act(async () => {
        await result.current.handleScore("b1", s, ns, { runsScored: 0 });
      });
    }
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(result.current.currentBowlerId).toBeNull();
  }

  // 12 Dec: the phone's storage was full, so picks could not be queued.
  // They showed (with "Saved") but were never sent, and vanished.
  it("sends a pick straight away when the phone's storage is full, showing it once saved", async () => {
    const { result } = await open();
    await bowlAnOver(result);
    fillStorageWithNothingToFree();
    server.hold = true;
    const sent = server.batches.length;
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = result.current.handleConfirmBowler("b2");
    });
    await waitFor(() => expect(server.batches).toHaveLength(sent + 1));
    expect(server.batches.at(-1)!.actions[0]).toMatchObject({ type: "setBowler" });
    // Not on screen as if saved while it could not be kept to send.
    expect(result.current.currentBowlerId).toBeNull();

    await act(async () => {
      server.release();
      await done;
    });
    expect(result.current.currentBowlerId).toBe("b2");
    expect(server.innings.bowling?.find((b) => b.is_current_bowler)?.user_id).toBe("b2");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("clears other matches' old copies when the screen opens, so picks are kept and sent", async () => {
    // A match scored on this phone an hour ago keeps its copies.
    localStorage.setItem(
      "cric_match_cache_earlier-today",
      JSON.stringify({ cachedAt: Date.now() - 3_600_000 }),
    );
    // Left by every match scored on this phone before.
    fillStorage("cric_undo_history_old-match-");
    const { result } = await open();
    expect(localStorage.getItem("cric_undo_history_old-match-0")).toBeNull();
    // Moved out of localStorage to the device store, not dropped.
    expect(localStorage.getItem("cric_match_cache_earlier-today")).toBeNull();
    expect(await getCachedMatchData("earlier-today")).not.toBeNull();
    await bowlAnOver(result);
    server.hold = true;

    await act(async () => {
      expect(await result.current.handleConfirmBowler("b2")).toEqual({ error: null });
    });
    // Shown at once, and kept on the phone to send.
    expect(result.current.currentBowlerId).toBe("b2");
    expect(getPendingActions(M)).toHaveLength(1);

    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.bowling?.find((b) => b.is_current_bowler)?.user_id).toBe("b2");
  });

  it("sends a ball straight away when the phone's storage is full, showing it once saved", async () => {
    const { result } = await open();
    fillStorageWithNothingToFree();
    server.hold = true;
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(server.batches).toHaveLength(1));
    expect(server.batches[0]!.actions[0]).toMatchObject({ type: "recordBall" });
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);

    await act(async () => {
      server.release();
      await done;
    });
    await waitFor(() => expect(currentInnings(result.current.match)?.total_runs).toBe(4));
    expect(server.innings.total_runs).toBe(4);
    expect(server.batches).toHaveLength(1);
    expect(getPendingActions(M)).toHaveLength(0);
  });

  it("offline with the phone's storage full, says the pick was not kept and does not show it", async () => {
    const { result } = await open();
    await bowlAnOver(result);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fillStorageWithNothingToFree();

    await act(async () => {
      expect(await result.current.handleConfirmBowler("b2")).toEqual({
        error: NOT_KEPT_ON_PHONE,
      });
    });
    expect(result.current.currentBowlerId).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(NOT_KEPT_ON_PHONE);
    expect(getPendingActions(M)).toHaveLength(0);
  });

  it("undoes a ball the server has not received yet on the device", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    expect(getPendingActions(M)).toHaveLength(1);
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(getPendingActions(M)).toHaveLength(0);
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);
    expect(undoLastBall).not.toHaveBeenCalled();
    expect(server.batches).toHaveLength(0);
  });

  it("undoes a saved ball at once, without a toast, and saves the undo in the background", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.total_runs).toBe(5);

    server.hold = true;
    await act(async () => {
      await result.current.handleUndo();
    });
    // On screen before the server has answered.
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    expect(result.current.strikerId).toBe("p1");
    expect(result.current.lastBalls).toEqual(["4"]);
    expect(result.current.isProcessing).toBe(false);
    expect(undoLastBall).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();

    // A second undo straight away, while the first is being saved.
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);
    expect(result.current.lastBalls).toEqual([]);

    await act(async () => server.release());
    await waitFor(() => expect(server.batches.length).toBeGreaterThanOrEqual(4));
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.total_runs).toBe(0);
    await waitFor(() =>
      expect(currentInnings(result.current.match)?.total_runs).toBe(0),
    );
    expect(reportClientError).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not say that an undo on its way is not saved", async () => {
    const { result } = await open();
    await act(async () => void (await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 })));
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    server.hold = true;
    // The page is drawn before the tap's own work goes on, as on a phone.
    let undone: Promise<unknown>;
    act(() => void (undone = result.current.handleUndo()));
    expect(getPendingActions(M).map((a) => a.type)).toEqual(["undoLastBall"]);
    expect(result.current.syncStuck).toBe(false);
    await act(async () => void (await undone));
    expect(result.current.syncStuck).toBe(false);
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
  });

  it("reports an undo the server answers differently, and shows the server's", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    server.tamper = (inn) => {
      inn.total_runs = 2;
    };
    await act(async () => {
      await result.current.handleUndo();
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await waitFor(() =>
      expect(currentInnings(result.current.match)?.total_runs).toBe(2),
    );
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("(undoLastBall)"),
      }),
    );
  });

  it("undoes a ball still on its way right after it, in order", async () => {
    const { result } = await open();
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);
    await act(async () => server.release());
    await waitFor(() => expect(server.batches).toHaveLength(2));
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.batches.map((b) => b.actions.map((a) => a.type))).toEqual([
      ["recordBall"],
      ["undoLastBall"],
    ]);
    expect(server.innings.total_runs).toBe(0);
    expect(undoLastBall).not.toHaveBeenCalled();
  });

  it("shows what an undo took back, and redoes it", async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(result.current.undoNotice).toEqual({
      label: "4",
      position: "0.1",
      players: "Player b1 to Player p1",
      note: null,
      pending: false,
      canRedo: true,
    });
    await act(async () => {
      await result.current.handleRedo();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    expect(result.current.undoNotice).toBeNull();
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.total_runs).toBe(4);
    // A new scoring action ends the offer.
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(result.current.undoNotice?.canRedo).toBe(true);
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    expect(result.current.undoNotice).toBeNull();
  });

  it("no longer offers to put a ball back once another phone has scored after its undo", async () => {
    const { result } = await open();
    const reads = async () => {
      await act(async () => void (await result.current.syncFromDb()));
      return result.current.undoNotice?.canRedo ?? false;
    };
    for (const runsScored of [4, 1]) await act(async () => void (await result.current.handleScore("b1", "p1", "p2", { runsScored })));
    await act(async () => void (await result.current.handleUndo()));
    await act(async () => void (await result.current.handleUndo()));
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    // Nobody has: both can be put back, one after the other.
    expect(await reads()).toBe(true);
    await act(async () => void (await result.current.handleRedo()));
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(await reads()).toBe(true);
    elsewhere(6);
    expect(await reads()).toBe(false);
    expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 10, total_balls: 2 });
    // Tapped all the same, just as it goes: nothing is scored twice.
    await act(async () => void (await result.current.handleRedo()));
    expect(getPendingActions(M)).toHaveLength(0);
    expect(server.innings.total_runs).toBe(10);
  });

  it("undoes at once after a reload, from the history kept on the device", async () => {
    const first = await open();
    await act(async () => {
      await first.result.current.handleScore("b1", "p1", "p2", { runsScored: 6 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    // The page goes away (reload): the history is saved on page hide.
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    first.unmount();

    const { result } = await open();
    expect(currentInnings(result.current.match)?.total_runs).toBe(6);
    server.hold = true;
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);
    expect(undoLastBall).not.toHaveBeenCalled();
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.total_runs).toBe(0);
  });

  it("keeps scoring instantly after reopening the screen offline", async () => {
    const first = await open();
    await act(async () => {
      await first.result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    first.unmount();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { result } = await open();
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    // Predicted from the saved state, queued as an instant action.
    expect(currentInnings(result.current.match)?.total_runs).toBe(6);
    expect(getPendingActions(M)).toMatchObject([{ type: "recordBall", instant: true }]);
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(4);
    expect(getPendingActions(M)).toHaveLength(0);
    expect(getScoringState).toHaveBeenCalledTimes(1);
  });

  it("does not record a delivery twice when the other phone scored it while this one had no signal", async () => {
    // 6 Dec: this phone's ball waits on a weak signal; the other phone
    // scores the same delivery; then this phone's ball gets through.
    const { result } = await open();
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(2);
    expect(server.batches[0]!.actions[0]!.basis).toEqual({
      innings: 1,
      balls: 0,
      runs: 0,
      wickets: 0,
    });

    server.recordElsewhere({
      matchId: M,
      bowlerId: "b1",
      batsmanId: "p1",
      nonStrikerId: "p2",
      event: { runsScored: 2 },
    });
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));

    // Recorded once (the other phone's), not 4 runs off two balls.
    expect(server.innings.total_runs).toBe(2);
    expect(server.innings.total_balls).toBe(1);
    // This phone says why, and shows the score the server has.
    expect(getDeadLetterCount(M)).toBe(1);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/^Not saved: The score changed on another phone/),
    );
    await waitFor(() =>
      expect(currentInnings(result.current.match)).toMatchObject({
        total_runs: 2,
        total_balls: 1,
      }),
    );

    // It goes on scoring from there.
    server.hold = false;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings).toMatchObject({ total_runs: 3, total_balls: 2 });
  });

  it("does not record it twice either when it was tapped while older changes were still being sent", async () => {
    // Kept without a signal by a page that could not predict it.
    enqueueAction(M, "setBowler", { bowlerId: "b2" });
    server.hold = true;
    const { result } = await open();
    await waitFor(() => expect(server.batches).toHaveLength(1));
    let tapped: Promise<{ error: string | null }> | undefined;
    act(() => {
      tapped = result.current.handleScore("b2", "p1", "p2", { runsScored: 2 });
    });
    server.recordElsewhere({
      matchId: M,
      bowlerId: "b1",
      batsmanId: "p1",
      nonStrikerId: "p2",
      event: { runsScored: 2 },
    });
    await act(async () => {
      server.hold = false;
      server.release();
      expect((await tapped)?.error).toMatch(/^The score changed on another phone/);
    });
    expect(server.innings).toMatchObject({ total_runs: 2, total_balls: 1 });
    expect(currentInnings(result.current.match)?.total_balls).toBe(1);

    // Seen, the next one is taken.
    await act(async () => {
      await result.current.handleScore("b2", "p1", "p2", { runsScored: 1 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings).toMatchObject({ total_runs: 3, total_balls: 2 });
  });

  it("undoes a co-scorer's ball at once when it saw it arrive", async () => {
    const { result } = await open();
    server.recordElsewhere({
      matchId: M,
      bowlerId: "b1",
      batsmanId: "p1",
      nonStrikerId: "p2",
      event: { runsScored: 2 },
    });
    await act(async () => {
      await result.current.syncFromDb();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(2);
    await act(async () => {
      await result.current.handleUndo();
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(0);
    expect(undoLastBall).not.toHaveBeenCalled();
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.innings.total_runs).toBe(0);
  });

  it.each(["overs", "target"] as const)("takes back the ball, not the %s set since, or just before another phone's ball", async (what) => {
    const { overs_per_innings: overs } = MATCH;
    const shows = (to: number) => (what === "overs" ? { match: { overs_per_innings: to } } : { innings: { target_runs: to } });
    const set = (to: number) => {
      if (what === "overs") MATCH.overs_per_innings = to;
      else server.innings = { ...server.innings, target_runs: to };
    };
    try {
      const { result } = await open();
      const seen = async (to: number, runs: number) => {
        await act(async () => void (await result.current.syncFromDb()));
        server.hold = true;
        await act(async () => void (await result.current.handleUndo()));
        expect(getPendingActions(M).map((a) => a.type)).toEqual(["undoLastBall"]);
        expect(currentInnings(result.current.match)).toMatchObject({ total_runs: runs, ...shows(to).innings });
        expect(result.current.match).toMatchObject(shows(to).match ?? {});
        server.hold = false;
        await act(async () => server.release());
        await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      };
      await act(async () => void (await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 })));
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      set(15);
      await seen(15, 0);
      // The other phone sets it and scores a ball, before this one looks again.
      set(12);
      elsewhere(2);
      await seen(12, 0);
    } finally {
      MATCH.overs_per_innings = overs;
    }
  });

  it.each([true, false])("brings the ball back, not to be put back twice, when its undo is refused (the score read again: %s)", async (read) => {
    elsewhere(4);
    const { result } = await open();
    // The other phone goes on.
    elsewhere(2);
    if (!read) vi.mocked(getScoringState).mockRejectedValue(new Error("No answer from the server"));
    await act(async () => void (await result.current.handleUndo()));
    await waitFor(() => expect(getDeadLetterCount(M)).toBe(1));
    await waitFor(() =>
      expect(currentInnings(result.current.match)).toMatchObject(
        read ? { total_runs: 6, total_balls: 2 } : { total_runs: 4, total_balls: 1 },
      ),
    );
    expect(result.current.undoNotice).toBeNull();
  });

  it("goes back to the saved score when the server refuses a ball, with what came after it", async () => {
    const { result } = await open();
    server.fail = (a) =>
      (a.payload as { event?: { runsScored?: number } }).event?.runsScored === 6
        ? "not_authorized: scoring rights were removed"
        : undefined;
    server.hold = true;
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 6 });
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
    });
    expect(currentInnings(result.current.match)?.total_runs).toBe(9);
    await act(async () => server.release());
    await waitFor(() => expect(server.batches).toHaveLength(2));
    await act(async () => server.release());
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await waitFor(() =>
      expect(currentInnings(result.current.match)?.total_runs).toBe(2),
    );
    expect(getDeadLetterCount(M)).toBe(2);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/^Not saved: not_authorized.*after it was not saved either/),
    );
  });

  it("reports a prediction that differs from the server, and shows the server's", async () => {
    const { result } = await open();
    server.tamper = (inn) => {
      inn.total_runs = (inn.total_runs ?? 0) + 1;
    };
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    await waitFor(() =>
      expect(currentInnings(result.current.match)?.total_runs).toBe(5),
    );
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("prediction differed"),
      }),
    );
  });

  it("keeps the ball queued and retries when the reply does not arrive", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = await open();
      const fetchOk = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementationOnce(async () => {
        throw new TypeError("Failed to fetch");
      });
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 3 });
      });
      await waitFor(() => expect(result.current.syncStuck).toBe(true));
      expect(getPendingActions(M)).toHaveLength(1);
      expect(currentInnings(result.current.match)?.total_runs).toBe(3);
      vi.mocked(fetch).mockImplementation(fetchOk);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_500);
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(result.current.syncStuck).toBe(false);
      expect(server.innings.total_runs).toBe(3);
      // The retry said it was a resend, so the server labels a duplicate.
      expect(server.batches.at(-1)!.actions[0]!.resent).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offline, ends the innings a ball closed on the device and scores the next one", async () => {
    // A one-over match: the sixth ball ends the innings.
    MATCH.overs_per_innings = 1;
    try {
      const { result } = await open();
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      for (let i = 0; i < 6; i += 1) {
        await act(async () => {
          await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
        });
      }
      expect(currentInnings(result.current.match)).toMatchObject({
        total_runs: 12,
        total_balls: 6,
      });
      // The server that would open the next innings cannot be reached:
      // nothing waits for it, and End innings can run.
      expect(result.current.awaitingServer).toBe(false);
      expect(result.current.isProcessing).toBe(false);

      await act(async () => {
        await result.current.handleEndInnings();
      });
      expect(result.current.match?.current_innings).toBe(2);
      expect(getPendingActions(M).at(-1)).toMatchObject({
        type: "endInnings",
        payload: { inningsNumber: 1 },
      });
      expect(result.current.isProcessing).toBe(false);

      await act(async () => {
        await result.current.handleConfirmBatsmen("b1", "b2");
      });
      await act(async () => {
        await result.current.handleConfirmBowler("p3");
      });
      await act(async () => {
        await result.current.handleScore("p3", "b1", "b2", { runsScored: 4 });
      });
      const second = result.current.match?.innings?.find(
        (i) => i.innings_number === 2,
      );
      expect(second).toMatchObject({ total_runs: 4, total_balls: 1 });
      expect(getPendingActions(M).map((a) => a.type).slice(-4)).toEqual([
        "endInnings",
        "setBatsmen",
        "setBowler",
        "recordBall",
      ]);
      expect(server.batches).toHaveLength(0);
    } finally {
      MATCH.overs_per_innings = 20;
    }
  });

  it("undoes a ball sent with no reply on the server too, not just on the device", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = await open();
      const fetchOk = vi.mocked(fetch).getMockImplementation()!;
      // The server records the ball, but its reply never reaches the phone.
      vi.mocked(fetch).mockImplementationOnce(async (url, init) => {
        await fetchOk(url as never, init as never);
        throw new TypeError("Failed to fetch");
      });
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
      });
      await waitFor(() => expect(result.current.syncStuck).toBe(true));
      expect(server.innings.total_runs).toBe(4);

      // Taken back before the retry: shown at once, and the ball stays
      // queued (the server may have it) with the undo behind it.
      await act(async () => {
        await result.current.handleUndo();
      });
      expect(currentInnings(result.current.match)?.total_runs).toBe(0);
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.batches.at(-1)!.actions).toMatchObject([
        { type: "recordBall", resent: true },
        { type: "undoLastBall" },
      ]);
      expect(server.innings.total_runs).toBe(0);

      // The next ball builds on that: no four comes back.
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.innings.total_runs).toBe(1);
      expect(currentInnings(result.current.match)?.total_runs).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offline, undoes a ball scored after an action it could not predict, once", async () => {
    const { result } = await open();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const ball = async () => {
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
      });
    };
    await ball();
    await ball();
    // Penalty runs to the fielding side: queued, not predicted; what
    // follows is scored in offline mode.
    await act(async () => {
      await result.current.handleAwardPenalty({
        teamId: T2,
        runs: 5,
        reason: "Damaging the pitch",
        type: "penalty",
      });
    });
    await ball();
    await ball();
    expect(currentInnings(result.current.match)).toMatchObject({
      total_runs: 8,
      total_balls: 4,
    });

    await act(async () => {
      await result.current.handleUndo();
    });
    expect(currentInnings(result.current.match)).toMatchObject({
      total_runs: 6,
      total_balls: 3,
    });
    expect(result.current.undoBusy).toBe(false);
    expect(result.current.undoNotice).toMatchObject({ pending: false });

    await ball();
    expect(currentInnings(result.current.match)).toMatchObject({
      total_runs: 8,
      total_balls: 4,
    });
  });

  it("retries what a partly answered save left queued", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = await open();
      const fetchOk = vi.mocked(fetch).getMockImplementation()!;
      server.hold = true;
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
      });
      // A second ball while the first is on its way.
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 2 });
      });
      // The first is saved; the request for the second gets no reply.
      let calls = 0;
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        calls += 1;
        if (calls === 1) throw new TypeError("Failed to fetch");
        return fetchOk(url as never, init as never);
      });
      server.hold = false;
      await act(async () => {
        server.release();
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(getPendingActions(M)).toHaveLength(1);
      expect(server.innings.total_runs).toBe(2);
      expect(result.current.syncStuck).toBe(true);

      // Sent again by itself, within the first retry delay.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_500);
      });
      await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
      expect(server.innings.total_runs).toBe(4);
      expect(result.current.syncStuck).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends what is still queued when the screen opens online", async () => {
    const first = await open();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => {
      await first.result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    expect(getPendingActions(M)).toHaveLength(1);
    first.unmount();

    // Reopened later, with signal: no tap needed to send it.
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { result } = await open();
    await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
    expect(server.batches).toHaveLength(1);
    expect(server.innings.total_runs).toBe(4);
    await waitFor(() =>
      expect(currentInnings(result.current.match)?.total_runs).toBe(4),
    );
  });

  it("waits for the server when it has no documents to predict from", async () => {
    vi.mocked(getScoringState).mockImplementation(
      async () => ({ ...server.state(), base: null }) as never,
    );
    const { result } = await open();
    await act(async () => {
      await result.current.handleScore("b1", "p1", "p2", { runsScored: 4 });
    });
    // Sent (deploy-safe route), then shown as the server has it.
    expect(server.batches).toHaveLength(1);
    expect(server.batches[0]!.actions[0]!.type).toBe("recordBall");
    expect(recordBall).not.toHaveBeenCalled();
    expect(server.innings.total_runs).toBe(4);
  });

  const elsewhere = (runsScored: number) =>
    server.recordElsewhere({
      matchId: M,
      bowlerId: "b1",
      batsmanId: "p1",
      nonStrikerId: "p2",
      event: { runsScored },
    });
  /** What is under the score, and the ball each opens. */
  const opens = ({ lastBalls, rawDeliveries }: ReturnType<typeof useScoring>) =>
    lastBalls.map((label, i) => [label, String(ballBehind(lastBalls, rawDeliveries, i)?.runs_scored)]);
  const same = (labels: string[]) => labels.map((label) => [label, label]);

  describe("the balls under the score, tapped to correct them", () => {
    it("open themselves while an undo has had no answer", async () => {
      for (const runs of [2, 4, 6, 0]) elsewhere(runs);
      const { result } = await open();
      expect(opens(result.current)).toEqual(same(["2", "4", "6", "0"]));
      vi.stubGlobal("fetch", async () => {
        throw new TypeError("Network request failed");
      });
      await act(async () => {
        await result.current.handleUndo();
      });
      expect(getPendingActions(M).map((a) => a.type)).toEqual(["undoLastBall"]);
      expect(opens(result.current)).toEqual(same(["2", "4", "6"]));
      // The right one, entered before the line is back.
      await act(async () => {
        await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
      });
      expect(opens(result.current)).toEqual(same(["2", "4", "6", "1"]));
    });

    it("open themselves while the score after an undo cannot be read", async () => {
      for (const runs of [2, 4, 6, 0]) elsewhere(runs);
      const { result } = await open();
      vi.mocked(getScoringState).mockRejectedValue(new Error("No answer from the server"));
      await act(async () => {
        await result.current.handleUndo();
      });
      expect(getPendingActions(M)).toHaveLength(0);
      expect(opens(result.current)).toEqual(same(["2", "4", "6"]));
    });

    it("open themselves after the ball that ended the innings, in offline mode", async () => {
      MATCH.overs_per_innings = 1;
      try {
        const { result } = await open();
        vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
        vi.mocked(getScoringState).mockRejectedValue(new Error("Network request failed"));
        act(() => {
          window.dispatchEvent(new Event("offline"));
        });
        const score = (runsScored: number) =>
          act(async () => {
            await result.current.handleScore("b1", "p1", "p2", { runsScored });
          });
        for (const runs of [2, 4, 6]) await score(runs);
        // From here on this phone cannot tell the score as the server will.
        await act(async () => {
          await result.current.handleAwardPenalty({ teamId: T2, runs: 5, reason: "Damaging the pitch", type: "penalty" });
        });
        for (const runs of [0, 4, 2]) await score(runs);
        expect(currentInnings(result.current.match)?.total_balls).toBe(6);
        expect(opens(result.current)).toEqual(same(["2", "4", "6", "0", "4", "2"]));
      } finally {
        MATCH.overs_per_innings = 20;
      }
    });
  });

  describe("an undo this phone cannot work out", () => {
    const LOST = async () => {
      throw new TypeError("Network request failed");
    };
    const undo = (result: { current: ReturnType<typeof useScoring> }) =>
      act(async () => void (await result.current.handleUndo()));
    /** 2, 4 and 6 are on the server, and this phone has the figures without the balls. */
    async function openWithout(base: "overs" | "documents") {
      for (const runs of [2, 4, 6]) elsewhere(runs);
      vi.mocked(getScoringState).mockImplementation(async () => {
        const state = server.state();
        return {
          ...state,
          base: base === "overs" ? { ...state.base, overs: [] } : null,
        } as never;
      });
      return open();
    }
    /** The score, and the balls under it: they go together. */
    const shows = (result: { current: ReturnType<typeof useScoring> }, labels: string[]) => {
      expect(currentInnings(result.current.match)).toMatchObject({
        total_runs: labels.reduce((sum, n) => sum + Number(n), 0),
        total_balls: labels.length,
      });
      expect(opens(result.current)).toEqual(same(labels));
    };
    const SHUT = { takingBack: true, isProcessing: true, undoBusy: true };
    const OPEN = { takingBack: false, isProcessing: false, undoBusy: false };

    it("says at once what it is undoing", async () => {
      const { result } = await openWithout("overs");
      server.hold = true;
      let undone: Promise<unknown>;
      act(() => {
        undone = result.current.handleUndo();
      });
      await waitFor(() =>
        expect(result.current).toMatchObject({ ...SHUT, undoNotice: { label: "6", pending: true } }),
      );
      await waitFor(() => expect(server.batches.at(-1)!.actions[0]!.type).toBe("undoLastBall"));
      await act(async () => {
        server.release();
        await undone;
      });
      expect(result.current.undoNotice).toMatchObject({ pending: false });
      expect(result.current).toMatchObject(OPEN);
      expect(toast.success).not.toHaveBeenCalled();
    });

    it.each(["overs", "documents"] as const)(
      "keeps the keys shut until it is answered (without the %s)",
      async (missing) => {
        const { result } = await openWithout(missing);
        const post = globalThis.fetch;
        vi.stubGlobal("fetch", LOST);
        await undo(result);
        expect(result.current).toMatchObject(SHUT);
        shows(result, ["2", "4", "6"]);
        // Tapped again, it does not bring the ball back.
        await undo(result);
        expect(getPendingActions(M).map((a) => a.type)).toEqual(["undoLastBall"]);
        expect(toast.error).toHaveBeenLastCalledWith(
          "Still saving the last change. Try again in a moment.",
        );
        expect(result.current).toMatchObject(SHUT);

        vi.mocked(toast.error).mockClear();
        vi.stubGlobal("fetch", post);
        await act(async () => void (await result.current.flushOfflineQueue()));
        expect(result.current).toMatchObject({ ...OPEN, undoNotice: null });
        shows(result, ["2", "4"]);
        await act(async () => {
          await result.current.handleScore("b1", "p1", "p2", { runsScored: 1 });
        });
        await savedAll(result, { runs: 7, balls: 3 });
        expect(getDeadLetterCount(M)).toBe(0);
      },
    );

    it("keeps them shut until the score after it is read", async () => {
      const { result } = await openWithout("overs");
      vi.mocked(getScoringState).mockRejectedValueOnce(new Error("No answer from the server"));
      await undo(result);
      expect(getPendingActions(M)).toEqual([]);
      expect(result.current).toMatchObject({ ...SHUT, undoNotice: null });
      shows(result, ["2", "4", "6"]);
      await waitFor(() => expect(result.current).toMatchObject(OPEN), { timeout: 8_000 });
      shows(result, ["2", "4"]);
    }, 20_000);

    it.each([true, false])(
      "opens them again with the ball in place when it is refused (the score read again: %s)",
      async (read) => {
        const { result } = await openWithout("overs");
        const post = globalThis.fetch;
        vi.stubGlobal("fetch", LOST);
        await undo(result);
        vi.stubGlobal("fetch", post);
        server.fail = () => "The last ball had changed.";
        server.refuses = true;
        if (!read) vi.mocked(getScoringState).mockRejectedValue(new Error("No answer from the server"));
        await act(async () => void (await result.current.flushOfflineQueue()));
        expect(getDeadLetterCount(M)).toBe(1);
        expect(result.current).toMatchObject({ ...OPEN, undoNotice: null });
        shows(result, ["2", "4", "6"]);
      },
    );

    it("does not take a correction of that ball meanwhile", async () => {
      const { result } = await openWithout("overs");
      vi.stubGlobal("fetch", LOST);
      await undo(result);
      let error: string | null = null;
      await act(async () => {
        ({ error } = await result.current.handleUpdateBall({
          ballId: result.current.rawDeliveries.at(-1)!.id,
          runsScored: 1,
          extras: 0,
          extraType: null,
          isWicket: false,
          dismissalType: null,
        }));
      });
      expect(error).toBe("This ball is no longer there. Open the one to correct.");
      expect(getPendingActions(M).map((a) => a.type)).toEqual(["undoLastBall"]);
    });

    it("opens them when it is skipped, as the server cannot take it", async () => {
      const { result } = await openWithout("overs");
      const post = globalThis.fetch;
      vi.stubGlobal("fetch", LOST);
      await undo(result);
      vi.stubGlobal("fetch", post);
      server.fail = () => "Something went wrong. Please try again.";
      await act(async () => void (await result.current.flushOfflineQueue()));
      expect(result.current).toMatchObject({ ...SHUT, refusedHead: { type: "undoLastBall" } });
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await act(async () => void (await result.current.handleSkipHeadAction()));
      expect(result.current).toMatchObject({ ...OPEN, refusedHead: null });
      shows(result, ["2", "4", "6"]);
    });

    it("keeps them shut on a page opened again without a signal", async () => {
      const first = await openWithout("overs");
      vi.stubGlobal("fetch", LOST);
      await undo(first.result);
      act(() => void window.dispatchEvent(new Event("pagehide")));
      first.unmount();
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      const { result } = await open();
      expect(result.current).toMatchObject({ ...SHUT, lastBalls: ["2", "4", "6"] });
      expect(currentInnings(result.current.match)).toMatchObject({ total_runs: 12, total_balls: 3 });
    });

    it("is not begun without a signal", async () => {
      const { result } = await openWithout("overs");
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      await undo(result);
      expect(toast.error).toHaveBeenLastCalledWith(
        "Undo needs a connection for this one. Try again when you have signal.",
      );
      expect(getPendingActions(M)).toEqual([]);
      expect(result.current).toMatchObject(OPEN);
      shows(result, ["2", "4", "6"]);
    });
  });
});
