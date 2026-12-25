/**
 * Rain ends the chase for good (`end_by_par`): the par score as the target and
 * the end of the match in one, as the scorer's screen said it would come out.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parWords } from "~/lib/end-by-par";
import type { Match } from "~/lib/match-types";
import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
  type BallSpec,
  type Seed,
} from "../scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "../scoring/__fixtures__/stage2";
import type { InningsRow, MatchesRow } from "../types";
import { applyMatchChange } from "./match-changes";
import {
  awardPenaltyRuns,
  endByPar,
  startSuperOver,
  undoLastBall,
} from "./scoring";

/** `total` runs off `balls`, as even as it goes. */
const runs = (total: number, balls: number): BallSpec[] =>
  Array.from({ length: balls }, (_, i) => ({
    runs: Math.floor(total / balls) + (i < total % balls ? 1 : 0),
  }));
const out = (wickets: number): BallSpec[] =>
  Array.from({ length: wickets }, () => ({ wicket: "bowled" }));

async function played(balls: BallSpec[], match: Partial<MatchesRow> = {}) {
  const side = stage2Driver(syntheticTables({ overs_per_innings: 20, ...match }));
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  for (const ball of balls) await replay.step({ kind: "ball", ball });
  return { side, replay };
}

const matchOf = (side: Stage2Side) =>
  side.ds.all("matches").find((m) => m.id === "M") as unknown as MatchesRow;
const inningsOf = (side: Stage2Side) =>
  (side.ds.all("innings") as unknown as (InningsRow & { id: string })[]).sort(
    (a, b) => a.innings_number - b.innings_number,
  );
/** The match as a scorer's screen has it. */
const screenOf = (side: Stage2Side) =>
  ({
    ...matchOf(side),
    team1: { id: "TA", name: "Alpha" },
    team2: { id: "TB", name: "Bravo" },
    innings: inningsOf(side),
  }) as unknown as Match;
const end = (side: Stage2Side, { par, basis } = parWords(screenOf(side))!) =>
  endByPar({ ...side.ctx, basis }, "M", par);
/** Everything stored, to see that a refusal wrote nothing. */
const stored = (side: Stage2Side) =>
  structuredClone(
    ["matches", "innings", "overs", "live_state", "player_matches"].map((t) =>
      side.ds.all(t),
    ),
  );

/** 148 in 20 overs, and `chase` for 3 wickets after 9.2. */
const chased = (chase: number) => [
  ...runs(148, 120),
  ...out(3),
  ...runs(chase, 53),
];

const LEFT_BY_THE_MATCH = ["matches", "innings", "overs", "live_state", "live_scorecard", "player_matches", "teams", "users", "tournaments"];

describe("end_by_par", () => {
  /** The chase at 62 for 3 after 9.2 overs, played once. */
  let tables: Seed;
  beforeAll(async () => {
    const { side } = await played(chased(62));
    tables = Object.fromEntries(LEFT_BY_THE_MATCH.map((t) => [t, side.ds.all(t)]));
  });
  const rained = (chase: Partial<InningsRow> = {}, match: Partial<MatchesRow> = {}, first: Partial<InningsRow> = {}) =>
    stage2Driver({
      ...tables,
      matches: tables.matches!.map((m) => ({ ...m, ...match })),
      innings: tables.innings!.map((i) => ({ ...i, ...(i.innings_number === 2 ? chase : first) })),
    });

  it("ends the match, the target one more than the par score", async () => {
    const side = rained();
    const state = await end(side);

    expect(state).toMatchObject({ match_completed: true });
    expect(matchOf(side)).toMatchObject({
      status: "completed",
      result_type: "win",
      winning_team_id: "TA",
      win_margin_type: "runs",
      win_margin: 3,
      result_description: "Alpha won by 3 runs (revised target)",
      dls_revision: { innings_number: 2, target_runs: 66, overs: 10, by_hand: false, no_more_play: true },
      innings_summary: [
        { innings_number: 1, total_runs: 148, is_completed: true },
        { innings_number: 2, total_runs: 62, total_balls: 56, target_runs: 66, is_completed: true },
      ],
    });
    expect(inningsOf(side)[1]).toMatchObject({ is_completed: true, target_runs: 66 });
    // Their figures count from here on, as after any finished innings.
    expect(side.ds.all("player_matches").length).toBeGreaterThan(tables.player_matches!.length);
    expect(side.ds.all("live_state")[0]).toMatchObject({ status: "completed", result_description: "Alpha won by 3 runs (revised target)" });
  });

  describe("makes of the match what the screen said", () => {
    const said = (words: string) => words.replace(" won by ", " win by ").replace(" (revised target)", "");
    const five = { balls_per_over: 5 };
    it.each([
      ["overs of six", {}, {}, {}, 65],
      ["overs of five", { total_balls: 47 }, five, { total_balls: 100 }, 66],
      ["last man stands", {}, { last_man_stands: true }, {}, 65],
      ["eight a side", { total_wickets: 6 }, { wickets_per_innings: 7 }, {}, 86],
    ])("%s", async (_, chase, match, first, par) => {
      for (const at of [par - 9, par - 1, par, par + 1, par + 9]) {
        const side = rained({ ...chase, total_runs: at }, match, first);
        const screen = parWords(screenOf(side))!;
        expect(screen.par).toBe(par);
        await end(side, screen);
        const { status, result_description: result } = matchOf(side);
        expect(status).toBe("completed");
        if (at < par) expect(said(result!)).toBe(screen.result);
        else if (at === par) expect([result, screen.result]).toEqual(["Match tied", "A tie"]);
        else expect([result, screen.result]).toEqual([expect.stringMatching(/^Bravo won by \d+ wickets? \(revised target\)$/), "Bravo win"]);
      }
    });
  });

  it("ends nothing when the score is another one by now", async () => {
    const shown = parWords(screenOf(rained()))!;
    // A run, a wide, a wicket, another ball from another phone; a run more in the first innings.
    for (const side of [
      rained({ total_runs: 63 }),
      rained({ total_balls: 57 }),
      rained({ total_wickets: 4 }),
      rained({ target_runs: 153 }, {}, { total_runs: 152 }),
    ]) {
      const before = stored(side);
      await expect(end(side, shown)).rejects.toThrow("par_moved");
      expect(stored(side)).toEqual(before);
    }
    const side = rained();
    await expect(end(side, { ...shown, par: 64 })).rejects.toThrow("par_moved");
    await expect(endByPar(side.ctx, "M", shown.par)).rejects.toThrow("par_moved");
    expect(matchOf(side).status).toBe("live");
  });

  it("ends nothing where the sums do not reach", async () => {
    const shown = parWords(screenOf(rained()))!;
    const revision = { innings_number: 2, target_runs: 115, overs: 15 };
    for (const side of [
      rained({ target_runs: 115 }, { dls_revision: revision }),
      rained({}, { status: "abandoned" }),
      rained({}, { current_innings: 1 }),
    ]) {
      await expect(end(side, shown)).rejects.toThrow("no_par_score");
    }
  });

  it("is done, not refused, when it is sent again", async () => {
    const side = rained();
    const shown = parWords(screenOf(side))!;
    await end(side, shown);
    const before = stored(side);
    expect(await end(side, shown)).toMatchObject({ match_completed: true });
    expect(stored(side)).toEqual(before);
    // Another par is another end.
    await expect(end(side, { ...shown, par: 64 })).rejects.toThrow("no_par_score");
  });

  it("keeps its target when the other scorer's page still sets one", async () => {
    const side = rained({ total_runs: 72 });
    await end(side);
    const before = stored(side);
    const [, chase] = inningsOf(side);
    // "Play goes on", or the calculator, opened before rain ended it.
    const late = await applyMatchChange(side.ctx, "M", { kind: "dls", inningsId: chase!.id, targetRuns: 123, overs: 15 });
    expect(late.refused).toBe("A target can be set only during a chase");
    expect(stored(side)).toEqual(before);
  });

  it("is for who may score the match", async () => {
    const side = rained();
    const shown = parWords(screenOf(side))!;
    await expect(endByPar({ ...side.ctx, uid: "somebody", basis: shown.basis }, "M", shown.par)).rejects.toThrow("not_authorized");
  });

  it("is gone with an undo: the chase goes on to the target it had", async () => {
    for (const total_runs of [62, 65, 72]) {
      const side = rained({ total_runs });
      await end(side);
      await undoLastBall(side.ctx, "M");
      expect(matchOf(side)).toMatchObject({ status: "live", current_innings: 2, dls_revision: null, result_type: null, winning_team_id: null });
      expect(inningsOf(side)[1]).toMatchObject({ is_completed: false, target_runs: 149, total_balls: 55 });
      expect(parWords(screenOf(side))).not.toBeNull();
    }
  });

  it("is gone with an undo from the super over after a tie too", async () => {
    const side = rained({ total_runs: 65 });
    await end(side);
    await startSuperOver(side.ctx, "M");
    expect(matchOf(side)).toMatchObject({ status: "live", current_innings: 3 });
    await undoLastBall(side.ctx, "M");
    expect(matchOf(side)).toMatchObject({ status: "live", current_innings: 2, dls_revision: null });
    expect(inningsOf(side)).toHaveLength(2);
    expect(inningsOf(side)[1]).toMatchObject({ is_completed: false, target_runs: 149 });
  });
});

describe("a ball corrected after rain ended the match", () => {
  const corrected = async (chase: number, update: { innings: number; index: number; runs?: number; wicket?: string }) => {
    const { side, replay } = await played(chased(chase));
    await end(side);
    await replay.step({ kind: "update", update });
    const { status, result_description: result, dls_revision: revision } = matchOf(side);
    const [, second] = inningsOf(side);
    // The par is that of the corrected score, wherever it is kept.
    expect(second).toMatchObject({ is_completed: true, target_runs: revision!.target_runs });
    expect(revision).toMatchObject({ no_more_play: true });
    expect(status).toBe("completed");
    return [result, revision!.target_runs - 1];
  };

  it("gives the result of the corrected score, and never opens the match", async () => {
    // The last ball had one run.
    expect(await corrected(62, { innings: 2, index: -1, runs: 4 })).toEqual(["Match tied", 65]);
    expect(await corrected(62, { innings: 2, index: -1, runs: 6 })).toEqual(["Bravo won by 7 wickets (revised target)", 65]);
    expect(await corrected(66, { innings: 2, index: -1, runs: 0 })).toEqual(["Match tied", 65]);
    expect(await corrected(67, { innings: 2, index: 5, runs: 0 })).toEqual(["Match tied", 65]);
  });

  it("works the par out again when a wicket or the first innings changes", async () => {
    // 10.4 overs left with 4 down are 29.7: 148 x 26.9 / 56.6 = 70.3
    expect(await corrected(62, { innings: 2, index: -1, runs: 0, wicket: "bowled" })).toEqual(["Alpha won by 9 runs (revised target)", 70]);
    // 152 x 25.2 / 56.6 = 67.7
    expect(await corrected(62, { innings: 1, index: -1, runs: 5 })).toEqual(["Alpha won by 5 runs (revised target)", 67]);
  });

  it("does so when penalty runs given to the other side are taken back", async () => {
    const { side } = await played(chased(62));
    await awardPenaltyRuns(side.ctx, { p_match_id: "M", p_runs: 5, p_type: "penalty", p_team_id: "TA" });
    await end(side);
    expect(matchOf(side).result_description).toBe("Alpha won by 6 runs (revised target)");
    await undoLastBall(side.ctx, "M");
    expect(matchOf(side)).toMatchObject({ status: "completed", result_description: "Alpha won by 3 runs (revised target)", dls_revision: { target_runs: 66 } });
    expect(inningsOf(side)[1]).toMatchObject({ target_runs: 66 });
  });
});
