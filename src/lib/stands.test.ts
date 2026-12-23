import { describe, expect, it } from "vitest";
import type { Innings } from "./match-types";
import { ordinal, standDataOf } from "./stands";
import { makeInnings } from "~/test/factories";

type Partnership = NonNullable<Innings["partnerships"]>[number];

const stand = (runs: number, wicket: number | null, current = false): Partnership =>
  ({ id: `${runs}`, match_id: "m1", innings_id: "i", batsman1_id: "a", batsman2_id: "b", runs, balls: runs, wicket_number: wicket, is_current: current }) as Partnership;

describe("the stands of an innings", () => {
  it("are numbered by their wicket, the best marked, the last live only while it is played", () => {
    const innings = makeInnings({ partnerships: [stand(12, 1), stand(30, 2), stand(7, null, true)] });
    expect(standDataOf(innings, true).map((s) => [s.wicket, s.best, s.live, s.unbroken])).toEqual([[1, false, false, false], [2, true, false, false], [3, false, true, true]]);
    expect(standDataOf(innings, false).at(-1)).toMatchObject({ live: false, unbroken: true });
  });

  it("leave out one that never faced a ball", () => {
    expect(standDataOf(makeInnings({ partnerships: [stand(12, 1), stand(0, null)] }), false)).toHaveLength(1);
  });

  it("have a number in words", () => {
    expect([1, 2, 3, 4, 10, 11].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "10th", "11th"]);
  });
});
