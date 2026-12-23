import { describe, expect, it } from "vitest";
import type { QueuedAction } from "~/lib/offline-queue";
import type { LoggedBall } from "../ball-correction";
import { withCorrections } from "./corrections";

/** Two overs of "p1" and "p2" against "w1"; no change of ends. */
const ball = (
  id: string,
  over: number,
  seq: number,
  extra: Partial<LoggedBall> = {},
): LoggedBall => ({
  id,
  innings_id: "i1",
  over_number: over,
  seq,
  runs_scored: 1,
  extras: 0,
  batsman_id: "p1",
  non_striker_id: "p2",
  bowler_id: "w1",
  ...extra,
});
const LOG = [
  ball("b1", 0, 1),
  ball("b2", 0, 2),
  ball("b3", 1, 3),
  ball("x1", 0, 1, { innings_id: "i0" }),
];

const action = <T extends QueuedAction["type"]>(
  type: T,
  payload: Extract<QueuedAction, { type: T }>["payload"],
) =>
  ({
    queueId: `${type}-1`,
    matchId: "m1",
    enqueuedAt: 0,
    type,
    payload,
  }) as QueuedAction;
const now = {
  ballId: "b1",
  runsScored: 4,
  extras: 0,
  extraType: null,
  isWicket: false,
  dismissalType: null,
};
const four = action("updateBall", now);

const faced = (balls: LoggedBall[]) => balls.map((b) => b.batsman_id);
const bowled = (balls: LoggedBall[]) => balls.map((b) => b.bowler_id);

describe("corrections made here, on balls read before them", () => {
  it("gives a ball its new runs, and keeps who bowled it unless that was changed", () => {
    expect(withCorrections(LOG, [four])[0]).toMatchObject({
      runs_scored: 4,
      bowler_id: "w1",
    });
    const [first] = withCorrections(LOG, [
      four,
      action("updateBall", { ...now, bowlerId: "w2" }),
    ]);
    expect(first).toMatchObject({ runs_scored: 4, bowler_id: "w2" });
  });

  it("gives the later balls to who came in, when a wicket is added", () => {
    const out = action("updateBall", {
      ...now,
      runsScored: 0,
      isWicket: true,
      dismissalType: "bowled",
      laterBatterId: "p3",
    });
    expect(faced(withCorrections(LOG, [out]))).toEqual([
      "p1",
      "p3",
      "p3",
      "p1",
    ]);
  });

  it("gives an over to who bowled it, in its own innings", () => {
    const over = action("correctOverBowler", {
      inningsId: "i1",
      overNumber: 0,
      bowlerId: "w2",
    });
    expect(bowled(withCorrections(LOG, [over]))).toEqual([
      "w2",
      "w2",
      "w1",
      "w1",
    ]);
  });

  it("swaps the batters once, also on a log that has them swapped", () => {
    const swap = action("swapBatters", {
      inningsId: "i1",
      fromBallId: "b2",
      toBallId: null,
      strikerId: "p1",
    });
    const swapped = withCorrections(LOG, [swap]);
    expect(faced(swapped)).toEqual(["p1", "p2", "p2", "p1"]);
    expect(faced(withCorrections(swapped, [swap]))).toEqual(faced(swapped));
  });

  it("takes out a ball that was undone, and no other", () => {
    const ids = (a: QueuedAction) => withCorrections(LOG, [a]).map((b) => b.id);
    expect(ids(action("undoLastBall", { ballId: "b3" }))).toEqual([
      "b1",
      "b2",
      "x1",
    ]);
    expect(ids(action("undoLastBall", {}))).toEqual(["b1", "b2", "b3", "x1"]);
  });
});
