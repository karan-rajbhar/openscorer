import { describe, expect, it } from "vitest";
import { outcomeOf } from "~/lib/ball-words";
import { deliveryLabel } from "~/lib/cricket";
import type { BallEvent } from "~/lib/match-types";

const person = (id: string, full_name: string) => ({ id, full_name });

const ball = (over: Partial<BallEvent> = {}): BallEvent => ({
  id: "b1",
  match_id: "m",
  innings_id: "i",
  over_number: 3,
  ball_number: 2,
  batsman_id: "kohli",
  batsman: person("kohli", "Kohli"),
  bowler_id: "starc",
  bowler: person("starc", "Starc"),
  runs_scored: 0,
  extras: 0,
  is_wicket: false,
  ...over,
});

const runOut = (over: Partial<BallEvent> = {}) =>
  ball({
    is_wicket: true,
    dismissal_type: "run_out",
    dismissed_player_id: "kohli",
    dismissed_player: person("kohli", "Kohli"),
    fielder_id: "smith",
    fielder: person("smith", "Smith"),
    ...over,
  });

describe("outcomeOf", () => {
  it("says the runs of a wicket ball, chip and words alike", () => {
    const b = runOut({ runs_scored: 3 });
    expect(deliveryLabel(b)).toBe("W+3");
    expect(outcomeOf(b)).toBe("3 runs. Out, run out (Smith)");
  });

  it("names the batter out when it is not the one facing", () => {
    expect(
      outcomeOf(
        runOut({
          runs_scored: 1,
          dismissed_player_id: "rohit",
          dismissed_player: person("rohit", "Rohit"),
        }),
      ),
    ).toBe("1 run. Rohit run out (Smith)");
  });

  it("says who took the catch, or caught and bowled", () => {
    const caught = {
      is_wicket: true,
      dismissal_type: "caught",
      dismissed_player_id: "kohli",
    };
    expect(
      outcomeOf(
        ball({ ...caught, fielder_id: "smith", fielder: person("smith", "Smith") }),
      ),
    ).toBe("Out, caught by Smith");
    expect(
      outcomeOf(
        ball({ ...caught, fielder_id: "starc", fielder: person("starc", "Starc") }),
      ),
    ).toBe("Out, caught and bowled");
  });

  it("keeps the extra of a wicket ball", () => {
    expect(
      outcomeOf(
        ball({
          is_wicket: true,
          dismissal_type: "stumped",
          dismissed_player_id: "kohli",
          extra_type: "wide",
          extras: 1,
        }),
      ),
    ).toBe("1 run, wide. Out, stumped");
  });

  it("does not call a retirement out", () => {
    const retired = {
      bowler_id: null,
      bowler: null,
      is_wicket: true,
      dismissed_player_id: "rohit",
      dismissed_player: person("rohit", "Rohit"),
    };
    expect(outcomeOf(ball({ ...retired, dismissal_type: "retired_hurt" }))).toBe(
      "Rohit retired hurt",
    );
    expect(outcomeOf(ball({ ...retired, dismissal_type: "retired_out" }))).toBe(
      "Rohit retired out",
    );
  });

  it("reads plain balls as before", () => {
    expect(outcomeOf(ball({ runs_scored: 4 }))).toBe("Four");
    expect(outcomeOf(ball({ runs_scored: 6 }))).toBe("Six");
    expect(outcomeOf(ball())).toBe("No run");
    expect(outcomeOf(ball({ runs_scored: 2 }))).toBe("2 runs");
  });

  it("says byes as byes, and what came with a no-ball", () => {
    const extra = (extra_type: string, extras: number, more: Partial<BallEvent> = {}) =>
      outcomeOf(ball({ extra_type, extras, ...more }));
    expect(extra("bye", 2)).toBe("2 byes");
    expect(extra("leg_bye", 1)).toBe("1 leg bye");
    expect(extra("wide", 5)).toBe("5 runs, wide");
    expect(extra("no_ball", 1)).toBe("No ball");
    expect(extra("no_ball", 1, { runs_scored: 4 })).toBe("No ball, four off the bat");
    expect(extra("no_ball", 1, { runs_scored: 1 })).toBe("No ball, 1 run off the bat");
    expect(extra("no_ball", 3, { no_ball_runs: "leg_bye" })).toBe("No ball, 2 leg byes");
    expect(extra("penalty", 5)).toBe("5 penalty runs");
    expect(outcomeOf(runOut({ extra_type: "no_ball", extras: 1 }))).toBe("No ball. Out, run out (Smith)");
  });
});
