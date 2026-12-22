/**
 * What follows a save (the points table, the public scoreboard) when the
 * database stops answering in between: the ball stays saved, and what was
 * left undone is done when it can be, at the latest when the phone sends the
 * same ball again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ScoringState } from "~/app/matches/types";
import {
  ADMIN,
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
  type Step,
} from "../scoring/__fixtures__/golden";
import { failReads, failWrites } from "../scoring/__fixtures__/failing";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import { serverClientFor } from "../server-client";
import { recordBall, undoLastBall, type ScoringContext } from "./scoring";

const single: Step = { kind: "ball", ball: { runs: 1 } };
const dot: Step = { kind: "ball", ball: { runs: 0 } };

/** A tournament match one run from its end: 2 to win, 1 scored. */
async function oneRunFromTheEnd() {
  const side = stage2Driver(syntheticTables({ overs_per_innings: 1 }));
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  for (const step of [single, dot, dot, dot, dot, dot, single]) {
    await replay.step(step);
  }
  const match = () => side.ds.all("matches").find((m) => m.id === "M")!;
  const table = () =>
    side.ds
      .all("tournament_standings")
      .map((r) => ({ team: r.team_id, played: r.matches_played, points: r.points }))
      .sort((a, b) => String(a.team).localeCompare(String(b.team)));
  const winning = async (id: string): Promise<ScoringState> => {
    const ctx: ScoringContext = { ...side.ctx, clientActionId: id };
    const live = side.ds.all("live_state").find((l) => l.id === "M") as unknown as {
      striker_id: string;
      non_striker_id: string;
      bowler_id: string;
    };
    return recordBall(ctx, {
      p_match_id: "M",
      p_batsman_id: live.striker_id,
      p_non_striker_id: live.non_striker_id,
      p_bowler_id: live.bowler_id,
      p_runs_scored: 1,
    } as never);
  };
  return { side, match, table, winning };
}

const FINAL_TABLE = [
  { team: "TA", played: 1, points: 0 },
  { team: "TB", played: 1, points: 2 },
];

describe("the ball that ends a tournament match", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("is saved, and the table follows, when one read of the table fails", async () => {
    const { side, match, table, winning } = await oneRunFromTheEnd();
    failReads(side.ds, "tournament_standings", 1);
    const state = await winning("b1");
    expect(state.match_completed).toBe(true);
    expect(match().status).toBe("completed");
    expect(table()).toEqual(FINAL_TABLE);
  });

  it("is saved, and the table follows, when one write of the table fails", async () => {
    const { side, table, winning } = await oneRunFromTheEnd();
    failWrites(side.ds, "tournament_standings", 1);
    expect((await winning("b1")).match_completed).toBe(true);
    expect(table()).toEqual(FINAL_TABLE);
  });

  it("does not fail over the table, and says so in the log", async () => {
    const { side, match, table, winning } = await oneRunFromTheEnd();
    failReads(side.ds, "tournament_standings", 1000);
    expect((await winning("b1")).match_completed).toBe(true);
    expect(match().status).toBe("completed");
    expect(table()).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("points table"),
      expect.anything(),
    );
  });

  it("brings the table up to date when the phone sends it again", async () => {
    const { side, table, winning } = await oneRunFromTheEnd();
    const outage = failReads(side.ds, "tournament_standings", 1000);
    await winning("b1");
    outage.left = 0;
    const again = await winning("b1");
    expect(again.match_completed).toBe(true);
    expect(table()).toEqual(FINAL_TABLE);
  });

  it("brings the public scoreboard up to date when the phone sends it again", async () => {
    const { side, winning } = await oneRunFromTheEnd();
    const board = () =>
      side.ds.all("live_state").find((l) => l.id === "M") as unknown as {
        status: string;
        version: number;
      };
    const outage = failWrites(side.ds, "live_state", 1000);
    // The save itself stands, whatever the phone is told.
    await winning("b1").catch(() => undefined);
    expect(board().status).toBe("live");
    outage.left = 0;
    await winning("b1");
    expect(board().status).toBe("completed");
    // Nothing left to do: a third copy changes nothing for the viewers.
    const { version } = board();
    await winning("b1");
    expect(board().version).toBe(version);
  });
});

describe("undoing the ball that ended a tournament match", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("takes the result out of the table when the phone sends it again", async () => {
    const { side, match, table, winning } = await oneRunFromTheEnd();
    await winning("b1");
    const undo = () =>
      undoLastBall({ ...side.ctx, clientActionId: "u1" }, "M");
    const outage = failReads(side.ds, "tournament_standings", 1000);
    await undo();
    expect(match().status).toBe("live");
    expect(table()).toEqual(FINAL_TABLE);
    outage.left = 0;
    await undo();
    expect(table().every((r) => r.played === 0 && r.points === 0)).toBe(true);
  });
});

describe("settle_match", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  const client = (side: Awaited<ReturnType<typeof oneRunFromTheEnd>>["side"], id: string) =>
    serverClientFor({
      ds: side.ds,
      db: null,
      getUser: async () =>
        ({ id, email: null, phone: null, user_metadata: {} }) as never,
    });

  it("does what a lost ball's save left undone, for its scorers only", async () => {
    const { side, table, winning } = await oneRunFromTheEnd();
    const outage = failReads(side.ds, "tournament_standings", 1000);
    await winning("b1");
    outage.left = 0;
    const refused = await client(side, "somebody").rpc("settle_match", {
      p_match_id: "M",
    });
    expect(refused.error?.code).toBe("42501");
    expect(table()).toEqual([]);
    const { error } = await client(side, ADMIN).rpc("settle_match", {
      p_match_id: "M",
    });
    expect(error).toBeNull();
    expect(table()).toEqual(FINAL_TABLE);
  });
});
