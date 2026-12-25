import { describe, expect, it } from "vitest";
import { fieldOf, shotSidesOf } from "../../../mobile/src/matches/shot-field";
import type { BallInput } from "~/lib/firebase/scoring/recompute";
import type { BallEvent, Match } from "~/lib/match-types";
import { playedMatch } from "~/test/played-match";

const names = [["Asha Rao", "Meera Iyer"], ["Lee Brook", "Jo Hill"]] as const;
const hit = (runs_scored: number, shot_zone: string | null = null): Partial<BallInput> => ({ runs_scored, shot_zone });
/** The first innings begins with `begin`; after that nobody was asked. */
const play = (begin: Partial<BallInput>[], more = {}): Match => playedMatch({ match: { overs_per_innings: 5 }, players: 4, names, begin, ...more });
const sixes = (field: ReturnType<typeof fieldOf>) => field.shots.filter((s) => s.kind === "six").map((s) => s.sector.label);

/** Two, four and six by Asha, then one by her, and four by Meera. */
const few = play([hit(2, "cover"), hit(4, "cover"), hit(6, "long_on"), hit(1, "third_man"), hit(4, "square_leg")]);

describe("where the runs came from", () => {
  it("is nowhere to choose while no shot has a place", () => {
    expect(shotSidesOf(play([hit(4), hit(1)]), null)).toEqual([]);
    expect(shotSidesOf(playedMatch({ noLog: true }), [])).toEqual([]);
    expect(shotSidesOf({ ...few, innings: [] }, null)).toEqual([]);
  });

  it("offers only an innings, and only batters, with a shot to draw, as the other tabs name them", () => {
    const [side, ...others] = shotSidesOf(few, null);
    expect(others).toEqual([]);
    expect(side!.label).toMatch(/^RTG \d+\/\d+$/);
    expect(side!.batters.map((b) => b.name)).toEqual(["Asha Rao", "Meera Iyer"]);
    expect(side!.batters[0]!.note).toMatch(/^\d+ off \d+$/);
  });

  it("reads the log where the match does not bring its balls", () => {
    const log = few.innings!.flatMap((i) => i.ball_by_ball ?? []);
    const bare: Match = { ...few, innings: few.innings!.map((i) => ({ ...i, ball_by_ball: undefined })) };
    expect(shotSidesOf(bare, undefined)).toEqual([]);
    expect(shotSidesOf(bare, log).map((s) => s.id)).toEqual(["inn-1"]);
  });

  it("adds up the runs of each part and of both sides of the wicket", () => {
    const field = fieldOf(shotSidesOf(few, null)[0]!, null);
    expect(field.parts.filter((p) => p.runs > 0).map((p) => [p.label, p.runs])).toEqual([["Cover", 6], ["Third man", 1], ["Square leg", 4], ["Long on", 6]]);
    expect([field.off, field.leg]).toEqual([7, 10]);
    expect(field.said).toBe("Cover 6, Long on 6, Square leg 4, Third man 1");
    expect(field.note).toMatch(/^\d+ scoring shots have no direction recorded and are not shown\.$/);
  });

  it("draws one batter's shots alone", () => {
    const side = shotSidesOf(few, null)[0]!;
    const [asha, meera] = side.batters;
    const one = fieldOf(side, asha!.id);
    expect(one.shots.map((s) => [s.sector.label, s.kind])).toEqual([["Cover", "rest"], ["Cover", "four"], ["Long on", "six"], ["Third man", "rest"]]);
    expect([one.off, one.leg]).toEqual([7, 6]);
    expect(sixes(fieldOf(side, meera!.id))).toEqual([]);
    expect(fieldOf(side, meera!.id).leg).toBe(4);
  });

  it("tells a run-out by its colour, and what the lines are only where they are", () => {
    const side = { id: "i", label: "", batters: [], balls: [{ runs_scored: 1, is_wicket: true, shot_zone: "point" }, { runs_scored: 5, shot_zone: "point" }] as BallEvent[] };
    const field = fieldOf(side, null);
    expect(field.shots.map((s) => s.kind)).toEqual(["wicket", "four"]);
    expect(field.kinds.map((k) => k.label)).toEqual(["Fours", "Wickets"]);
    expect(field.note).toBeNull();
  });
});
