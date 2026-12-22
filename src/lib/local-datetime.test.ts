import { describe, expect, it } from "vitest";
import {
  firstFixtureDay,
  localDateTimeToIso,
  toLocalDateTimeInput,
  todayLocalDateInput,
} from "./local-datetime";

describe("local date and time inputs", () => {
  it("round-trips a local date and time through ISO", () => {
    const iso = localDateTimeToIso("2026-10-20", "15:30")!;
    expect(iso).toBe(new Date("2026-10-20T15:30").toISOString());
    expect(toLocalDateTimeInput(iso)).toBe("2026-10-20T15:30");
  });

  it("refuses missing or malformed parts", () => {
    expect(localDateTimeToIso("", "10:00")).toBeNull();
    expect(localDateTimeToIso("2026-10-20", "")).toBeNull();
    expect(toLocalDateTimeInput(null)).toBe("");
    expect(toLocalDateTimeInput("not a date")).toBe("");
  });

  it("formats today in local time", () => {
    expect(todayLocalDateInput(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("weekdayOf", () => {
  it("names a date field's weekday, and nothing for a non-date", async () => {
    const { weekdayOf } = await import("./local-datetime");
    expect(weekdayOf("2026-11-22")).toBe("Sunday");
    expect(weekdayOf("")).toBe("");
  });
});

describe("the first day offered for fixtures", () => {
  const now = new Date(2026, 11, 22, 14, 30);

  it("is the tournament's start date while that is to come", () => {
    expect(firstFixtureDay("2027-01-10", "10:00", now)).toBe("2027-01-10");
    expect(firstFixtureDay("2026-12-22", "16:00", now)).toBe("2026-12-22");
  });

  it("is never a time that has passed", () => {
    expect(firstFixtureDay("2026-12-22", "10:00", now)).toBe("2026-12-23");
    expect(firstFixtureDay("2026-12-01", "16:00", now)).toBe("2026-12-22");
    expect(firstFixtureDay(null, "10:00", now)).toBe("2026-12-23");
  });

  it("goes over the end of a year", () => {
    expect(
      firstFixtureDay(null, "10:00", new Date(2026, 11, 31, 12, 0)),
    ).toBe("2027-01-01");
  });
});
