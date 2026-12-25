/**
 * "The last batter bats on alone" (`last_man_stands`): who is left when no
 * partner is, bats on with the other end empty, until they are out too. Each
 * case by the one-ball path and by the recompute of the whole log.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { nrrFigures } from "~/lib/tournament-standings";
import { syntheticTables } from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import { ballLogOf, type OversRow } from "../scorecard";
import type { InningsRow, LiveMatchStateRow, MatchesRow } from "../types";
import {
  awardPenaltyRuns,
  recordBall,
  replaceBatter,
  replacePlayer,
  retireBatter,
  setCurrentBatsmen,
  setCurrentBowler,
  startSuperOver,
  swapBatters,
  undoLastBall,
  updateBall,
} from "./scoring";

/** Two wickets a side, and the last batter bats on alone. */
const RULES: Partial<MatchesRow> = { wickets_per_innings: 2, last_man_stands: true, overs_per_innings: 3 };

describe.each([true, false])("the last batter bats on alone (one ball at a time: %s)", (incremental) => {
  function match(rules: Partial<MatchesRow> = RULES) {
    const { ds, ctx } = stage2Driver(syntheticTables(rules), incremental);
    const row = () => ds.all("matches")[0] as unknown as MatchesRow;
    const innings = (n = row().current_innings) =>
      (ds.all("innings") as unknown as InningsRow[]).find((i) => i.innings_number === n)!;
    const log = (n?: number) =>
      ballLogOf((ds.all("overs") as unknown as OversRow[]).filter((o) => o.innings_id === innings(n).id));
    /** Who is at each end, who bats alone, and the score. */
    const now = (n?: number) => {
      const inn = innings(n);
      const at = (inn.batting ?? []).filter((b) => b.is_current_batsman);
      return {
        striker: at.find((b) => b.is_striker)?.user_id ?? null,
        nonStriker: at.find((b) => !b.is_striker)?.user_id ?? null,
        alone: inn.lone_batter_id ?? null,
        score: `${inn.total_runs}/${inn.total_wickets} (${inn.total_balls})`,
        over: inn.is_completed,
      };
    };
    const bat = (striker: string, nonStriker: string | null) => setCurrentBatsmen(ctx, "M", striker, nonStriker);
    /** The next ball, to whoever faces, from `b1` and `b2` in turn (`a1`, `a2` in the chase). */
    const ball = async (entered: Partial<Parameters<typeof recordBall>[1]> = {}) => {
      const inn = innings();
      const bowls = inn.team_id === "TA" ? "b" : "a";
      const bowler = `${bowls}${1 + (Math.floor((inn.total_balls ?? 0) / 6) % 2)}`;
      if (!inn.bowling?.some((b) => b.is_current_bowler)) await setCurrentBowler(ctx, "M", bowler);
      const { striker, nonStriker } = now();
      return recordBall(ctx, {
        p_match_id: "M",
        p_bowler_id: bowler,
        p_batsman_id: striker!,
        p_non_striker_id: nonStriker,
        ...entered,
      });
    };
    const runs = (n: number) => ball({ p_runs_scored: n });
    const out = (id?: string) =>
      ball({ p_is_wicket: true, p_dismissal_type: id ? "run_out" : "bowled", ...(id ? { p_dismissed_player_id: id } : {}) });
    /** a1 and a2 in; a1 bowled, a3 bowled: a2 alone at the match's two wickets. */
    const alone = async () => {
      await bat("a1", "a2");
      await runs(2);
      await out();
      await bat("a3", "a2");
      await out();
    };
    return { ds, ctx, row, innings, log, now, bat, ball, runs, out, alone };
  }

  it("goes on past the match's wickets with who is not out, who faces every ball", async () => {
    const m = match();
    await m.alone();
    expect(m.now()).toEqual({ striker: "a2", nonStriker: null, alone: "a2", score: "2/2 (3)", over: false });
    await m.runs(1);
    expect(m.now()).toMatchObject({ striker: "a2", nonStriker: null, score: "3/2 (4)" });
    await m.ball({ p_extra_type: "bye", p_extras: 3 });
    expect(m.now()).toMatchObject({ striker: "a2", score: "6/2 (5)" });
    // The over ends, and nobody crosses.
    await m.runs(1);
    expect(m.now()).toMatchObject({ striker: "a2", nonStriker: null, alone: "a2", score: "7/2 (6)" });
    await m.runs(4);
    expect(m.log().at(-1)).toMatchObject({ batsman_id: "a2", non_striker_id: null, alone: true, bowler_id: "b2" });
    // Alone, no stand: the two before are all there were.
    expect(m.innings().partnerships!.map((p) => [p.batsman1_id, p.batsman2_id, p.runs])).toEqual([
      ["a1", "a2", 2],
      ["a3", "a2", 0],
    ]);
  });

  it("is over once they are out, whatever the number says", async () => {
    const m = match();
    await m.alone();
    await m.runs(1);
    await m.out();
    expect(m.now(1)).toMatchObject({ striker: null, nonStriker: null, alone: "a2", score: "3/3 (5)", over: true });
    expect(m.innings()).toMatchObject({ innings_number: 2, target_runs: 4 });

    // A short side: nobody left at the first wicket of two.
    const short = match();
    await short.bat("a1", "a2");
    await short.out();
    await short.bat("a2", null);
    expect(short.now()).toMatchObject({ striker: "a2", alone: "a2", over: false });
    await short.out();
    expect(short.now(1)).toMatchObject({ score: "0/2 (2)", over: true });

    // Shorter still, with nobody to end it by the number: all out in the points table too, which counts its three overs.
    const three = match({ ...RULES, wickets_per_innings: 5 });
    await three.alone();
    await three.bat("a2", null);
    await three.out();
    expect(three.now(1)).toMatchObject({ score: "2/3 (4)", over: true });
    expect(nrrFigures(three.row(), three.row().innings_summary!)).toMatchObject([{ teamId: "TA", runs: 2, overs: 3 }, { teamId: "TB" }]);
  });

  it("changes nothing without the rule", async () => {
    const m = match({ ...RULES, last_man_stands: false });
    await m.alone();
    expect(m.now(1)).toMatchObject({ striker: null, nonStriker: "a2", alone: null, score: "2/2 (3)", over: true });
    expect(m.innings(1)).not.toHaveProperty("lone_batter_id");
    expect(m.log(1).every((b) => !("alone" in b))).toBe(true);
  });

  it("tells those who watch that nobody is awaited", async () => {
    const m = match();
    const live = () => m.ds.all("live_state")[0] as unknown as LiveMatchStateRow;
    await m.alone();
    expect(live()).toMatchObject({ striker_id: "a2", bats_alone: true, non_striker_id: null, non_striker_name: null, partnership_runs: null });
    await m.runs(1);
    expect(live()).toMatchObject({ striker_id: "a2", bats_alone: true, partnership_runs: null });
    await m.bat("a2", "a4");
    expect(live()).toMatchObject({ striker_id: "a2", non_striker_id: "a4" });
    expect(live()).not.toHaveProperty("bats_alone");
    await m.runs(1);
    await retireBatter(m.ctx, { p_match_id: "M", p_player_id: "a2", p_type: "retired_hurt" });
    await m.bat("a4", null);
    expect(live()).toMatchObject({ striker_id: "a4", bats_alone: true, partnership_runs: null });
  });

  it("starts for the whole match when the scorer says so", async () => {
    const m = match({ overs_per_innings: 3 });
    await m.bat("a1", "a2");
    await m.out();
    expect(m.now()).toMatchObject({ striker: null, nonStriker: "a2", alone: null });
    await m.bat("a2", null);
    expect(m.now()).toMatchObject({ striker: "a2", nonStriker: null, alone: "a2" });
    expect(m.row().last_man_stands).toBe(true);
  });

  it("takes a ball without a partner only then", async () => {
    const m = match();
    await m.bat("a1", "a2");
    await expect(m.ball({ p_non_striker_id: null })).rejects.toThrow("non_striker_mismatch");
    await m.out();
    await expect(m.ball({ p_batsman_id: "a2", p_non_striker_id: null })).rejects.toThrow("awaiting_new_batsman");
    await m.bat("a2", null);
    await expect(m.ball({ p_non_striker_id: "a3" })).rejects.toThrow("non_striker_mismatch");
    await expect(m.bat("a1", null)).rejects.toThrow("player_already_out");
    await m.runs(1);
    expect(m.now()).toMatchObject({ striker: "a2", score: "1/1 (2)" });
  });

  it("goes back a step at a time", async () => {
    const m = match();
    await m.bat("a1", "a2");
    await m.runs(2);
    await m.out();
    await m.bat("a3", "a2");
    const before = m.now();
    await m.out("a3");
    const alone = m.now();
    await m.runs(1);
    const run = m.now();
    await m.out();
    expect(m.now(1).over).toBe(true);
    // The wicket that ended the innings, the run, the wicket before it.
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toEqual(run);
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toEqual(alone);
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toEqual(before);
    expect(before).toMatchObject({ striker: "a3", nonStriker: "a2", alone: null });
  });

  it("takes in somebody who comes late, and is alone again after them", async () => {
    const m = match();
    await m.alone();
    await m.runs(1);
    await m.bat("a4", "a2");
    expect(m.now()).toMatchObject({ striker: "a4", nonStriker: "a2", alone: null, over: false });
    // The ball before they came: alone again, and they are not on the card.
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toMatchObject({ striker: "a2", nonStriker: null, alone: "a2", score: "2/2 (3)" });
    expect(m.innings().batting!.map((b) => b.user_id)).toEqual(["a1", "a2", "a3"]);

    await m.bat("a4", "a2");
    await m.runs(1);
    expect(m.now()).toMatchObject({ striker: "a2", nonStriker: "a4", alone: null, over: false });
    expect(m.innings().partnerships!.at(-1)).toMatchObject({ batsman1_id: "a4", batsman2_id: "a2", runs: 1, is_current: true });
    await m.out();
    expect(m.now()).toMatchObject({ striker: "a4", nonStriker: null, alone: "a4", score: "3/3 (5)", over: false });
  });

  it("counts runs awarded, and a retirement, to somebody alone", async () => {
    const m = match();
    await m.alone();
    const alone = m.now();
    await awardPenaltyRuns(m.ctx, { p_match_id: "M", p_runs: 5, p_type: "penalty" });
    expect(m.now()).toEqual({ ...alone, score: "7/2 (3)" });
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toEqual(alone);

    // Hurt: the innings waits for whoever comes in, alone too.
    await retireBatter(m.ctx, { p_match_id: "M", p_player_id: "a2", p_type: "retired_hurt" });
    expect(m.now()).toMatchObject({ striker: null, nonStriker: null, over: false });
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toEqual(alone);
    await retireBatter(m.ctx, { p_match_id: "M", p_player_id: "a2", p_type: "retired_hurt" });
    await m.bat("a4", null);
    await m.runs(1);
    expect(m.now()).toMatchObject({ striker: "a4", nonStriker: null, alone: "a4", score: "3/2 (4)" });

    await retireBatter(m.ctx, { p_match_id: "M", p_player_id: "a4", p_type: "retired_out" });
    expect(m.now(1)).toMatchObject({ score: "3/3 (4)", over: true });
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toMatchObject({ striker: "a4", nonStriker: null, alone: "a4", over: false });
  });

  it("follows a correction", async () => {
    const m = match();
    await m.alone();
    await m.runs(1);
    const edit = (n: number, to: object) =>
      updateBall(m.ctx, { p_match_id: "M", p_ball_id: m.log().at(n)!.id!, p_runs_scored: 0, ...to });
    await edit(-1, { p_runs_scored: 3 });
    expect(m.now()).toEqual({ striker: "a2", nonStriker: null, alone: "a2", score: "5/2 (4)", over: false });
    // It was a2 who was out before that, and a3 who batted on.
    await swapBatters(m.ctx, { p_match_id: "M", p_innings_id: "INN1", p_from_ball_id: m.log().at(-2)!.id! });
    expect(m.now()).toMatchObject({ striker: "a3", nonStriker: null, alone: "a3", score: "5/2 (4)" });
    await undoLastBall(m.ctx, "M");
    expect(m.now()).toMatchObject({ striker: "a3", nonStriker: null, alone: "a3" });
    // Nobody was out then: two are in again.
    await edit(-1, {});
    expect(m.now()).toMatchObject({ alone: null, score: "2/1 (3)" });
    expect(new Set([m.now().striker, m.now().nonStriker])).toEqual(new Set(["a2", "a3"]));
    // Out after all, corrected on the ball: alone again, unasked.
    await edit(-1, { p_is_wicket: true, p_dismissal_type: "bowled" });
    expect(m.now()).toMatchObject({ striker: "a3", nonStriker: null, alone: "a3", score: "2/2 (3)", over: false });
  });

  it("is over when a correction has the last one out", async () => {
    const m = match();
    await m.alone();
    await m.runs(1);
    await updateBall(m.ctx, { p_match_id: "M", p_ball_id: m.log().at(-1)!.id!, p_runs_scored: 0, p_is_wicket: true, p_dismissal_type: "lbw" });
    expect(m.now(1)).toMatchObject({ score: "2/3 (4)", over: true });
    expect(m.row().current_innings).toBe(2);
  });

  it("knows who is alone by another name", async () => {
    const m = match();
    await m.alone();
    await m.runs(1);
    await replaceBatter(m.ctx, { p_match_id: "M", p_from_id: "a2", p_to_id: "a5" });
    expect(m.now()).toMatchObject({ striker: "a5", nonStriker: null, alone: "a5", over: false });
    await replacePlayer(m.ctx, { p_match_id: "M", p_from_id: "a5", p_to_id: "a6" });
    expect(m.now()).toMatchObject({ striker: "a6", nonStriker: null, alone: "a6", over: false });
    await m.runs(1);
    expect(m.now()).toMatchObject({ striker: "a6", score: "4/2 (5)" });
  });

  it("leaves a match from before as it ended", async () => {
    // The switch was on, but the number of wickets was the end then.
    const m = match({ ...RULES, last_man_stands: false });
    await m.alone();
    await m.bat("b1", "b2");
    await m.runs(0);
    await m.out();
    await m.bat("b3", "b2");
    await m.out();
    await m.ds.update("matches", "M", { last_man_stands: true });
    expect(m.row()).toMatchObject({ status: "completed", result_description: "Alpha won by 2 runs" });
    const first = (n: number, runs: number) =>
      updateBall(m.ctx, { p_match_id: "M", p_ball_id: m.log(n)[0]!.id!, p_runs_scored: runs });
    await first(1, 4);
    expect(m.row()).toMatchObject({ status: "completed", current_innings: 2, result_description: "Alpha won by 4 runs" });
    await first(2, 1);
    expect(m.row()).toMatchObject({ status: "completed", current_innings: 2, result_description: "Alpha won by 3 runs" });
    expect([m.now(1), m.now(2)]).toMatchObject([
      { score: "4/2 (3)", alone: null, over: true },
      { score: "1/2 (3)", alone: null, over: true },
    ]);
    // Its last wicket was none: it goes on, as it did.
    await updateBall(m.ctx, { p_match_id: "M", p_ball_id: m.log(2).at(-1)!.id!, p_is_wicket: false });
    expect(m.row().status).toBe("live");
    expect(m.now()).toMatchObject({ alone: null, score: "1/1 (3)", over: false });
  });

  it("leaves the first innings all out when it starts in the second", async () => {
    const m = match({ overs_per_innings: 3, wickets_per_innings: 3 });
    await m.bat("a1", "a2");
    for (const next of ["a3", "a4", null]) {
      await m.out();
      if (next) await m.bat(next, "a2");
    }
    await m.bat("b1", "b2");
    await m.out();
    await m.bat("b2", null);
    expect(m.row().last_man_stands).toBe(true);
    await updateBall(m.ctx, { p_match_id: "M", p_ball_id: m.log(1)[0]!.id!, p_runs_scored: 4, p_is_wicket: true, p_dismissal_type: "run_out" });
    expect(m.now(1)).toMatchObject({ alone: null, score: "4/3 (3)", over: true });
    expect(m.now()).toMatchObject({ striker: "b2", alone: "b2", over: false });
    expect(m.innings().target_runs).toBe(5);
  });

  it("wins the chase with one wicket left", async () => {
    const m = match();
    await m.bat("a1", "a2");
    await m.out();
    await m.bat("a3", "a2");
    await m.out();
    await m.out();
    await m.bat("b1", "b2");
    await m.out();
    await m.bat("b3", "b2");
    await m.out();
    expect(m.now()).toMatchObject({ striker: "b2", alone: "b2", over: false });
    await m.runs(1);
    expect(m.row()).toMatchObject({ status: "completed", result_description: "Bravo won by 1 wicket", win_margin: 1 });
  });

  it("never in a super over", async () => {
    const m = match({ ...RULES, overs_per_innings: 1 });
    for (const [one, two] of [["a1", "a2"], ["b1", "b2"]] as const) {
      await m.bat(one, two);
      for (let n = 0; n < 6; n += 1) await m.runs(0);
    }
    expect(m.row().result_type).toBe("tie");
    await startSuperOver(m.ctx, "M");
    await m.bat("b1", "b2");
    await m.out();
    await expect(m.bat("b2", null)).rejects.toThrow("invalid_input");
    await m.bat("b3", "b2");
    await m.out();
    expect(m.now(3)).toMatchObject({ score: "0/2 (2)", alone: null, over: true });
  });
});
