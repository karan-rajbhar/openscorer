import { describe, expect, it } from "vitest";
import { levelMistake, levelsFrom, nextLevel, typedLadder } from "./levels";

const level = (from: string, step: string) => ({ from, step });

describe("bid steps as they are typed", () => {
  it("grow the way the IPL's do, from the first step and the base price", () => {
    const grown = [level("0", "100"), level("1000", "200"), level("3000", "500")];
    expect(levelsFrom(100, 200)).toEqual(grown);
    // Neither is typed yet.
    expect(levelsFrom(null, null)).toEqual(grown);
  });

  it("go on from the last one: twice as high, by twice as much", () => {
    expect(nextLevel([level("0", "100"), level("1000", "200")], 200)).toEqual(
      level("2000", "400"),
    );
    expect(nextLevel([level("0", "100")], 200)).toEqual(level("1000", "200"));
    expect(nextLevel([level("0", "")], null)).toEqual(level("500", "200"));
  });

  it("start one above the other, which is said where it is not so", () => {
    const steps = (...from: string[]) => from.map((f) => level(f, "100"));
    expect(levelMistake(steps("0", "1000", "3000"))).toBeNull();
    expect(levelMistake(steps("0", "0"))).toEqual({
      field: "increments.1.from",
      message: "Must be more than 0",
    });
    expect(levelMistake(steps("0", "5000", "3000"))).toEqual({
      field: "increments.2.from",
      message: "Must be more than 5,000, where the level before starts",
    });
    // Empty, or no amount: `cleanRules` says that.
    expect(levelMistake(steps("0", "", "3000"))).toBeNull();
  });

  it("show the first bids one gets, once all of it is an amount", () => {
    const steps = [level("0", "100"), level("1,000", "250")];
    expect(typedLadder(steps, 200)).toEqual([
      200, 300, 400, null, 900, 1_000, 1_250, 1_500, null,
    ]);
    expect(typedLadder([level("0", "")], 200)).toBeNull();
    expect(typedLadder([level("0", "0")], 200)).toBeNull();
    expect(typedLadder(steps, null)).toBeNull();
    expect(typedLadder([...steps, level("500", "300")], 200)).toBeNull();
  });
});
