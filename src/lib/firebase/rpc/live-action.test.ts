/**
 * Two phones scoring one match: each version of `live_state` names the
 * action behind it. `last_change` alone could not tell a phone whose change
 * it was: a crease or a bowler change keeps the one of the last ball, so a
 * co-scorer's next batter read as an echo of this phone's own wicket.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { bumpLiveState, type LiveStateDoc } from "../live-state";
import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import type { InningsRow } from "../types";
import {
  recordBall,
  setCurrentBatsmen,
  setCurrentBowler,
  undoLastBall,
} from "./scoring";

describe.each([true, false])(
  "the action behind a version of live_state (incremental: %s)",
  (incremental) => {
    it("names the one that wrote it, and none for what no action wrote", async () => {
      const side = stage2Driver(syntheticTables(), incremental);
      const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
      await replay.step({ kind: "ball", ball: { runs: 1 } });
      const live = async () =>
        (await side.ds.getById("live_state", "M")) as unknown as LiveStateDoc;
      const innings = (await replay.currentInnings()) as InningsRow;
      const [striker, other] = [true, false].map(
        (faces) =>
          innings.batting!.find(
            (b) => b.is_current_batsman && b.is_striker === faces,
          )!.user_id,
      ) as [string, string];
      const bowler = innings.bowling!.find((b) => b.is_current_bowler)!.user_id;

      await recordBall({ ...side.ctx, clientActionId: "my-ball" }, {
        p_match_id: "M",
        p_batsman_id: striker,
        p_non_striker_id: other,
        p_bowler_id: bowler,
        p_runs_scored: 0,
      });
      const ball = await live();
      expect(ball.client_action).toBe("my-ball");

      await setCurrentBatsmen(
        { ...side.ctx, clientActionId: "their-batters" },
        "M",
        other,
        striker,
      );
      expect(await live()).toMatchObject({
        client_action: "their-batters",
        last_change: ball.last_change,
      });

      await setCurrentBowler(
        { ...side.ctx, clientActionId: "their-bowler" },
        "M",
        "b10",
      );
      expect((await live()).client_action).toBe("their-bowler");

      await undoLastBall({ ...side.ctx, clientActionId: "my-undo" }, "M");
      expect((await live()).client_action).toBe("my-undo");

      const before = (await live()).version;
      await bumpLiveState(side.ds, "M");
      expect(await live()).toMatchObject({
        version: before + 1,
        client_action: null,
      });
    });
  },
);
