import { describe, expect, it } from "vitest";
import { keypadBall, type NoBallRunsKind } from "./keypad";
import { spokenBall, whatToSay, type Heard } from "./spoken-ball";

/** What is said for a run key, with an extra chosen first. */
function said(runs: number, extra: string | null = null, kind: NoBallRunsKind = "bat", freeHits = true) {
  const ball = keypadBall(runs, extra, kind);
  return spokenBall(
    { runs_scored: ball.effectiveRuns, extras: ball.extra?.runs ?? 0, extra_type: ball.extra?.type, no_ball_runs: ball.extra?.noBallRuns },
    { freeHits },
  ).text;
}

describe("each ball said aloud", () => {
  it("says the runs", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((r) => said(r))).toEqual([
      "Dot ball", "Single", "Two runs", "Three runs", "Four!", "5 runs", "Six!", "7 runs",
    ]);
  });

  // They were said as "Wide ball" and "0 byes", whatever was run.
  it("says what was run on an extra", () => {
    expect([said(0, "wide"), said(2, "wide"), said(1, "bye"), said(4, "bye"), said(2, "leg_bye")]).toEqual([
      "Wide ball", "3 wides", "1 bye", "4 byes", "2 leg byes",
    ]);
  });

  it("says a no-ball's runs, and a free hit only where the match has them", () => {
    expect([said(0, "no_ball"), said(1, "no_ball"), said(4, "no_ball", "bye"), said(2, "no_ball", "bat", false)]).toEqual([
      "No ball, free hit", "No ball, 1 run, free hit", "No ball, 4 runs, free hit", "No ball, 2 runs",
    ]);
  });

  it("names who is out, and does not call a retirement a wicket", () => {
    const out = { is_wicket: true, runs_scored: 0, extras: 0, dismissal_type: "bowled" };
    expect(spokenBall(out, { who: "A Batter", freeHits: true }).text).toBe("Wicket! A Batter is out.");
    expect(spokenBall(out, { freeHits: true }).text).toBe("Wicket!");
    expect(spokenBall({ ...out, dismissal_type: "retired_hurt" }, { who: "A Batter", freeHits: true }).text).toBe("A Batter retires");
  });
});

describe("when it is said", () => {
  const over = (n: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ over_number: n, ball_number: i + 1, runs_scored: i }));
  /** Follows a screen, and gives what each look at it says. */
  function follow() {
    let heard: Heard | null = null;
    return (balls: ReturnType<typeof over>, undo: unknown = null, innings = "I1") => {
      const next = whatToSay(heard, { innings, balls, undo });
      heard = next.heard;
      return next.say === null || next.say === "undone" ? next.say : `${next.say.over_number}.${next.say.ball_number}`;
    };
  }

  it("is once for each new ball, and not for what the page opens with", () => {
    const look = follow();
    expect([look(over(3, 2)), look(over(3, 3)), look([...over(3, 3)]), look(over(3, 4))]).toEqual([null, "3.3", null, "3.4"]);
  });

  it("is not for a strip emptied by a new over", () => {
    const look = follow();
    expect([look(over(3, 5)), look(over(3, 6)), look([]), look(over(4, 1))]).toEqual([null, "3.6", null, "4.1"]);
  });

  it("is once for an undo, however often the screen is drawn, and again for the next", () => {
    const look = follow();
    const [first, second] = [{}, {}];
    look(over(3, 4));
    expect([look(over(3, 3), first), look([...over(3, 3)], first), look(over(3, 2), second), look(over(3, 3))]).toEqual(["undone", null, "undone", "3.3"]);
  });

  it("holds for the first ball of an over taken back: the over before shows again", () => {
    const look = follow();
    const undo = {};
    look(over(3, 6));
    expect([look([]), look(over(4, 1)), look([], undo), look(over(3, 6), undo), look([]), look(over(4, 1))]).toEqual([null, "4.1", "undone", null, null, "4.1"]);
  });

  it("is not for an undo that was only asked for", () => {
    const look = follow();
    look(over(3, 4));
    expect([look(over(3, 4), {}), look(over(3, 4))]).toEqual([null, null]);
  });

  it("begins again with an innings: its first ball is said, an innings opened later is not", () => {
    const look = follow();
    look(over(19, 6));
    expect([look([], null, "I2"), look(over(0, 1), null, "I2"), look(over(5, 3), null, "I3"), look(over(0, 1), null, "I4")]).toEqual([null, "0.1", null, "0.1"]);
  });
});
