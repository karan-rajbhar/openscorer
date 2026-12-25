import { describe, expect, it } from "vitest";
import type { QueuedAction } from "~/lib/offline-queue";
import { describeQueuedAction, namesWith } from "./describe-action";

const names: Record<string, string> = {
  w1: "Starc",
  a1: "Kohli",
  t1: "Kent",
};
const nameOf = (id: string | null | undefined) => (id ? names[id] : null) ?? null;
const ball = (event: Record<string, unknown>) =>
  ({
    queueId: "q",
    matchId: "m",
    enqueuedAt: 0,
    type: "recordBall",
    payload: {
      matchId: "m",
      bowlerId: "w1",
      batsmanId: "a1",
      nonStrikerId: "a2",
      event,
    },
  }) as QueuedAction;

describe("describeQueuedAction", () => {
  it("names the ball and the players", () => {
    expect(describeQueuedAction(ball({ runsScored: 4 }), nameOf)).toBe(
      "Four, Starc to Kohli",
    );
    expect(
      describeQueuedAction(
        ball({ isWicket: true, dismissalType: "caught" }),
        nameOf,
      ),
    ).toBe("Wicket (caught), Starc to Kohli");
    expect(
      describeQueuedAction(
        ball({ extraType: "no_ball", extras: 3, noBallRuns: "bye" }),
        nameOf,
      ),
    ).toBe("No ball + 2 byes, Starc to Kohli");
  });

  it("says who bats, and who bats on alone", () => {
    const bats = (nonStrikerId: string | null) =>
      describeQueuedAction(
        { queueId: "q", matchId: "m", enqueuedAt: 0, type: "setBatsmen", payload: { strikerId: "a1", nonStrikerId } },
        nameOf,
      );
    expect(bats("w1")).toBe("Batters: Kohli and Starc");
    expect(bats(null)).toBe("Kohli bats on alone");
  });

  it("names the team runs are awarded to", () => {
    expect(
      describeQueuedAction(
        {
          queueId: "q",
          matchId: "m",
          enqueuedAt: 0,
          type: "awardPenalty",
          payload: { teamId: "t1", runs: 5, reason: "x", type: "penalty" },
        },
        nameOf,
      ),
    ).toBe("5 penalty runs to Kent");
  });

  it("names a new player who was given up with the ball before them", () => {
    const joining = {
      queueId: "q0",
      matchId: "m",
      enqueuedAt: 0,
      type: "addSquadPlayer",
      payload: { teamId: "t1", userId: "new", name: "Asha More", isNew: true },
    } as QueuedAction;
    const bowls = {
      queueId: "q1",
      matchId: "m",
      enqueuedAt: 0,
      type: "setBowler",
      payload: { bowlerId: "new" },
    } as QueuedAction;
    expect(describeQueuedAction(bowls, nameOf)).toBe("Bowler: the bowler");
    const known = namesWith(nameOf, [joining, bowls]);
    expect(describeQueuedAction(bowls, known)).toBe("Bowler: Asha More");
    expect(known("w1")).toBe("Starc");
    expect(known("nobody")).toBeNull();
  });
});
