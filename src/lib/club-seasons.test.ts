import { describe, expect, it } from "vitest";
import { clubSeasonOf, NO_SEASON } from "./club-seasons";

const seasons = [
  { id: "s26", start_date: "2026-04-01", end_date: "2026-12-31" },
  { id: "s25", start_date: "2025-04-01", end_date: "2025-12-31" },
  { id: "bare" },
];

describe("clubSeasonOf", () => {
  it("is the season the match names, whatever its date", () => {
    expect(
      clubSeasonOf({ season_id: "bare", date: "2026-05-01T09:00:00Z" }, seasons),
    ).toBe("bare");
  });

  it("is the season its date falls in when it names none", () => {
    expect(clubSeasonOf({ date: "2026-05-01T09:00:00Z" }, seasons)).toBe("s26");
    expect(
      clubSeasonOf({ season_id: null, date: "2025-06-10" }, seasons),
    ).toBe("s25");
  });

  it("counts the season's first and last day", () => {
    expect(clubSeasonOf({ date: "2026-04-01" }, seasons)).toBe("s26");
    expect(clubSeasonOf({ date: "2026-12-31" }, seasons)).toBe("s26");
  });

  it("goes by the date when the season it names is gone", () => {
    expect(clubSeasonOf({ season_id: "old", date: "2026-05-01" }, seasons)).toBe(
      "s26",
    );
  });

  it("is none outside every season, or without a date", () => {
    expect(clubSeasonOf({ date: "2026-02-01" }, seasons)).toBe(NO_SEASON);
    expect(clubSeasonOf({}, seasons)).toBe(NO_SEASON);
    expect(clubSeasonOf({ date: "soon" }, seasons)).toBe(NO_SEASON);
  });
});
