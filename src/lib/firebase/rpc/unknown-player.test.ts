/**
 * A new player whose addition was refused with the ball before it was still
 * in the squad on that phone. Picked there, the server took the id as it came,
 * and the balls were nobody's: no name in the scorecard, no profile.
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
import { setCurrentBowler, updateBall } from "./scoring";

const GHOST = "never-saved";

async function started() {
  const side = stage2Driver(syntheticTables({ overs_per_innings: 5 }));
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  await replay.step({ kind: "ball", ball: { runs: 1 } });
  const ball = () =>
    (side.ds.all("overs") as unknown as OversRow[])[0]!.balls[0]!;
  const edit = (who: { p_bowler_id?: string; p_batsman_id?: string }) =>
    updateBall(side.ctx, {
      p_match_id: "M",
      p_ball_id: ball().id,
      p_runs_scored: 1,
      p_extras: 0,
      ...who,
    });
  const bowling = async () =>
    ((await replay.currentInnings()) as InningsRow).bowling!.find(
      (b) => b.is_current_bowler,
    )?.user_id;
  return { side, ball, edit, bowling };
}

describe("a player nobody knows", () => {
  it("is not taken as the bowler, nor for a ball that is corrected", async () => {
    const { side, ball, edit, bowling } = await started();
    const before = ball();
    const bowler = await bowling();
    await expect(setCurrentBowler(side.ctx, "M", GHOST)).rejects.toThrow(
      "player_not_in_team",
    );
    await expect(edit({ p_bowler_id: GHOST })).rejects.toThrow(
      "player_not_in_team",
    );
    await expect(edit({ p_batsman_id: GHOST })).rejects.toThrow(
      "player_not_in_team",
    );
    expect(await bowling()).toBe(bowler);
    expect(ball()).toEqual(before);
  });

  it("is not somebody with a profile who is in no squad, or was taken out of it since", async () => {
    const { side, ball, edit, bowling } = await started();
    await side.ds.insert("users", [{ id: "stand-in", full_name: "Stand In" }]);
    await setCurrentBowler(side.ctx, "M", "stand-in");
    expect(await bowling()).toBe("stand-in");
    await side.ds.delete("team_players", "tp_b7");
    await setCurrentBowler(side.ctx, "M", "b7");
    expect(await bowling()).toBe("b7");
    await edit({ p_bowler_id: "stand-in" });
    expect(ball().bowler_id).toBe("stand-in");
  });

  it("is not somebody who was put together with another player since", async () => {
    const { side, bowling } = await started();
    await side.ds.delete("users", "b7");
    await side.ds.delete("team_players", "tp_b7");
    await side.ds.insert("player_merges", [{ id: "b7", to: "b8" }]);
    await setCurrentBowler(side.ctx, "M", "b7");
    expect(await bowling()).toBe("b7");
  });

  it("is not somebody who bowled in this innings already", async () => {
    const { side, bowling } = await started();
    const first = (await bowling())!;
    await setCurrentBowler(side.ctx, "M", "b7");
    await side.ds.delete("users", first);
    await side.ds.delete("team_players", `tp_${first}`);
    await setCurrentBowler(side.ctx, "M", first);
    expect(await bowling()).toBe(first);
  });

  it("is looked for only when somebody is in no squad", async () => {
    const { side, edit } = await started();
    const read = vi.spyOn(side.ds, "getById");
    await setCurrentBowler(side.ctx, "M", "b7");
    await edit({ p_bowler_id: "b7" });
    const looked = () =>
      read.mock.calls.filter(
        ([table]) => table === "users" || table === "player_merges",
      );
    expect(looked()).toEqual([]);
    await side.ds.insert("users", [{ id: "stand-in", full_name: "Stand In" }]);
    await setCurrentBowler(side.ctx, "M", "stand-in");
    expect(looked()).toEqual([["users", "stand-in"]]);
  });
});
