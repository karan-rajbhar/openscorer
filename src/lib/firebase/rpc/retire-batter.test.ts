/** A batter retires once: a button tapped twice must not cost two wickets. */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import type { InningsRow } from "../types";
import { retireBatter, setCurrentBatsmen } from "./scoring";

function setup() {
  const side = stage2Driver(syntheticTables({ overs_per_innings: 5 }), true);
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  const retire = (type: string) =>
    retireBatter(side.ctx, { p_match_id: "M", p_player_id: "a2", p_type: type });
  const innings = () =>
    (side.ds.all("innings") as unknown as InningsRow[]).find(
      (i) => i.id === "INN1",
    )!;
  return { side, replay, retire, innings };
}

describe("retiring a batter", () => {
  it("is refused for one who is out already", async () => {
    const { replay, retire, innings } = setup();
    await replay.step({ kind: "ball", ball: { runs: 0 } });
    await retire("retired_out");
    await expect(retire("retired_out")).rejects.toThrow("player_already_out");
    await expect(retire("retired_hurt")).rejects.toThrow("player_already_out");
    expect(innings().total_wickets).toBe(1);
  });

  it("can happen again to one who was hurt and came back, and end as out", async () => {
    const { side, replay, retire, innings } = setup();
    await replay.step({ kind: "ball", ball: { runs: 0 } });
    await retire("retired_hurt");
    await setCurrentBatsmen(side.ctx, "M", "a2", "a1");
    await retire("retired_hurt");
    await retire("retired_out");
    expect(innings().total_wickets).toBe(1);
  });
});
