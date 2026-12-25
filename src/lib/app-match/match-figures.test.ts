import { describe, expect, it } from "vitest";
import { sidesOf } from "../../../mobile/src/matches/match-figures";
import type { Match } from "~/lib/match-types";
import { playedMatch, type PlayOptions } from "~/test/played-match";

/** The phases of the first innings, or of the last of so many whole ones and some balls. */
const phases = (of: PlayOptions & { overs?: number }) => {
  const match = playedMatch({ ...of, match: { overs_per_innings: of.overs ?? 20, ...of.match } });
  return sidesOf(match, null).at(of.stop?.innings ?? 0)!.phases;
};
const spans = (of: Parameters<typeof phases>[0]) => phases(of).map((p) => p.label);
/** Nobody gets out, so that an innings goes on for as long as it is told. */
const ones = (overs: number) => Array.from({ length: overs * 6 }, () => ({ runs_scored: 1 }));
const stopped = (overs: number, balls: number, more: PlayOptions = {}) => spans({ overs, begin: ones(overs), stop: { innings: 0, balls }, ...more });

describe("how each phase of an innings went", () => {
  it("is told by its overs, and adds up to the score", () => {
    const match = playedMatch({ begin: ones(20) });
    const [side] = sidesOf(match, null);
    expect(side!.phases).toEqual([{ label: "Overs 1 to 6", score: "36/0" }, { label: "Overs 7 to 15", score: "54/0" }, { label: "Overs 16 to 20", score: "30/0" }]);
    expect(side!.score).toBe("120/0");
  });

  it("is one over each where there are few, without a middle there is not", () => {
    expect(spans({ overs: 5, begin: ones(5) })).toEqual(["Over 1", "Overs 2 to 4", "Over 5"]);
    expect(spans({ overs: 2, begin: ones(2) })).toEqual(["Over 1", "Over 2"]);
  });

  it("says how far it went where the innings stopped", () => {
    expect(stopped(20, 75)).toEqual(["Overs 1 to 6", "Overs 7 to 12.3"]);
    expect(stopped(20, 72)).toEqual(["Overs 1 to 6", "Overs 7 to 12"]);
    expect(stopped(20, 38)).toEqual(["Overs 1 to 6", "Over 7, 2 balls"]);
    expect(stopped(20, 37)).toEqual(["Overs 1 to 6", "Over 7, 1 ball"]);
    expect(stopped(20, 42)).toEqual(["Overs 1 to 6", "Over 7"]);
  });

  it("is not told while there is one: that is the score", () => {
    expect(stopped(20, 30)).toEqual([]);
    expect(spans({ overs: 1, begin: ones(1) })).toEqual([]);
  });

  it("counts with the overs a side has after rain", () => {
    const match = playedMatch({ match: { dls_revision: { innings_number: 2, target_runs: 61, overs: 10 } }, stop: { innings: 1, balls: 40 }, begin: ones(20) });
    expect(sidesOf(match, null)[1]!.phases.map((p) => p.label).slice(0, 2)).toEqual(["Overs 1 to 3", "Overs 4 to 6.4"]);
  });

  it("is left out where the balls are not there, or not all of them, and in a match without a limit", () => {
    expect(phases({ noLog: true })).toEqual([]);
    const match = playedMatch({ begin: ones(20) });
    const [first] = match.innings!;
    const half: Match = { ...match, innings: [{ ...first!, ball_by_ball: first!.ball_by_ball!.slice(40) }] };
    expect(sidesOf(half, null)[0]!.phases).toEqual([]);
    expect(sidesOf({ ...match, overs_per_innings: null as never }, null)[0]!.phases).toEqual([]);
  });
});
