import { describe, expect, it } from "vitest";
import { editedBall } from "~/lib/firebase/scoring/ball-docs";
import type { BallByBallRow } from "~/lib/firebase/types";
import {
  correctionOf,
  dismissalsFor,
  formOfDelivery,
  withStriker,
  type BallCorrection,
  type DeliveryToEdit,
} from "./ball-correction";
import { UNKNOWN_FIELDER } from "./wicket-rules";

const ball = (more: Partial<DeliveryToEdit>): DeliveryToEdit => ({
  id: "b1",
  runs_scored: 0,
  extras: 0,
  extra_type: null,
  is_wicket: false,
  batsman_id: "bat",
  bowler_id: "bowl",
  ...more,
});
/** The ball as the server stores it, corrected. */
const stored = (d: DeliveryToEdit, c: BallCorrection) => editedBall(d as unknown as BallByBallRow, c);

describe("another striker", () => {
  const runOut = ball({ is_wicket: true, dismissal_type: "run_out", non_striker_id: "end" });
  const corrected = (out: string) => {
    const form = formOfDelivery({ ...runOut, dismissed_player_id: out });
    return { ...form, ...withStriker(form, "new") };
  };

  it("is out when the old one was, and leaves whoever else was out as they are", () => {
    expect(corrected("bat")).toMatchObject({ batsmanId: "new", dismissedPlayerId: "new" });
    expect(corrected("end")).toMatchObject({ batsmanId: "new", dismissedPlayerId: "end" });
  });

  it("sent with the old one still out, as before this, is stored as the one out", () => {
    const form = { ...formOfDelivery(runOut), batsmanId: "new" };
    const sent = correctionOf(runOut, form);
    expect(sent.dismissedPlayerId).toBe("bat");
    expect(stored(runOut, sent)).toMatchObject({ batsman_id: "new", dismissed_player_id: "new" });
  });
});

describe("a recorded ball, opened and saved unchanged", () => {
  it.each([
    ["a dot", ball({})],
    ["a four", ball({ runs_scored: 4 })],
    ["a wide", ball({ extra_type: "wide", extras: 1 })],
    ["a wide and two more", ball({ extra_type: "wide", extras: 3 })],
    ["a no ball hit for six", ball({ extra_type: "no_ball", extras: 1, runs_scored: 6 })],
    ["a no ball worth two", ball({ extra_type: "no_ball", extras: 2 })],
    ["a no ball and two byes", ball({ extra_type: "no_ball", extras: 3, no_ball_runs: "bye" })],
    ["three leg byes", ball({ extra_type: "leg_bye", extras: 3 })],
  ])("%s stays what it was", (_, d) => {
    const saved = correctionOf(d, formOfDelivery(d));
    expect(saved).toMatchObject({
      runsScored: d.runs_scored,
      extras: d.extras,
      extraType: d.extra_type,
      noBallRuns: d.no_ball_runs ?? null,
      isWicket: false,
    });
    expect(stored(d, saved)).toMatchObject({ batsman_id: "bat", bowler_id: "bowl" });
  });

  it("a catch by nobody known stays one, with no made-up fielder", () => {
    const d = ball({ is_wicket: true, dismissal_type: "caught" });
    const form = formOfDelivery(d);
    expect(form.fielderId).toBe(UNKNOWN_FIELDER);
    expect(correctionOf(d, form)).toMatchObject({
      isWicket: true,
      dismissalType: "caught",
      fielderId: null,
    });
    expect(stored(d, correctionOf(d, form)).dismissed_player_id).toBe("bat");
  });
});

describe("a corrected ball", () => {
  it("a wicket taken back leaves nobody out", () => {
    const d = ball({ is_wicket: true, dismissal_type: "caught", fielder_id: "f" });
    expect(correctionOf(d, { ...formOfDelivery(d), isWicket: false })).toMatchObject({
      isWicket: false,
      dismissalType: null,
      fielderId: null,
      dismissedPlayerId: null,
    });
  });

  it("the batter at the other end can be run out, but not bowled", () => {
    const d = ball({ non_striker_id: "other" });
    const out = { ...formOfDelivery(d), isWicket: true, dismissedPlayerId: "other", fielderId: "f" };
    expect(stored(d, correctionOf(d, { ...out, dismissalType: "run_out" })).dismissed_player_id).toBe("other");
    expect(stored(d, correctionOf(d, { ...out, dismissalType: "bowled" })).dismissed_player_id).toBe("bat");
  });

  it("goes to another batter or bowler when that was wrong, the wicket with it", () => {
    const d = ball({ is_wicket: true, dismissal_type: "bowled", dismissed_player_id: "bat" });
    const other = correctionOf(d, { ...formOfDelivery(d), batsmanId: "third", bowlerId: "fourth" });
    expect(stored(d, other)).toMatchObject({ batsman_id: "third", bowler_id: "fourth", dismissed_player_id: "third" });
  });

  it("does not take back what put its players right while it was open", () => {
    const d = ball({ is_wicket: true, dismissal_type: "bowled", non_striker_id: "other", dismissed_player_id: "bat" });
    const saved = correctionOf(d, { ...formOfDelivery(d), kind: "no_ball", dismissalType: "", isWicket: false });
    // Its over given to who bowled it, and the batters swapped.
    const byThen = { ...d, batsman_id: "other", non_striker_id: "bat", dismissed_player_id: "other", bowler_id: "right" };
    expect(stored(byThen, saved)).toMatchObject({ extra_type: "no_ball", batsman_id: "other", bowler_id: "right" });
    expect(stored(byThen, correctionOf(d, { ...formOfDelivery(d), dismissalType: "lbw" }))).toMatchObject({ dismissal_type: "lbw", dismissed_player_id: "other" });
  });

  it("offers only the ways out the law allows on the extra", () => {
    const ways = (kind: Parameters<typeof dismissalsFor>[0]) =>
      dismissalsFor(kind, "").map((d) => d.value);
    expect(ways("no_ball")).toEqual(["run_out", "obstructing"]);
    expect(ways("wide")).not.toContain("caught");
    expect(ways("wide")).toContain("stumped");
    expect(ways("none")).toContain("lbw");
  });
});
