/**
 * Two phones scoring one match (6 Dec): phone A loses signal with a
 * delivery queued, phone B scores that delivery meanwhile, then A's queued
 * one arrives. With the score it was entered against (`ctx.basis`), the
 * engine refuses it (`scored_elsewhere`) instead of recording the delivery
 * twice; without one (older clients) it behaves as before.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { scoreBasisOf, type ScoreBasis } from "~/lib/score-basis";
import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import { ballLogOf, type OversRow } from "../scorecard";
import type { InningsRow } from "../types";
import {
  endInnings,
  recordBall,
  setCurrentBatsmen,
  setCurrentBowler,
  undoLastBall,
} from "./scoring";

describe.each([true, false])(
  "a scoring action entered against an old score (incremental: %s)",
  (incremental) => {
    const setup = async () => {
      const side = stage2Driver(syntheticTables(), incremental);
      const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
      await replay.step({ kind: "ball", ball: { runs: 1 } });
      const current = async () =>
        (await replay.currentInnings()) as InningsRow;
      const crease = async () => {
        const inn = await current();
        return {
          p_match_id: "M",
          p_batsman_id: inn.batting!.find(
            (b) => b.is_current_batsman && b.is_striker,
          )!.user_id,
          p_non_striker_id: inn.batting!.find(
            (b) => b.is_current_batsman && !b.is_striker,
          )!.user_id,
          p_bowler_id: inn.bowling!.find((b) => b.is_current_bowler)!.user_id,
        };
      };
      const balls = () =>
        ballLogOf(side.ds.all("overs") as unknown as OversRow[]).length;
      return { side, replay, current, crease, balls };
    };

    it("refuses a delivery when the other phone has scored since", async () => {
      const { side, replay, current, crease, balls } = await setup();
      // Phone A shows the score now, and queues a dot ball.
      const seen = scoreBasisOf(await current())!;
      const queued = await crease();

      // Phone B scores that delivery (a two: same batters on strike).
      await replay.step({ kind: "ball", ball: { runs: 2 } });
      const n = balls();

      // Phone A's ball arrives: the batters match, so before this it was
      // recorded a second time.
      await expect(
        recordBall(
          { ...side.ctx, clientActionId: "a-1", basis: seen },
          { ...queued, p_runs_scored: 0 },
        ),
      ).rejects.toThrow(/scored_elsewhere/);
      expect(balls()).toBe(n);

      // Against the score as it is, it is recorded.
      const fresh = scoreBasisOf(await current())!;
      await recordBall(
        { ...side.ctx, clientActionId: "a-2", basis: fresh },
        { ...(await crease()), p_runs_scored: 0 },
      );
      expect(balls()).toBe(n + 1);

      // Its resend after a lost reply still reads as applied, though the
      // score has moved since (by that very ball).
      await recordBall(
        { ...side.ctx, clientActionId: "a-2", basis: fresh },
        { ...queued, p_runs_scored: 0 },
      );
      expect(balls()).toBe(n + 1);

      // Without a basis (an older client's queue): as before.
      await recordBall(
        { ...side.ctx, clientActionId: "old-1" },
        { ...(await crease()), p_runs_scored: 1 },
      );
      expect(balls()).toBe(n + 2);
    });

    it("refuses an undo when the other phone has scored since", async () => {
      const { side, replay, current, balls } = await setup();
      const seen = scoreBasisOf(await current())!;
      await replay.step({ kind: "ball", ball: { runs: 4 } });
      const n = balls();

      // The undo was meant for the ball phone A saw last, not phone B's.
      await expect(
        undoLastBall({ ...side.ctx, clientActionId: "u-1", basis: seen }, "M"),
      ).rejects.toThrow(/scored_elsewhere/);
      expect(balls()).toBe(n);

      await undoLastBall(
        {
          ...side.ctx,
          clientActionId: "u-2",
          basis: scoreBasisOf(await current()),
        },
        "M",
      );
      expect(balls()).toBe(n - 1);
    });

    it("goes by the innings and its balls alone when the phone knows no more", async () => {
      const { side, replay, current, crease, balls } = await setup();
      const { innings, balls: seen } = scoreBasisOf(await current())!;
      const enter = async (id: string, basis: { innings: number; balls: number }) =>
        recordBall(
          { ...side.ctx, clientActionId: id, basis },
          { ...(await crease()), p_runs_scored: 0 },
        );
      await replay.step({ kind: "ball", ball: { runs: 2 } });
      const n = balls();
      await expect(enter("a-1", { innings, balls: seen })).rejects.toThrow(/scored_elsewhere/);
      await expect(enter("a-2", { innings: 2, balls: seen + 1 })).rejects.toThrow(/scored_elsewhere/);
      expect(balls()).toBe(n);
      await enter("a-3", { innings, balls: seen + 1 });
      // One of the phone's own was refused before it: nobody else has scored.
      await enter("a-4", { innings, balls: seen + 3 });
      expect(balls()).toBe(n + 2);
    });

    it("compares an undo with the innings of the ball it takes back too", async () => {
      const { side, replay, crease, balls } = await setup();
      const scoreOf = (n: number) =>
        scoreBasisOf((side.ds.all("innings") as unknown as InningsRow[]).find((i) => i.innings_number === n))!;
      const undo = (id: string, basis: ScoreBasis) =>
        undoLastBall({ ...side.ctx, clientActionId: id, basis }, "M");
      await endInnings(side.ctx, "M");
      const seen = scoreOf(1);
      const n = balls();
      // The other scorer goes on in the next innings: their ball stays.
      await setCurrentBatsmen(side.ctx, "M", "b1", "b2");
      await setCurrentBowler(side.ctx, "M", "a11");
      await recordBall(side.ctx, { ...(await crease()), p_runs_scored: 6 });
      await expect(undo("u-1", seen)).rejects.toThrow(/scored_elsewhere/);
      // The balls alone name one that is not there: it was refused.
      await expect(undo("u-2", { innings: 2, balls: 2 })).rejects.toThrow(/scored_elsewhere/);
      expect(balls()).toBe(n + 1);
      await undo("u-3", { innings: 2, balls: 1 });
      // Nothing scored in it: the innings before opens again.
      await undo("u-4", seen);
      expect(balls()).toBe(n - 1);
      expect((await replay.currentInnings())!.innings_number).toBe(1);
    });

    it("refuses a bowler change made before the other phone's balls", async () => {
      const { side, replay, current } = await setup();
      const seen = scoreBasisOf(await current())!;
      await replay.step({ kind: "ball", ball: { runs: 0 } });
      const bowler = (await current()).bowling!.find(
        (b) => b.is_current_bowler,
      )!.user_id;

      await expect(
        setCurrentBowler(
          { ...side.ctx, clientActionId: "b-1", basis: seen },
          "M",
          "b10",
        ),
      ).rejects.toThrow(/scored_elsewhere/);
      expect(
        (await current()).bowling!.find((b) => b.is_current_bowler)!.user_id,
      ).toBe(bowler);
    });
  },
);
