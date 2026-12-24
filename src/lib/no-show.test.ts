import { describe, expect, it } from "vitest";
import { makeMatch } from "~/test/factories";
import type { Match } from "./match-types";
import { missingChoices, noShowOf } from "./no-show";

const sides = {
  status: "scheduled",
  team1: { id: "t1", name: "Lions", short_name: "LIO" },
  team2: { id: "t2", name: "Falcons", short_name: "FAL" },
};
const match = (more: Partial<Match> = {}) => makeMatch({ ...sides, ...more });
const inCup = (
  tournament_format: string | null,
  stage: string | null = null,
  title = "Lions vs Falcons",
) =>
  match({
    tournament_id: "T",
    tournament: { id: "T", name: "Harbour League", tournament_format },
    stage,
    title,
  });

describe("a side that did not turn up", () => {
  it("is one of the two, or both", () => {
    expect(missingChoices(match())).toEqual([
      ["team1", "Lions"],
      ["team2", "Falcons"],
      ["both", "Both"],
    ]);
  });

  it("leaves the match to the other one", () => {
    expect(noShowOf(match(), "team1")).toEqual({
      result: "Falcons win without playing.",
      means: null,
      yes: "Falcons win",
      done: "Falcons win: Lions did not turn up",
      params: {
        reason: "A side did not turn up",
        resultType: "win",
        winningTeamId: "t2",
        beforeStart: true,
      },
    });
    expect(noShowOf(match(), "team2")).toMatchObject({
      yes: "Lions win",
      done: "Lions win: Falcons did not turn up",
      params: { winningTeamId: "t1" },
    });
  });

  it("has no winner when neither came", () => {
    expect(noShowOf(match(), "both")).toEqual({
      result: "Nobody wins.",
      means: null,
      yes: "End the match",
      done: "The match is over: neither side turned up",
      params: {
        reason: "Neither side turned up",
        resultType: "no_result",
        beforeStart: true,
      },
    });
  });

  it("tells the points where a table counts the match for certain", () => {
    for (const its of [
      inCup("league"),
      inCup("round_robin"),
      inCup("mixed", "group"),
    ]) {
      expect(noShowOf(its, "team1").means).toBe("They get 2 points.");
      expect(noShowOf(its, "both").means).toBe("Each side gets 1 point.");
    }
  });

  it("tells that they go on, before the final of a knockout", () => {
    for (const round of [
      "Semi-final 1",
      "Quarter-final 4",
      "Round of 16 2",
      "First round",
    ]) {
      const its = inCup("mixed", "knockout", `${round}: Lions vs Falcons`);
      expect(noShowOf(its, "team1").means).toBe(
        "They go on to the next round.",
      );
      // Then the organisers say who goes on.
      expect(noShowOf(its, "both").means).toBeNull();
    }
  });

  it("promises nothing where it is not certain", () => {
    for (const its of [
      match(),
      inCup("knockout", "knockout", "Final: Lions vs Falcons"),
      // A title of somebody's own may hide the final, or be of a friendly.
      inCup("knockout", "knockout", "The big one"),
      inCup("knockout", null, "Semi-final 1: Lions vs Falcons"),
      // In a cup with groups it may be either.
      inCup("mixed"),
      inCup("league", "knockout"),
      inCup(null),
      match({ tournament_id: "T", tournament: null }),
      // Its tournament was deleted.
      {
        ...inCup("knockout", "knockout", "Semi-final 1: Lions vs Falcons"),
        tournament_id: null,
      },
    ]) {
      expect(noShowOf(its, "team1").means).toBeNull();
      expect(noShowOf(its, "both").means).toBeNull();
    }
  });
});
