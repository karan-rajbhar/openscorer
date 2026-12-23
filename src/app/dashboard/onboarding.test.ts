import { describe, expect, it } from "vitest";
import { nextStep, onboardingSteps } from "./onboarding";

describe("onboardingSteps", () => {
  it("sends Add players to the team's squad tab", () => {
    const steps = onboardingSteps({
      teamId: "t1",
      hasPlayers: false,
      matchId: null,
      hasCoScorer: false,
    });
    expect(steps.find((s) => s.id === "players")?.href).toBe(
      "/teams/t1?tab=squad",
    );
  });
});

describe("the next step, for the phone app", () => {
  const nothing = { teamId: null, hasPlayers: false, matchId: null, hasCoScorer: false };

  it("is the first that is not done, with how far they are", () => {
    expect(nextStep(nothing)).toMatchObject({ id: "team", before: 0, of: 3, href: "/teams/create" });
    expect(nextStep({ ...nothing, teamId: "t1" })).toMatchObject({ id: "players", before: 1, href: "/teams/t1?tab=squad" });
    expect(nextStep({ ...nothing, teamId: "t1", hasPlayers: true })).toMatchObject({ id: "match", before: 2 });
  });

  it("is none once they have a match, or play already", () => {
    expect(nextStep({ teamId: "t1", hasPlayers: true, matchId: "m1", hasCoScorer: false })).toBeNull();
    expect(nextStep(null)).toBeNull();
  });

  it("always leads somewhere", () => {
    // A match, but no team of their own.
    expect(nextStep({ ...nothing, matchId: "m1" })).toMatchObject({ id: "team", before: 1, href: "/teams/create" });
  });
});
