import { describe, expect, it } from "vitest";
import {
  correctionOf,
  dismissalsFor,
  formOfDelivery,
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
      batsmanId: "bat",
      bowlerId: "bowl",
    });
  });

  it("a catch by nobody known stays one, with no made-up fielder", () => {
    const d = ball({ is_wicket: true, dismissal_type: "caught" });
    const form = formOfDelivery(d);
    expect(form.fielderId).toBe(UNKNOWN_FIELDER);
    expect(correctionOf(d, form)).toMatchObject({
      isWicket: true,
      dismissalType: "caught",
      fielderId: null,
      dismissedPlayerId: "bat",
    });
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
    expect(correctionOf(d, { ...out, dismissalType: "run_out" }).dismissedPlayerId).toBe("other");
    expect(correctionOf(d, { ...out, dismissalType: "bowled" }).dismissedPlayerId).toBe("bat");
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
