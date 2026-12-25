import { describe, expect, it } from "vitest";
import { DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import { stingFor, stingKindOf } from "./stings";
import type { ActiveEventSting } from "./types";

describe("an event card the producer asks for", () => {
  it("names who hit it, with their score", () => {
    for (const type of ["four", "six"] as const) {
      expect(stingFor(type, DEMO_MATCH_STATE, "s")).toMatchObject({ id: "s", type, subtitle: "Ravi Iyer", detail: "34* (28b)" });
    }
  });

  it("names a dismissed batter only when the last ball was that wicket", () => {
    expect(stingFor("wicket", DEMO_MATCH_STATE, "w").subtitle).toBeUndefined();
    const out = stingFor(
      "wicket",
      {
        ...DEMO_MATCH_STATE,
        last_ball_is_wicket: true,
        last_ball_dismissed_player: "Tom Ashby",
        last_ball_dismissal_type: "caught",
        last_ball_fielder: "Noah Pereira",
      },
      "w",
    );
    expect(out).toMatchObject({ title: "Wicket", subtitle: "Tom Ashby out", detail: "c Noah Pereira b Faisal Khan" });
  });

  it("calls a milestone a fifty or a hundred only when it is one", () => {
    const at = (striker_runs: number) => stingFor("milestone", { ...DEMO_MATCH_STATE, striker_runs }, "m").title;
    expect([23, 49, 50, 99, 100].map(at)).toEqual(["Milestone", "Milestone", "Fifty", "Fifty", "Hundred"]);
  });

  it("says no more than what it is before there is a score", () => {
    for (const type of ["four", "six", "wicket", "milestone"] as const) {
      const { title, subtitle, detail } = stingFor(type, null, "s");
      expect(title).toBeTruthy();
      expect([subtitle, detail]).toEqual([undefined, undefined]);
    }
  });
});

it("a look is told what a card celebrates, also by its words alone", () => {
  const kind = (type: ActiveEventSting["type"], title: string, given?: ActiveEventSting["kind"]) =>
    stingKindOf({ id: "s", type, title, durationMs: 1, ...(given && { kind: given }) });
  expect(kind("six", "Six")).toBe("six");
  expect(kind("milestone", "Fifty")).toBe("fifty");
  expect(kind("milestone", "Double hundred")).toBe("hundred");
  expect(kind("milestone", "Five wickets")).toBe("five_for");
  expect(kind("milestone", "Hat-trick")).toBe("hat_trick");
  expect(kind("milestone", "Partnership of 100")).toBe("milestone");
  expect(kind("milestone", "Fifty", "hundred")).toBe("hundred");
});
