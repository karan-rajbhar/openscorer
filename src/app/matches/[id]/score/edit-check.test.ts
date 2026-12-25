import { describe, expect, it } from "vitest";
import { correctionOf, formOfDelivery, type EditPreview, type Form, type LoggedBall } from "./ball-correction";
import { canGoToOtherBatter, editMissing, editPreviewOf, isBallEvent } from "./edit-check";

const ball = (n: number, extra: Partial<LoggedBall> = {}): LoggedBall => ({
  id: `b${n}`, innings_id: "i1", over_number: 0, ball_number: n, seq: n, runs_scored: 0, extras: 0, is_wicket: false,
  bowler_id: "w", batsman_id: "a", non_striker_id: "b", ...extra,
});
const preview: EditPreview = { rules: { id: "m1" }, teamId: "t1", finished: false, nameOf: (id) => id ?? "" };
const edit = (log: LoggedBall[], at: number, patch: Partial<Form>, later: string | null = null) => {
  const d = log[at]!;
  const form = { ...formOfDelivery(d), ...patch };
  const checked = editPreviewOf(preview, log, d, correctionOf(d, form), later);
  return { checked, missing: editMissing(form, checked, later) };
};

describe("what an edit does", () => {
  it("gives the total and the figures before and after", () => {
    const { checked, missing } = edit([ball(1, { runs_scored: 4 }), ball(2)], 0, { runs: 2 });
    expect(checked?.result?.total).toEqual({ before: "4/0", after: "2/0" });
    expect(checked?.result?.changes.map((c) => c.playerId)).toEqual(["a", "w"]);
    expect(checked?.endsFrom).toBeNull();
    expect(missing).toBeNull();
  });

  it("points at the next ball when the batters now cross", () => {
    const event = ball(2, { bowler_id: null, extra_type: "penalty" });
    expect(edit([ball(1), event, ball(3)], 0, { runs: 1 }).checked?.endsFrom).toEqual({ id: "b3", position: "0.3", crossesNow: true });
  });

  it("has no wrong ends where somebody bats alone", () => {
    const alone = { non_striker_id: null };
    expect(edit([ball(1, alone), ball(2, alone)], 0, { runs: 1 }).checked?.endsFrom).toBeNull();
    // Nobody is at the other end on the next ball either: the partner has left.
    expect(edit([ball(1), ball(2, alone)], 0, { runs: 1 }).checked?.endsFrom).toBeNull();
  });

  it("asks who came in when the batter now out batted on", () => {
    const out = { isWicket: true, dismissalType: "bowled" };
    const log = [ball(1), ball(2), ball(3)];
    const asked = edit(log, 0, out);
    expect(asked.checked?.conflict).toMatchObject({ outId: "a", positions: ["0.2", "0.3"] });
    expect(asked.checked?.conflict?.canComeIn("b")).toBe(false);
    expect(asked.missing).toBe("Choose who came in");
    expect(edit(log, 0, out, "c").missing).toBeNull();
  });

  it("waits for the log", () => {
    expect(editPreviewOf(preview, null, ball(1), correctionOf(ball(1), formOfDelivery(ball(1))), null)).toBeNull();
  });
});

describe("what a ball lets be corrected", () => {
  it("knows events from deliveries", () => {
    expect(isBallEvent(ball(1))).toBe(false);
    expect(isBallEvent(ball(1, { extra_type: "bonus" }))).toBe(true);
    expect(isBallEvent(ball(1, { bowler_id: null }))).toBe(true);
  });

  it("offers the other batter only where the striker alone can be out", () => {
    expect(canGoToOtherBatter(ball(1, { is_wicket: true, dismissal_type: "bowled" }))).toBe(true);
    expect(canGoToOtherBatter(ball(1, { is_wicket: true, dismissal_type: "run_out" }))).toBe(false);
    expect(canGoToOtherBatter(ball(1, { is_wicket: true, dismissal_type: "bowled", non_striker_id: null }))).toBe(false);
    expect(canGoToOtherBatter(ball(1))).toBe(false);
  });
});
