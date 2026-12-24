/**
 * Undo returns the crease and the bowler the undone entry was recorded
 * with: what the scoring screen showed just before it, which instant undo
 * (`~/lib/scoring-undo`) shows at once. And a bowler brought on in the middle
 * of an over is still on after a correction or an event.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import type { OversRow } from "../scorecard";
import type { InningsRow } from "../types";
import {
  awardPenaltyRuns,
  replaceBatter,
  retireBatter,
  setCurrentBatsmen,
  setCurrentBowler,
  undoLastBall,
  updateBall,
} from "./scoring";

function setup(incremental: boolean) {
  const side = stage2Driver(
    syntheticTables({ overs_per_innings: 5 }),
    incremental,
  );
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  /** Striker, non-striker and current bowler, as stored. */
  const crease = () => {
    const inn = (side.ds.all("innings") as unknown as InningsRow[]).find(
      (i) => i.id === "INN1",
    )!;
    const at = (inn.batting ?? []).filter((b) => b.is_current_batsman);
    return {
      striker: at.find((b) => b.is_striker)?.user_id ?? null,
      nonStriker: at.find((b) => !b.is_striker)?.user_id ?? null,
      bowler:
        (inn.bowling ?? []).find((b) => b.is_current_bowler)?.user_id ?? null,
    };
  };
  return { side, replay, crease };
}

describe.each([true, false])("undo (incremental: %s)", (incremental) => {
  it("restores the striker chosen by hand", async () => {
    const { side, replay, crease } = setup(incremental);
    // a1's single puts a2 on strike; the scorer puts a1 back on strike.
    await replay.step({ kind: "ball", ball: { runs: 1 } });
    expect(crease()).toMatchObject({ striker: "a2", nonStriker: "a1" });
    await replay.step({
      kind: "ball",
      ball: { batsman: "a1", nonStriker: "a2", runs: 0 },
    });
    await undoLastBall(side.ctx, "M");
    expect(crease()).toEqual({ striker: "a1", nonStriker: "a2", bowler: "b7" });
  });

  it("restores the bowler changed in the middle of the over", async () => {
    const { side, replay, crease } = setup(incremental);
    await replay.step({ kind: "ball", ball: { runs: 0 } });
    await replay.step({ kind: "ball", ball: { runs: 0 } });
    expect(crease().bowler).toBe("b7");
    await replay.step({ kind: "ball", ball: { runs: 0, bowler: "b8" } });
    const before = crease();
    expect(before.bowler).toBe("b8");
    await undoLastBall(side.ctx, "M");
    expect(crease()).toEqual({ ...before, bowler: "b8" });
  });

  it("restores the crease a retirement was recorded at", async () => {
    const { side, replay, crease } = setup(incremental);
    await replay.step({ kind: "ball", ball: { runs: 0 } });
    // The scorer puts a2 on strike (the log has a1), then a2 retires hurt.
    await setCurrentBatsmen(side.ctx, "M", "a2", "a1");
    await retireBatter(side.ctx, {
      p_match_id: "M",
      p_player_id: "a2",
      p_type: "retired_hurt",
    });
    expect(crease()).toMatchObject({ striker: null, nonStriker: "a1" });
    await undoLastBall(side.ctx, "M");
    expect(crease()).toEqual({ striker: "a2", nonStriker: "a1", bowler: "b7" });
  });
});

describe("a bowler brought on in the middle of the over", () => {
  /** b7 bowls so many dot balls, then b8 is brought on. */
  async function broughtOnAfter(balls: number) {
    const { side, replay, crease } = setup(true);
    for (let i = 0; i < balls; i += 1) {
      await replay.step({ kind: "ball", ball: { runs: 0 } });
    }
    await setCurrentBowler(side.ctx, "M", "b8");
    /** b7's last ball was this instead. */
    const correct = (extra: string | null, runs: number) => {
      const [over] = side.ds.all("overs") as unknown as OversRow[];
      return updateBall(side.ctx, {
        p_match_id: "M",
        p_ball_id: over!.balls.at(-1)!.id!,
        p_runs_scored: extra ? 0 : runs,
        p_extras: extra ? runs : 0,
        p_extra_type: extra,
        p_is_wicket: false,
      });
    };
    return { side, crease, correct };
  }
  type Changed = Awaited<ReturnType<typeof broughtOnAfter>>;

  it.each<[string, (at: Changed) => Promise<unknown>]>([
    ["the ball before is corrected", ({ correct }) => correct(null, 4)],
    [
      "a batter retires",
      ({ side: { ctx } }) =>
        retireBatter(ctx, { p_match_id: "M", p_player_id: "a1", p_type: "retired_hurt" }),
    ],
    [
      "that retirement is undone",
      async ({ side: { ctx } }) => {
        await retireBatter(ctx, { p_match_id: "M", p_player_id: "a1", p_type: "retired_hurt" });
        await undoLastBall(ctx, "M");
      },
    ],
    [
      "runs go to the fielding side",
      ({ side: { ctx } }) =>
        awardPenaltyRuns(ctx, { p_match_id: "M", p_runs: 5, p_type: "penalty", p_team_id: "TB" }),
    ],
    [
      "a batter is replaced",
      ({ side: { ctx } }) =>
        replaceBatter(ctx, { p_match_id: "M", p_from_id: "a1", p_to_id: "a5" }),
    ],
  ])("still bowls when %s", async (_what, change) => {
    const at = await broughtOnAfter(3);
    await change(at);
    expect(at.crease().bowler).toBe("b8");
  });

  const RETIRES = (ctx: Changed["side"]["ctx"]) =>
    retireBatter(ctx, { p_match_id: "M", p_player_id: "a1", p_type: "retired_hurt" });
  const FIELDING_RUNS = (ctx: Changed["side"]["ctx"]) =>
    awardPenaltyRuns(ctx, { p_match_id: "M", p_runs: 5, p_type: "penalty", p_team_id: "TB" });

  // As every phone shows it: the time before what is undone.
  it.each([
    ["a retirement", RETIRES],
    ["runs to the fielding side", FIELDING_RUNS],
  ])("goes with the undo of %s they came on after", async (_what, entry) => {
    const { side, crease } = await broughtOnAfter(3);
    await entry(side.ctx);
    await setCurrentBowler(side.ctx, "M", "b9");
    await undoLastBall(side.ctx, "M");
    expect(crease().bowler).toBe("b8");

    await setCurrentBowler(side.ctx, "M", "b7");
    await entry(side.ctx);
    await setCurrentBowler(side.ctx, "M", "b9");
    await undoLastBall(side.ctx, "M");
    expect(crease().bowler).toBe("b7");
  });

  it("does not finish the over before, when that is one ball short after all", async () => {
    const { crease, correct } = await broughtOnAfter(6);
    await correct("wide", 1);
    expect(crease().bowler).toBe("b7");
  });

  it("is off when somebody else bowled the whole over", async () => {
    const { side, crease } = await broughtOnAfter(3);
    await side.reassignBowler("M", "b9");
    expect(crease().bowler).toBe("b9");
  });
});

describe("a strike turned by hand", () => {
  /** A dot ball, then a1's single: a2 would face, but the scorer has a1 face again. */
  async function turned(incremental = true) {
    const { side, replay, crease } = setup(incremental);
    await replay.step({ kind: "ball", ball: { runs: 0 } });
    await replay.step({ kind: "ball", ball: { runs: 1 } });
    await setCurrentBatsmen(side.ctx, "M", "a1", "a2");
    /** Ball `n` was so many runs instead. */
    const correct = (n: number, runs: number) => {
      const [over] = side.ds.all("overs") as unknown as OversRow[];
      return updateBall(side.ctx, {
        p_match_id: "M",
        p_ball_id: over!.balls[n]!.id!,
        p_runs_scored: runs,
        p_extras: 0,
        p_extra_type: null,
        p_is_wicket: false,
      });
    };
    return { side, replay, crease, correct };
  }
  type Turned = Awaited<ReturnType<typeof turned>>;
  const FIELDING_RUNS = { p_match_id: "M", p_runs: 5, p_type: "penalty", p_team_id: "TB" };

  it.each<[string, (at: Turned) => Promise<unknown>, string?]>([
    ["an earlier ball is corrected", ({ correct }) => correct(0, 4)],
    ["the last ball is, and they crossed all the same", ({ correct }) => correct(1, 3)],
    ["the last ball is, as there was no run", ({ correct }) => correct(1, 0)],
    ["somebody else bowled the over", ({ side }) => side.reassignBowler("M", "b9")],
    ["runs go to the fielding side", ({ side: { ctx } }) => awardPenaltyRuns(ctx, FIELDING_RUNS)],
    [
      "the other batter is replaced",
      ({ side: { ctx } }) =>
        replaceBatter(ctx, { p_match_id: "M", p_from_id: "a2", p_to_id: "a5" }),
      "a5",
    ],
  ])("stays when %s", async (_what, change, other = "a2") => {
    const at = await turned();
    await change(at);
    expect(at.crease()).toMatchObject({ striker: "a1", nonStriker: other });
  });

  it.each([true, false])("turns with the next run (incremental: %s)", async (incremental) => {
    const { replay, crease } = await turned(incremental);
    await replay.step({ kind: "ball", ball: { batsman: "a1", nonStriker: "a2", runs: 1 } });
    expect(crease()).toMatchObject({ striker: "a2", nonStriker: "a1" });
  });
});
