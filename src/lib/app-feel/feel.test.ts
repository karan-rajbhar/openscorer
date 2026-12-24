import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BALL_FEELS,
  feelOfBall,
  feelOfRuns,
  forAndroid,
  lengthOf,
  MOST_MS,
  PATTERNS,
  RESULT_FEELS,
  type Feel,
  type Pattern,
} from "../../../mobile/src/feel/patterns";
import { momentBetween, wentBack, type Seen } from "../../../mobile/src/feel/moments";
import { systemFeel, type SystemFeel } from "../../../mobile/src/feel/system";
import { takeTurns } from "../../../mobile/src/feel/turns";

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

  it("gives no two results the same feel, on either kind of phone", () => {
    for (const kind of [(p: Pattern) => p, forAndroid]) {
      const seen = new Set(RESULT_FEELS.map((f) => JSON.stringify(kind(PATTERNS[f]))));
      expect(seen.size).toBe(RESULT_FEELS.length);
    }
  });

  // Made for Android's own feedback: an iPhone feels as it did before them.
  it("tells no more apart on an iPhone than it did", () => {
    expect([PATTERNS.key, PATTERNS.scrub, PATTERNS.held]).toEqual([PATTERNS.tick, PATTERNS.tick, PATTERNS.press]);
    const others = FEELS.filter((f) => !["key", "scrub", "held"].includes(f));
    expect(new Set(others.map((f) => JSON.stringify(PATTERNS[f]))).size).toBe(others.length);
  });

  it("is felt by who only watches for a four, a six and a wicket", () => {
    const felt = [0, 1, 3, 4, 5, 6].map((runs_scored) => feelOfBall({ runs_scored, extras: 0, is_wicket: false }));
    expect(felt).toEqual([null, null, null, "four", null, "six"]);
    expect(feelOfBall({ runs_scored: 0, extras: 1 })).toBeNull();
    expect(feelOfBall({ runs_scored: 1, is_wicket: true })).toBe("wicket");
  });

  // Android mixes a smooth part with taps in steps of 76 ms: a six lost its
  // landing. And its one strong tap is the sharp one.
  it("is all taps on Android, and the heavy ones are strong", () => {
    for (const feel of RESULT_FEELS) {
      const { discretePattern, continuousPattern } = forAndroid(PATTERNS[feel]);
      expect(continuousPattern, feel).toEqual({ amplitude: [], frequency: [] });
      for (const p of discretePattern) {
        expect(p.amplitude, feel).toBeGreaterThanOrEqual(0.35);
        if (p.amplitude >= 0.9) expect(p.frequency, feel).toBeGreaterThan(0.66);
      }
      const gaps = discretePattern.slice(1).map((p, i) => p.time - discretePattern[i]!.time);
      expect(Math.min(...gaps, 100), feel).toBeGreaterThanOrEqual(40);
    }
  });

  it("lands a six on Android after it went up", () => {
    const taps = forAndroid(PATTERNS.six).discretePattern;
    const landing = taps.findIndex((p) => p.time > 0 && p.amplitude === 1);
    const up = taps.slice(1, landing);
    expect(up.length).toBeGreaterThanOrEqual(3);
    expect(up.map((p) => p.amplitude)).toEqual(up.map((p) => p.amplitude).sort((a, b) => a - b));
    expect(taps[landing]!.time - up.at(-1)!.time).toBeGreaterThanOrEqual(100);
  });
});

describe("Android's own feedback", () => {
  const VERSIONS = [24, 29, 30, 33, 34, 36];
  const done: SystemFeel[] = ["Virtual_Key", "Virtual_Key", "Confirm", "Confirm", "Confirm", "Confirm"];
  const refused: SystemFeel[] = ["Long_Press", "Long_Press", "Reject", "Reject", "Reject", "Reject"];
  const key: SystemFeel[] = ["Virtual_Key", "Virtual_Key", "Virtual_Key", "Virtual_Key", "Virtual_Key", "Virtual_Key"];
  const WHAT: Record<Feel, SystemFeel[]> = {
    tap: ["Context_Click", "Context_Click", "Context_Click", "Context_Click", "Context_Click", "Context_Click"],
    press: key,
    key,
    pull: key,
    tick: ["Clock_Tick", "Clock_Tick", "Clock_Tick", "Clock_Tick", "Segment_Tick", "Segment_Tick"],
    scrub: ["Clock_Tick", "Clock_Tick", "Clock_Tick", "Clock_Tick", "Segment_Frequent_Tick", "Segment_Frequent_Tick"],
    on: ["Virtual_Key", "Virtual_Key", "Virtual_Key", "Virtual_Key", "Toggle_On", "Toggle_On"],
    off: ["Clock_Tick", "Clock_Tick", "Clock_Tick", "Clock_Tick", "Toggle_Off", "Toggle_Off"],
    held: ["Long_Press", "Long_Press", "Long_Press", "Long_Press", "Long_Press", "Long_Press"],
    sent: done,
    refused,
    // Where the motor cannot tell our patterns apart.
    dot: key, one: key, two: key, three: key, many: key, undo: key, swap: key, over: key,
    four: done, six: done, innings: done, fifty: done, hundred: done, result: done,
    wicket: refused,
    outbid: refused, wanted: done, won: done, sold: done,
  };

  it.each(FEELS)("%s, from Android 7 to 16", (feel) => {
    expect(VERSIONS.map((v) => systemFeel(feel, v))).toEqual(WHAT[feel]);
  });

  // `HapticType.addedInSdk` in expo-haptics: asked for sooner, it throws and nothing is felt.
  it("never one the phone does not know yet", () => {
    const SINCE: Partial<Record<SystemFeel, number>> = {
      Confirm: 30, Reject: 30, Segment_Tick: 34, Segment_Frequent_Tick: 34, Toggle_On: 34, Toggle_Off: 34,
    };
    for (const feel of FEELS) {
      for (let v = 24; v <= 37; v += 1) expect(SINCE[systemFeel(feel, v)] ?? 0, `${feel} on ${v}`).toBeLessThanOrEqual(v);
    }
  });

  it("is what answers a finger: only what the match did keeps patterns of ours", () => {
    const touches = FEELS.filter((f) => !(RESULT_FEELS as readonly Feel[]).includes(f));
    expect(touches.sort()).toEqual(["held", "key", "off", "on", "press", "pull", "refused", "scrub", "sent", "tap", "tick"]);
  });
});

describe("what a ball brought besides its runs", () => {
  const at = (over: Partial<Seen> = {}): Seen => ({
    status: "live",
    innings: 1,
    runs: 60,
    balls: 29,
    perOver: 6,
    inningsDone: false,
    chase: false,
    batters: { a: 46, b: 12 },
    ...over,
  });

  it("nothing for an ordinary ball, or when the screen opens", () => {
    expect(momentBetween(null, at({ balls: 30 }))).toBeNull();
    expect(momentBetween(at({ balls: 27 }), at({ balls: 28, runs: 61, batters: { a: 47, b: 12 } }))).toBeNull();
  });

  it("the end of an over, once", () => {
    const done = at({ balls: 30 });
    expect(momentBetween(at(), done)).toEqual({ kind: "over" });
    expect(momentBetween(done, done)).toBeNull();
    // A wide before the next over's first ball.
    expect(momentBetween(done, at({ balls: 30, runs: 61 }))).toBeNull();
    expect(momentBetween(at({ balls: 9, perOver: 5 }), at({ balls: 10, perOver: 5 }))).toEqual({ kind: "over" });
  });

  it("the end of an over whose last ball was a wicket", () => {
    expect(momentBetween(at(), at({ balls: 30, batters: { b: 12 } }))).toEqual({ kind: "over" });
  });

  it("not the start of an innings", () => {
    expect(momentBetween(at(), at({ innings: 2, runs: 0, balls: 0, batters: {} }))).toBeNull();
    expect(momentBetween(at({ balls: 0, runs: 0 }), at({ balls: 0, runs: 1 }))).toBeNull();
  });

  it("a fifty before the over it came with, and a hundred", () => {
    expect(momentBetween(at(), at({ runs: 64, balls: 30, batters: { a: 50, b: 12 } }))).toEqual({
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

  it("nothing for a ball taken back, which is told apart", () => {
    const fifty = at({ runs: 64, balls: 30, batters: { a: 50, b: 12 } });
    expect(momentBetween(fifty, at())).toBeNull();
    expect(wentBack(fifty, at())).toBe(true);
    expect(wentBack(at(), fifty)).toBe(false);
    expect(wentBack(null, at())).toBe(false);
    // The ball before it ended the over, too.
    expect(momentBetween(at({ balls: 31 }), at({ balls: 30 }))).toBeNull();
  });

  it("the end of the innings before all else", () => {
    const last = at({ runs: 64, balls: 30, inningsDone: true, batters: { a: 50, b: 12 } });
    expect(momentBetween(at(), last)).toEqual({ kind: "innings" });
    expect(momentBetween(at(), at({ status: "abandoned" }))).toBeNull();
  });

  // The server's word on the result may take a second: two endings, felt one
  // after the other, for one ball.
  it("the result alone when the chase is over, however late it comes", () => {
    const won = at({ innings: 2, chase: true, runs: 66, inningsDone: true });
    expect(momentBetween(at({ innings: 2, chase: true }), won)).toBeNull();
    expect(momentBetween(won, { ...won, status: "completed" })).toEqual({ kind: "result" });
  });
});

describe("one feel at a time", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("a moment waits for the ball it came with", () => {
    const played: [Feel, number][] = [];
    const t0 = Date.now();
    const turns = takeTurns((feel) => played.push([feel, Date.now() - t0]));
    turns.now("four");
    turns.next("over");
    vi.advanceTimersByTime(2_000);
    expect(played.map(([feel]) => feel)).toEqual(["four", "over"]);
    expect(played[1]![1]).toBeGreaterThan(lengthOf("four") + 100);
  });

  it("the match won takes the place of the innings that ended with it", () => {
    const played: Feel[] = [];
    const turns = takeTurns((feel) => played.push(feel));
    turns.now("six");
    turns.next("innings");
    vi.advanceTimersByTime(80);
    turns.next("result");
    vi.advanceTimersByTime(3_000);
    expect(played).toEqual(["six", "result"]);
  });

  it("the next ball does not wait for a moment, nor is cut off by it", () => {
    const played: Feel[] = [];
    const turns = takeTurns((feel) => played.push(feel));
    turns.now("one");
    turns.next("over");
    turns.now("four");
    vi.advanceTimersByTime(lengthOf("four"));
    expect(played).toEqual(["one", "four"]);
  });
});
