import { afterEach, describe, expect, it, vi } from "vitest";
import { endedByDate, tournamentStage } from "./rules";

describe("endedByDate (T12)", () => {
  const today = new Date("2026-11-11T12:00:00");

  it("is true once the end date has passed and nobody closed it", () => {
    expect(endedByDate({ status: "ongoing", end_date: "2024-08-30" }, today)).toBe(true);
    expect(endedByDate({ status: "upcoming", end_date: "2026-11-10" }, today)).toBe(true);
  });

  it("is false on the last day itself, and for a closed one", () => {
    expect(endedByDate({ status: "ongoing", end_date: "2026-11-11" }, today)).toBe(false);
    expect(endedByDate({ status: "completed", end_date: "2024-08-30" }, today)).toBe(false);
    expect(endedByDate({ status: "cancelled", end_date: "2024-08-30" }, today)).toBe(false);
    expect(endedByDate({ status: "ongoing", end_date: null }, today)).toBe(false);
  });
});

describe("tournamentStage", () => {
  const stage = (
    status: string | null,
    start_date: string | null = null,
    end_date: string | null = null,
  ) => tournamentStage({ status, start_date, end_date }, "2026-12-24");

  afterEach(() => vi.useRealTimers());

  it("goes by the days: nobody changes the status on the first of them", () => {
    expect(stage("upcoming", "2026-12-24", "2026-12-28")).toBe("ongoing");
    expect(stage("upcoming", "2026-12-24", "2026-12-24")).toBe("ongoing");
    expect(stage("upcoming", "2026-12-20")).toBe("ongoing");
    expect(stage("upcoming", "2026-12-25")).toBe("upcoming");
    expect(stage("ongoing", "2026-12-01", "2026-12-23")).toBe("ended");
  });

  it("goes by the organiser's word where the days say nothing else", () => {
    expect(stage("ongoing", "2027-01-10")).toBe("ongoing");
    expect(stage("ongoing")).toBe("ongoing");
    expect(stage("upcoming")).toBe("upcoming");
    expect(stage(null)).toBe("upcoming");
    expect(stage("completed", "2026-12-20", "2026-12-28")).toBe("completed");
    expect(stage("cancelled", "2026-12-20", "2026-12-28")).toBe("cancelled");
  });

  it("does not go on for ever without a last day", () => {
    expect(stage("ongoing", "2026-08-01")).toBe("ongoing");
    expect(stage("ongoing", "2026-03-01")).toBe("ended");
  });

  it("begins with the day in India, on the server too, whose clock is behind", () => {
    const cup = { status: "upcoming", start_date: "2026-12-24" };
    vi.useFakeTimers({ now: new Date("2026-12-23T18:00:00Z") });
    expect(tournamentStage(cup)).toBe("upcoming");
    vi.setSystemTime(new Date("2026-12-23T19:00:00Z"));
    expect(tournamentStage(cup)).toBe("ongoing");
  });
});
