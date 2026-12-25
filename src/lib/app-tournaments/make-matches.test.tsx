// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { timeOfDay } from "~/lib/dates";
import { cup, heard, open, state } from "./__fixtures__/cup-page";

/** When a tournament's matches are played, asked on the phone where they are made. */

/** What the server has made: "10:00 A v B, Mill Lane". */
const made = async () =>
  (await state.ds.query("matches", []))
    .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)) || String(a.venue).localeCompare(String(b.venue)))
    .map((m) => ({ day: new Date(String(m.scheduled_at)).getDate(), time: timeOfDay(String(m.scheduled_at)), venue: m.venue, stage: m.stage }));
const times = async () => (await made()).map((m) => `${m.day} ${m.time}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 25, 18) });
});

describe("a league", () => {
  it("is made on one morning by somebody who changes nothing", async () => {
    cup(["A", "B", "C", "D"]);
    const page = await open();
    await page.tap("Make the matches");
    expect([page.value("First match"), page.value("Starts at"), page.chosen("one"), page.chosen("tile")]).toEqual(["2026-12-26", "10:00", ["One day"], ["60 min"]]);
    expect(page.sheet()).toContain("Pitches 1");
    expect(page.sheet()).not.toContain("Matches a day");
    expect(page.sheet()).toContain("Sat 26 Dec: 6 matches, 10:00 to 16:00");
    await page.twice("make-fixtures");
    expect(heard.toasts).toEqual(["6 matches made"]);
    expect(await times()).toEqual(["26 10:00", "26 11:00", "26 12:00", "26 13:00", "26 14:00", "26 15:00"]);
    expect(page.sheet()).toBeNull();
  });

  it("has what comes out follow each answer, and makes just that", async () => {
    cup(["A", "B", "C", "D"]);
    const page = await open();
    await page.tap("Make the matches");
    await page.type("Starts at", "21:00");
    await page.tap("tile-45");
    expect(page.sheet()).toContain("Sat 26 Dec: 6 matches, 21:00 to 01:30");
    await page.tap("Pitches more");
    expect(page.sheet()).toContain("Sat 26 Dec: 6 matches, 21:00 to 23:15");
    await page.tap("make-fixtures");
    expect((await made()).map((m) => `${m.time} ${m.venue as string}`)).toEqual(["21:00", "21:45", "22:30"].flatMap((time) => [`${time} Mill Lane, pitch 1`, `${time} Mill Lane, pitch 2`]));
  });

  it("asks how many a day only where there is more than one day", async () => {
    cup(["A", "B", "C", "D"], { end_date: null });
    const page = await open();
    await page.tap("Make the matches");
    await page.tap("one-week");
    expect(page.sheet()).toContain("Matches a day 2");
    await page.tap("Matches a day more");
    expect(page.sheet()).toContain("Sat 26 Dec: 3 matches, 10:00 to 13:00Sat 2 Jan 2027: 3 matches, 10:00 to 13:00");
    await page.tap("make-fixtures");
    expect(await times()).toEqual(["26 10:00", "26 11:00", "26 12:00", "2 10:00", "2 11:00", "2 12:00"]);
  });

  it("takes another number of minutes, and waits for it", async () => {
    cup(["A", "B", "C"]);
    const page = await open();
    await page.tap("Make the matches");
    await page.tap("tile-0");
    expect(page.enabled("make-fixtures")).toBe(false);
    expect(page.sheet()).toContain("Type 5 to 600 minutes");
    await page.type("match-minutes", "50 min");
    expect(page.sheet()).toContain("Sat 26 Dec: 3 matches, 10:00 to 12:30");
    await page.tap("make-fixtures");
    expect(await times()).toEqual(["26 10:00", "26 10:50", "26 11:40"]);
    // A usual length after all: the field goes.
    cup(["A", "B", "C"]);
    const again = await open();
    await again.tap("Make the matches");
    await again.tap("tile-0");
    await again.tap("tile-30");
    expect(again.has("match-minutes")).toBe(false);
    expect(again.enabled("make-fixtures")).toBe(true);
  });

  it("offers what is usual for its overs, also when that is no round number", async () => {
    cup(["A", "B"], { overs_per_innings: 20 });
    const page = await open();
    await page.tap("Make the matches");
    // One match: only its day and time are asked.
    expect(page.chosen("one")).toEqual([]);
    page.close();
    cup(["A", "B", "C"], { overs_per_innings: 20 });
    const three = await open();
    await three.tap("Make the matches");
    expect(three.chosen("tile")).toEqual(["3 h 15"]);
    expect(three.sheet()).toContain("Sat 26 Dec: 3 matches, 10:00 to 19:45");
  });
});

describe("a cup with groups", () => {
  it("asks the same, and fills in what the groups come to, until something is chosen", async () => {
    cup(["A", "B", "C", "D", "E", "F", "G", "H"], { tournament_format: "mixed", end_date: null });
    const page = await open();
    await page.tap("Make the first round");
    // 2 groups of 4: 12 matches, more than fit into a day.
    expect(page.chosen("one")).toEqual(["Every day"]);
    expect(page.sheet()).toContain("Matches a day 4");
    expect(page.sheet()).toContain("Sat 26 Dec: 4 matches, 10:00 to 14:00Sun 27 Dec: 4 matches, 10:00 to 14:00Mon 28 Dec: 4 matches, 10:00 to 14:00");
    await page.tap("tile-4");
    // 4 groups of 2 (the tile for how many groups comes first).
    expect(page.chosen("one")).toEqual(["One day"]);
    expect(page.sheet()).toContain("Sat 26 Dec: 4 matches, 10:00 to 14:00");
    await page.tap("make-round");
    expect(await times()).toEqual(["26 10:00", "26 11:00", "26 12:00", "26 13:00"]);
  });

  it("goes on with its semi-finals the same day, one after the other", async () => {
    vi.setSystemTime(new Date(2026, 11, 26, 11, 50));
    const side = (id: string) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null });
    const match = (id: string, home: string, away: string, hour: number, more: object) => ({
      id, tournament_id: "850e8400-e29b-41d4-a716-4466554400aa", title: `${home} vs ${away}`, team1_id: home, team2_id: away, team1_snapshot: side(home), team2_snapshot: side(away), created_by: "org",
      scheduled_at: new Date(2026, 11, 26, hour).toISOString(), created_at: "2026-12-20T00:00:00.000Z", status: "completed", result_type: "win", winning_team_id: home, innings_summary: [], ...more,
    });
    cup(["A", "B", "C", "D"], { tournament_format: "mixed" }, {
      matches: [match("m1", "A", "C", 10, { stage: "group", round: 1, group_name: "A" }), match("m2", "B", "D", 11, { stage: "group", round: 1, group_name: "B" })],
    });
    const page = await open();
    await page.tap("More for this tournament");
    await page.tap("Next round");
    // Two of each group go on.
    await page.tap("tile-2");
    expect([page.value("First match"), page.value("Starts at"), page.chosen("one")]).toEqual(["2026-12-26", "12:00", ["One day"]]);
    expect(page.sheet()).toContain("Sat 26 Dec: 2 matches, 12:00 to 14:00");
    // As many a day as there are pitches: that is not asked for so few.
    await page.tap("one-day");
    expect(page.sheet()).not.toContain("Matches a day");
    await page.tap("one-once");
    await page.tap("make-round");
    expect((await made()).filter((m) => m.stage === "knockout").map((m) => m.time)).toEqual(["12:00", "13:00"]);
  });
});
