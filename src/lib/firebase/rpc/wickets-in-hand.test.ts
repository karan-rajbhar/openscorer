import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import type { OversRow } from "../scorecard";
import { updateBall, type UpdateBallArgs } from "./scoring";

const START = "2026-01-10T09:00:00.000Z";
/** A squad with `there` as the match began, and `late` as they walked in. */
const squad = (there: number, late = 0) =>
  Array.from({ length: there + late }, (_, i) => ({
    user_id: `p${i}`,
    created_at: i < there ? "2026-01-10T08:00:00.000Z" : "2026-01-10T09:20:00.000Z",
  }));
type Squad = { user_id: string; created_at?: string }[];

/** Alpha make 6 in their over, Bravo pass them with two fours, nobody out. */
async function wonBy(bravo: Squad, alpha: Squad) {
  const side = stage2Driver(
    syntheticTables({ overs_per_innings: 1, actual_start_time: START }),
  );
  await side.ds.update("teams", "TB", { roster: bravo });
  await side.ds.update("teams", "TA", { roster: alpha });
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  const ball = (runs: number) => replay.step({ kind: "ball", ball: { runs } });
  for (const runs of [1, 1, 1, 1, 1, 1, 4, 4]) await ball(runs);
  const match = () => side.ds.all("matches")[0]!;
  return { side, replay, ball, match, said: () => match().result_description };
}

describe("the wickets in hand of a chase that is won", () => {
  it.each([
    // [the side that chases, the other one, the wickets it wins by]
    ["both named as they walk in", squad(0, 2), squad(0, 3), 10],
    ["nobody but the two at the crease, named before the toss", squad(2), squad(3), 2],
    ["eight, there from the start", squad(8), squad(11), 7],
    ["half of it there", squad(4, 4), squad(11), 7],
    ["less than half: as many as the others", squad(3, 5), squad(9), 8],
    ["as many named as the others have", squad(0, 6), squad(6), 5],
    ["more named than the others have", squad(0, 7), squad(6), 10],
    ["the others named as they walk in too", squad(1, 4), squad(2, 6), 10],
    ["when they joined is not known", [{ user_id: "p" }, ...squad(4)], squad(11), 4],
  ])("%s", async (_, bravo, alpha, wickets) => {
    const { said } = await wonBy(bravo, alpha);
    expect(said()).toBe(`Bravo won by ${wickets} wickets`);
  });

  it("is said the same after an undo and the same ball again", async () => {
    const { replay, ball, said } = await wonBy(squad(0, 2), squad(0, 3));
    await replay.step({ kind: "undo" });
    expect(said()).toBeNull();
    await ball(4);
    expect(said()).toBe("Bravo won by 10 wickets");
  });

  it("is said the same by a correction, whoever has joined since the end", async () => {
    const { side, said, match } = await wonBy(squad(3, 3), squad(0, 2));
    expect(said()).toBe("Bravo won by 5 wickets");
    const since = squad(5).map((p) => ({ ...p, created_at: "2999-01-01T00:00:00.000Z" }));
    await side.ds.update("teams", "TB", { roster: [...squad(3, 3), ...since] });
    // A six for the last four.
    const chase = (side.ds.all("overs") as unknown as OversRow[]).at(-1)!;
    await updateBall(side.ctx, {
      p_match_id: "M",
      p_ball_id: chase.balls.at(-1)!.id,
      p_runs_scored: 6,
      p_extras: 0,
      p_extra_type: null,
      p_is_wicket: false,
    });
    expect(side.ds.all("innings").at(-1)).toMatchObject({ total_runs: 10 });
    expect(match()).toMatchObject({ status: "completed", win_margin: 5 });
    expect(said()).toBe("Bravo won by 5 wickets");
  });

  it("goes by the squad as it was then in a correction, whoever has left since", async () => {
    const { side, said } = await wonBy(squad(8), squad(11));
    expect(said()).toBe("Bravo won by 7 wickets");
    await side.ds.update("teams", "TB", { roster: squad(5) });
    const chase = (side.ds.all("overs") as unknown as OversRow[]).at(-1)!;
    const corrected = (more: Partial<UpdateBallArgs>) =>
      updateBall(side.ctx, {
        p_match_id: "M",
        p_ball_id: chase.balls.at(-1)!.id,
        p_runs_scored: 6,
        ...more,
      });
    await corrected({});
    expect(said()).toBe("Bravo won by 7 wickets");
    await corrected({ p_is_wicket: true, p_dismissal_type: "run_out" });
    expect(said()).toBe("Bravo won by 6 wickets");
  });
});
