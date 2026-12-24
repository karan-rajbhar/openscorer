import { describe, expect, it } from "vitest";
import type { LoggedBall } from "~/app/matches/[id]/score/ball-correction";
import { makeInnings, makeMatch } from "~/test/factories";
import { ballNow, bowlersOf, changeWords, firstInnings, inningsTabs, listFrom, missingOvers, withThisOver } from "../../../mobile/src/scoring/fix";

const innings = (n: number, team: "t1" | "t2", extra = {}) => makeInnings({ id: `i${n}`, innings_number: n, team_id: team, total_balls: 6, ...extra });
const ball = (id: string, over: number, extra: Partial<LoggedBall> = {}): LoggedBall => ({ id, innings_id: "i1", over_number: over, seq: 9, ...extra });

describe("the innings to correct", () => {
  it("names each by its side, and a second or a super over by what it is", () => {
    const four = [innings(2, "t2"), innings(1, "t1"), innings(3, "t2"), innings(4, "t1")];
    expect(inningsTabs(makeMatch({ innings: four })).map((t) => t.label)).toEqual(["RTG", "CKS", "SO CKS", "SO RTG"]);
    expect(inningsTabs(makeMatch({ innings: four, innings_per_side: 2 })).map((t) => t.label)).toEqual(["RTG", "CKS", "CKS 2nd", "RTG 2nd"]);
  });

  it("starts in the one just over until the next has a ball", () => {
    const fresh = innings(2, "t2", { total_balls: 0, total_runs: 0 });
    expect(firstInnings(makeMatch({ innings: [innings(1, "t1"), fresh] }), "i2")).toBe("i1");
    expect(firstInnings(makeMatch({ innings: [innings(1, "t1"), { ...fresh, total_runs: 1 }] }), "i2")).toBe("i2");
    expect(firstInnings(makeMatch({ innings: [{ ...fresh, id: "i1", innings_number: 1 }] }), "i1")).toBe("i1");
    expect(firstInnings(makeMatch({ innings: [innings(1, "t1"), innings(2, "t2")] }), null)).toBe("i2");
    expect(firstInnings(makeMatch({ innings: [] }), null)).toBeNull();
  });
});

describe("the balls listed", () => {
  it("has the over on show as the phone has it", () => {
    const log = [ball("a", 0), ball("b", 1), ball("gone", 1), ball("other", 1, { innings_id: "i0" })];
    const shown = [ball("b", 1, { innings_id: undefined }), ball("just tapped", 1, { innings_id: undefined })];
    const all = withThisOver(log, shown, "i1");
    expect(all.map((b) => b.id)).toEqual(["a", "other", "b", "just tapped"]);
    expect(all.at(-1)).toMatchObject({ innings_id: "i1", seq: 1 });
    expect(withThisOver(log, [], "i1")).toEqual(log);
  });

  it("starts at the last over, or at the ball they come back from", () => {
    const overs = [2, 1, 0].map((over) => ({ over, balls: [ball(`b${over}`, over)] }));
    const from = (ballId: string) => listFrom(overs, { inningsId: "i1", ballId, mode: "ball" }, 2);
    expect(listFrom(overs, null, 2)).toEqual({ over: 2, count: 2 });
    expect(from("b1")).toEqual({ over: 1, count: 2 });
    expect(from("b0")).toEqual({ over: 0, count: 3 });
    // Looking at the other innings meanwhile: that one from its end.
    expect(from("elsewhere")).toEqual({ over: 2, count: 2 });
    expect(listFrom([], null, 2)).toEqual({ over: undefined, count: 2 });
  });

  it("names both bowlers of an over that the second had to finish", () => {
    const names: Record<string, string> = { u1: "Nia Colt", u2: "Zed North" };
    const nameOf = (id: string | null | undefined) => names[id ?? ""] ?? "Unknown";
    const by = (...ids: string[]) => bowlersOf(ids.map((id, i) => ball(`b${i}`, 4, { bowler_id: id })), nameOf);
    expect(by("u1", "u1", "u2")).toBe("Nia Colt, Zed North");
    expect(by("u1", "u1")).toBe("Nia Colt");
  });

  it("says what is missing without a signal", () => {
    expect(missingOvers({ offline: false, loaded: false, unsent: 3 })).toBeNull();
    expect(missingOvers({ offline: true, loaded: false, unsent: 0 })).toBe("No signal: only this over can be corrected now.");
    expect(missingOvers({ offline: true, loaded: true, unsent: 2 })).toContain("not sent yet");
    expect(missingOvers({ offline: true, loaded: true, unsent: 0 })).toBeNull();
  });
});

describe("the ball that is being corrected", () => {
  const tapped = ball("b1", 0, { runs_scored: 1 });
  const put = ball("b1", 0, { runs_scored: 4 });

  it("is as it is now: in the over on show, or in the balls once they are read", () => {
    expect(ballNow(tapped, [put], undefined, true)).toBe(put);
    expect(ballNow(tapped, [], [put], false)).toBe(put);
    // Undone meanwhile, not to be read, or without a signal: as it was tapped.
    expect(ballNow(tapped, [], [], false)).toBe(tapped);
    expect(ballNow(tapped, [], undefined, false)).toBe(tapped);
  });

  it("waits for the balls that are read again: the other scorer may have put it right", () => {
    expect(ballNow(tapped, [ball("b9", 1)], undefined, true)).toBeNull();
    // Only this phone knows it by this name: nobody else has corrected it.
    const mine = ball("i1_0~pending-q1", 0);
    expect(ballNow(mine, [], undefined, true)).toBe(mine);
  });
});

describe("what a corrected ball changes, in words", () => {
  const chase = (target: number) => makeMatch({ status: "live", innings: [innings(1, "t1", { total_runs: 87 }), innings(2, "t2", { target_runs: target })] });
  const total = { before: "87/3", after: "84/3" };

  it("gives the ball, the total and the target that goes with it", () => {
    expect(changeWords(chase(88), "i1", "4", "1", total)).toBe("Four becomes 1 run. Total 87/3 becomes 84/3. The target becomes 85.");
    // In the chase itself, and with a target changed by hand, the target stays.
    expect(changeWords(chase(88), "i2", "4", "1", total)).toBe("Four becomes 1 run. Total 87/3 becomes 84/3.");
    expect(changeWords(chase(60), "i1", "4", "1", total)).toBe("Four becomes 1 run. Total 87/3 becomes 84/3.");
  });

  it("says that a finished match gets its result again", () => {
    expect(changeWords({ ...chase(88), status: "completed" }, "i1", "W", "0", total)).toBe("Wicket becomes dot ball. Total 87/3 becomes 84/3. The result is worked out again.");
  });

  it("is silent where only the players change", () => {
    expect(changeWords(chase(88), "i1", "1", "1", null)).toBeNull();
    expect(changeWords(chase(88), "i1", "0", "W", null)).toBe("Dot ball becomes wicket.");
  });
});
