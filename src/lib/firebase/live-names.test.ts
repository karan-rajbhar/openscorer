/**
 * Somebody corrects their name while they play. The scoreboard and the
 * scorecard of a live match keep a store of names that every ball takes over
 * from the one before it: a name that was wrong in the first over was wrong
 * until the match ended.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { derivedFieldsDataSource } from "./derived-fields";
import { liveScorecardView, type LiveScorecardDoc } from "./live-scorecard";
import type { LiveStateDoc } from "./live-state";
import { GoldenReplay, SYNTHETIC_ROSTERS, syntheticTables } from "./scoring/__fixtures__/golden";
import { countingDataSource } from "./scoring/__fixtures__/legacy";
import { stage2Driver } from "./scoring/__fixtures__/stage2";
import type { InningsRow } from "./types";

async function underWay() {
  const side = stage2Driver(syntheticTables());
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  await replay.step({ kind: "ball", ball: { runs: 1 } });
  const innings = (await replay.currentInnings()) as InningsRow;
  const atTheCrease = (faces: boolean) => innings.batting!.find((b) => b.is_current_batsman && b.is_striker === faces)!.user_id;
  const { ds, stats } = countingDataSource(side.ds);
  return {
    replay,
    striker: atTheCrease(true),
    nonStriker: atTheCrease(false),
    bowler: innings.bowling!.find((b) => b.is_current_bowler)!.user_id,
    /** The profile saved, as every way to change a name does it; what that read and wrote. */
    rename: async (id: string, full_name: string) => {
      const { reads, writes } = stats;
      await derivedFieldsDataSource(ds).update("users", id, { full_name });
      return { reads: stats.reads - reads, writes: stats.writes - writes };
    },
    finish: () => side.ds.update("matches", "M", { status: "completed" }),
    board: async () => (await side.ds.getById("live_state", "M")) as unknown as LiveStateDoc,
    card: async () => (await side.ds.getById("live_scorecard", "M")) as unknown as LiveScorecardDoc,
  };
}

const namesOn = (card: LiveScorecardDoc) => {
  const [innings] = liveScorecardView(card).innings as unknown as { batting_performances: { user: { full_name: string } }[]; bowling_performances: { user: { full_name: string } }[] }[];
  return [...innings!.batting_performances, ...innings!.bowling_performances].map((row) => row.user.full_name);
};

describe("a name corrected during the match", () => {
  it("is right on the scoreboard and the scorecard at once, and stays right with the next ball", async () => {
    const m = await underWay();
    const before = await m.board();
    await m.rename(m.striker, "Asha Rao");
    await m.rename(m.nonStriker, "Bela Iyer");
    await m.rename(m.bowler, "Chitra Sen");

    const board = await m.board();
    expect(board).toMatchObject({ striker_name: "Asha Rao", non_striker_name: "Bela Iyer", current_bowler_name: "Chitra Sen", version: before.version + 3 });
    // No graphic plays again for it.
    expect(board.events).toEqual([]);
    expect(namesOn(await m.card())).toEqual(expect.arrayContaining(["Asha Rao", "Bela Iyer", "Chitra Sen"]));
    // The page that follows the scorecard has the scoreboard from there.
    expect((await m.card()).live).toMatchObject({ striker_name: "Asha Rao", version: board.version });

    await m.replay.step({ kind: "ball", ball: { runs: 1 } });
    expect(await m.board()).toMatchObject({ striker_name: "Bela Iyer", non_striker_name: "Asha Rao", current_bowler_name: "Chitra Sen" });
    expect(namesOn(await m.card())).toEqual(expect.arrayContaining(["Asha Rao", "Bela Iyer", "Chitra Sen"]));
  });

  it("names the batter who is out, too", async () => {
    const m = await underWay();
    await m.replay.step({ kind: "ball", ball: { wicket: "bowled" } });
    const out = (await m.board()).last_wicket!.player_id;
    await m.rename(out, "Asha Rao");
    expect((await m.board()).last_wicket).toMatchObject({ player_id: out, name: "Asha Rao" });
  });

  it("leaves a match that is over alone: its page reads the names fresh", async () => {
    const m = await underWay();
    // The first one also makes the squads' lists, which these teams have none of yet.
    await m.rename(m.striker, "Asha R");
    const live = await m.rename(m.striker, "Asha Rao");
    await m.finish();
    const before = [await m.board(), await m.card()];
    const over = await m.rename(m.striker, "Asha N Rao");
    expect([await m.board(), await m.card()]).toEqual(before);
    // What a live match costs on top.
    expect({ reads: live.reads - over.reads, writes: live.writes - over.writes }).toEqual({ reads: 2, writes: 2 });
  });
});
