import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "../scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "../scoring/__fixtures__/stage2";
import { checkBallArgs } from "../scoring/ball-docs";
import type { OversRow } from "../scorecard";
import { callRpc } from "./index";
import { awardPenaltyRuns, retireBatter, updateBall } from "./scoring";

/** What no scoring screen sends: a request made by hand can. */
const NO_RUNS = [-1, 100, 1.5, NaN, Infinity, "4", {}] as unknown as number[];
const NO_TEXT = [{ a: 1 }, ["x"], 5, "x".repeat(501)] as unknown as string[];

let side: Stage2Side;
const stored = () =>
  JSON.stringify([side.ds.all("innings"), side.ds.all("overs")]);

beforeEach(async () => {
  side = stage2Driver(
    syntheticTables({ overs_per_innings: 3, wickets_per_innings: 10 }),
    true,
  );
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  for (let i = 0; i < 3; i += 1) {
    await replay.step({ kind: "ball", ball: { runs: 1 } });
  }
});

describe("runs are whole numbers up to 99 on every path", () => {
  it("for a ball", () => {
    const ball = {
      p_match_id: "M",
      p_bowler_id: "b1",
      p_batsman_id: "a1",
      p_non_striker_id: "a2",
    };
    for (const runs of NO_RUNS) {
      for (const field of ["p_runs_scored", "p_extras"]) {
        expect(checkBallArgs({ ...ball, [field]: runs })).toEqual({
          ok: false,
          code: "invalid_input",
        });
      }
    }
    for (const runs of [0, 6, 99, null, undefined]) {
      expect(
        checkBallArgs({ ...ball, p_runs_scored: runs, p_extras: runs }).ok,
      ).toBe(true);
    }
    expect(
      checkBallArgs({ ...ball, p_commentary: "x".repeat(2001) }).ok,
    ).toBe(false);
  });

  it("for a ball that is edited", async () => {
    const over = side.ds.all("overs")[0] as unknown as OversRow;
    const before = stored();
    const edit = (runs: number, extras: number) =>
      updateBall(side.ctx, {
        p_match_id: "M",
        p_ball_id: over.balls[0]!.id,
        p_runs_scored: runs,
        p_extras: extras,
      });
    for (const runs of NO_RUNS) {
      await expect(edit(runs, 0)).rejects.toThrow("invalid_input");
      await expect(edit(0, runs)).rejects.toThrow("invalid_input");
    }
    expect(stored()).toBe(before);
    await edit(4, 0);
    expect(stored()).not.toBe(before);
  });

  it("and ids are short text", async () => {
    const ball = {
      p_match_id: "M",
      p_bowler_id: "b1",
      p_batsman_id: "a1",
      p_non_striker_id: "a2",
      p_is_wicket: true,
      p_dismissal_type: "caught",
    };
    for (const id of [{ a: 1 }, 5, "x".repeat(129)] as unknown as string[]) {
      expect(checkBallArgs({ ...ball, p_fielder_id: id })).toEqual({
        ok: false,
        code: "invalid_input",
      });
      await expect(
        updateBall(side.ctx, {
          p_match_id: "M",
          p_ball_id: (side.ds.all("overs")[0] as unknown as OversRow).balls[0]!.id,
          p_runs_scored: 0,
          p_extras: 0,
          p_is_wicket: true,
          p_dismissal_type: "caught",
          p_fielder_id: id,
        } as Parameters<typeof updateBall>[1]),
      ).rejects.toThrow("invalid_input");
    }
    expect(checkBallArgs({ ...ball, p_fielder_id: "b2" }).ok).toBe(true);
    // The id an action is remembered by, on the innings.
    await expect(
      callRpc(
        "record_ball",
        { p_match_id: "M", p_client_action_id: "x".repeat(129) },
        { ds: side.ds, db: null, uid: "u", user: null } as never,
      ),
    ).rejects.toThrow("invalid_input");
  });

  it("for penalty and bonus runs, with a short reason", async () => {
    const before = stored();
    const award = (p_runs: number, p_reason = "Fake fielding", p_team_id = "TA") =>
      awardPenaltyRuns(side.ctx, {
        p_match_id: "M",
        p_runs,
        p_type: "penalty",
        p_reason,
        p_team_id,
      });
    for (const team of ["TA", "TB"]) {
      for (const runs of [0, ...NO_RUNS]) {
        await expect(award(runs, "x", team)).rejects.toThrow("invalid_input");
      }
      for (const reason of NO_TEXT) {
        await expect(award(5, reason, team)).rejects.toThrow("invalid_input");
      }
    }
    expect(stored()).toBe(before);
    await award(5);
    expect(stored()).not.toBe(before);
  });

  it("and a retirement's reason is short text too", async () => {
    const before = stored();
    for (const reason of NO_TEXT) {
      await expect(
        retireBatter(side.ctx, {
          p_match_id: "M",
          p_player_id: "A1",
          p_type: "retired_hurt",
          p_reason: reason,
        }),
      ).rejects.toThrow("invalid_input");
    }
    expect(stored()).toBe(before);
  });
});
