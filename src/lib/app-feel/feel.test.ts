import { describe, expect, it } from "vitest";
import {
  BALL_FEELS,
  feelOfRuns,
  lengthOf,
  MOST_MS,
  PATTERNS,
  type Feel,
} from "../../../mobile/src/feel/patterns";
import { momentBetween, type Seen } from "../../../mobile/src/feel/moments";

const FEELS = Object.keys(PATTERNS) as Feel[];

describe("how the phone app feels", () => {
  it("counts the runs in the hand", () => {
    expect([1, 2, 3].map((r) => PATTERNS[feelOfRuns(r)].discretePattern.length)).toEqual([1, 2, 3]);
    expect([0, 4, 5, 6, 7, 8].map(feelOfRuns)).toEqual(["dot", "four", "many", "six", "many", "many"]);
  });

  it("is over before the next ball can be tapped", () => {
    for (const feel of BALL_FEELS) expect(lengthOf(feel), feel).toBeLessThanOrEqual(MOST_MS);
    for (const feel of FEELS) expect(lengthOf(feel), feel).toBeLessThanOrEqual(1_000);
  });

  it("stays within what a phone can play, in order", () => {
    for (const feel of FEELS) {
      const { discretePattern, continuousPattern } = PATTERNS[feel];
      const lines = [discretePattern, continuousPattern.amplitude, continuousPattern.frequency];
      for (const line of lines) {
        const times = line.map((p) => p.time);
        expect(times, feel).toEqual([...times].sort((a, b) => a - b));
      }
      for (const p of discretePattern) {
        expect(Math.min(p.amplitude, p.frequency), feel).toBeGreaterThan(0);
        expect(Math.max(p.amplitude, p.frequency), feel).toBeLessThanOrEqual(1);
      }
    }
  });

  it("gives no two results the same feel", () => {
    const seen = new Set(FEELS.map((f) => JSON.stringify(PATTERNS[f])));
    expect(seen.size).toBe(FEELS.length);
  });
});

describe("what a ball brought besides its runs", () => {
  const at = (over: Partial<Seen> = {}): Seen => ({
    status: "live",
    innings: 1,
    runs: 60,
    balls: 29,
    overDone: false,
    inningsDone: false,
    batters: { a: 46, b: 12 },
    ...over,
  });

  it("nothing for an ordinary ball, or when the screen opens", () => {
    expect(momentBetween(null, at({ overDone: true }))).toBeNull();
    expect(momentBetween(at(), at({ runs: 61, batters: { a: 47, b: 12 } }))).toBeNull();
  });

  it("the end of an over, once", () => {
    const done = at({ balls: 30, overDone: true });
    expect(momentBetween(at(), done)).toEqual({ kind: "over" });
    expect(momentBetween(done, done)).toBeNull();
  });

  it("not the start of an innings, which waits for a bowler too", () => {
    const start = at({ innings: 2, runs: 0, balls: 0, overDone: true, batters: {} });
    expect(momentBetween(at(), start)).toBeNull();
  });

  it("a fifty before the over it came with, and a hundred", () => {
    expect(momentBetween(at(), at({ runs: 64, balls: 30, overDone: true, batters: { a: 50, b: 12 } }))).toEqual({
      kind: "fifty",
      player: "a",
      runs: 50,
    });
    expect(momentBetween(at({ batters: { a: 97 } }), at({ runs: 66, batters: { a: 103 } }))).toEqual({
      kind: "hundred",
      player: "a",
      runs: 100,
    });
    expect(momentBetween(at({ batters: { a: 148 } }), at({ runs: 64, batters: { a: 152 } }))).toMatchObject({ kind: "fifty", runs: 150 });
  });

  it("nothing for a batter who comes back in with fifty", () => {
    expect(momentBetween(at(), at({ batters: { b: 12, c: 61 } }))).toBeNull();
  });

  it("nothing for a ball taken back", () => {
    const fifty = at({ runs: 64, balls: 30, overDone: true, batters: { a: 50, b: 12 } });
    expect(momentBetween(fifty, at())).toBeNull();
    // The ball before it ended the over, too.
    expect(momentBetween(at({ balls: 31 }), at({ balls: 30, overDone: true }))).toBeNull();
  });

  it("the end of the innings and of the match, before all else", () => {
    const last = at({ runs: 64, balls: 30, overDone: true, inningsDone: true, batters: { a: 50, b: 12 } });
    expect(momentBetween(at(), last)).toEqual({ kind: "innings" });
    expect(momentBetween(last, { ...last, status: "completed" })).toEqual({ kind: "result" });
    expect(momentBetween(at(), at({ status: "abandoned" }))).toBeNull();
  });
});
