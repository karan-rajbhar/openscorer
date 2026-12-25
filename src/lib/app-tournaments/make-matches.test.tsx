// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { timeOfDay } from "~/lib/dates";
import { recalculateTournamentStandings } from "~/lib/firebase/rpc/standings";
import { dayLines } from "~/lib/timetable";
import { CUP, cup, heard, open, planned, state } from "./__fixtures__/cup-page";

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

describe("a league where everyone meets everyone twice", () => {
  /** What the server has made of it since, in the words of the sheet; an hour each. */
  const lines = async (before: string[] = []) =>
    dayLines((await state.ds.query("matches", [])).filter((m) => !before.includes(m.id)).map((m) => ({ scheduled_at: String(m.scheduled_at) })), 60).join("");

  it("is made with both meetings, as it was shown", async () => {
    cup(["A", "B", "C", "D"], { tournament_format: "round_robin" });
    const page = await open();
    await page.tap("Make the matches");
    expect(page.sheet()).toContain("12 matches: every team against every other, twice.");
    expect(page.sheet()).toContain("Sat 26 Dec: 12 matches, 10:00 to 22:00");
    await page.tap("Pitches more");
    await page.tap("one-day");
    await page.tap("Matches a day more");
    const shown = page.sheet();
    await page.tap("make-fixtures");
    expect(heard.toasts).toEqual(["12 matches made"]);
    // Three a day on two pitches.
    expect(await lines()).toBe("Sat 26 Dec: 3 matches, 10:00 to 12:00Sun 27 Dec: 3 matches, 10:00 to 12:00Mon 28 Dec: 3 matches, 10:00 to 12:00Tue 29 Dec: 3 matches, 10:00 to 12:00");
    expect(shown).toContain(await lines());
  });

  it("gets what it lacks after the matches that are there", async () => {
    const first = [planned("A", "B", [26, 10]), planned("A", "C", [26, 11]), planned("B", "C", [26, 12]), planned("B", "A", [26, 13])];
    cup(["A", "B", "C"], { tournament_format: "round_robin" }, { matches: first });
    const page = await open();
    await page.tap("More for this tournament");
    await page.tap("Make the matches");
    const shown = page.sheet();
    expect(shown).toContain("Still to make: Team");
    expect(shown).toContain("Sat 26 Dec: 2 matches, 14:00 to 16:00");
    await page.tap("make-fixtures");
    expect(await lines(first.map((m) => m.id))).toBe("Sat 26 Dec: 2 matches, 14:00 to 16:00");
    // Each pair has met twice now, home and away.
    const pairs = (await state.ds.query("matches", [])).map((m) => `${String(m.team1_id)}${String(m.team2_id)}`);
    expect(pairs.sort()).toEqual(["AB", "AC", "BA", "BC", "CA", "CB"]);
  });
});

describe("a league that goes on", () => {
  const PAIRS = [["A", "B"], ["C", "D"], ["A", "C"], ["B", "D"], ["A", "D"], ["B", "C"]] as const;
  const over = (winner: string, [day, hour]: [number, number]) => ({ status: "completed", result_type: "win", winning_team_id: winner, actual_end_time: new Date(2026, 11, day, hour, 50).toISOString() });
  /** The sheet of what comes next, opened from the menu. */
  const next = async (row: string) => {
    const page = await open();
    await page.tap("More for this tournament");
    await page.tap(row);
    return page;
  };
  const after = async () => (await made()).filter((m) => m.stage === "knockout").map((m) => `${m.day} ${m.time}`);

  it("plays its semi-finals and the final after its last match, the same day", async () => {
    vi.setSystemTime(new Date(2026, 11, 26, 15, 50));
    // The first in the alphabet wins: the table is A, B, C, D.
    cup(["A", "B", "C", "D"], {}, { matches: PAIRS.map(([home, away], i) => planned(home, away, [26, 10 + i], over(home, [26, 10 + i]))) });
    await recalculateTournamentStandings(state.ds, CUP);
    const page = await next("Final or semi-finals");
    expect(page.sheet()).toContain("Team A v Team B");
    await page.tap("play-on-4");
    expect(page.sheet()).toContain("Team A v Team D");
    expect(page.sheet()).toContain("Sat 26 Dec: 2 matches, 16:00 to 18:00");
    await page.tap("make-round");
    expect(await after()).toEqual(["26 16:00", "26 17:00"]);

    page.close();
    vi.setSystemTime(new Date(2026, 11, 26, 17, 55));
    for (const m of state.ds.all("matches").filter((m) => m.stage === "knockout")) await state.ds.update("matches", m.id, over(String(m.team1_id), [26, 17]));
    const last = await next("Next round");
    // One match: its day and time are asked, and nothing else.
    expect([last.value("First match"), last.value("Starts at"), last.chosen("one")]).toEqual(["2026-12-26", "18:00", []]);
    await last.tap("make-round");
    expect(await after()).toEqual(["26 16:00", "26 17:00", "26 18:00"]);
  });

  it("has its final after the matches that are still to play, when it is made early", async () => {
    vi.setSystemTime(new Date(2026, 11, 26, 11, 55));
    cup(["A", "B", "C"], {}, { matches: [planned("A", "B", [26, 10], over("A", [26, 10])), planned("A", "C", [26, 11], over("A", [26, 11])), planned("B", "C", [26, 12])] });
    await recalculateTournamentStandings(state.ds, CUP);
    const page = await next("Final or semi-finals");
    expect(page.sheet()).toContain("1 match is still to play, so the table can change.");
    await page.tap("make-round");
    expect(await after()).toEqual(["26 13:00"]);

    // Planned again they stay in that order, and the group hears which is the final.
    page.close();
    const times = await open();
    await times.tap("Times");
    await times.tap("Plan them again");
    await times.type("Starts at", "15:00");
    await times.tap("plan-again");
    expect((await made()).slice(-2).map((m) => `${m.time} ${String(m.stage ?? "league")}`)).toEqual(["15:00 league", "16:00 knockout"]);
    await times.tap("share-link");
    expect(heard.shared[0]).toContain("16:00 Final: Team A v Team");
  });

  it("asks whether a match made by hand after it was its final", async () => {
    vi.setSystemTime(new Date(2026, 11, 26, 15, 50));
    const played = (home: string, away: string, hour: number, more = {}) => planned(home, away, [26, hour], { ...over(home, [26, hour]), ...more });
    cup(["A", "B", "C"], {}, { matches: [played("A", "B", 10), played("A", "C", 11), played("B", "C", 12), played("B", "A", 14, { created_at: "2026-12-26T07:00:00.000Z" })] });
    await recalculateTournamentStandings(state.ds, CUP);
    const points = () => Object.fromEntries(state.ds.all("tournament_standings").map((r) => [r.team_id, r.points]));
    expect(points()).toEqual({ A: 4, B: 4, C: 0 });
    const page = await next("Final or semi-finals");
    expect(page.sheet()).toContain("This is the final Team B v Team A. Leave it out of the table");
    await page.tap("mark-final");
    expect(heard.toasts).toEqual(["The table leaves the final out"]);
    expect(page.sheet()).toBeNull();
    expect(points()).toEqual({ A: 4, B: 2, C: 0 });
    // It was: nothing is left to ask.
    page.close();
    expect((await open()).all()).not.toContain("The league is over");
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

  it("offers no match of 0 minutes when the line went before a number was typed", async () => {
    cup(["A", "B", "C", "D", "E", "F", "G", "H"], { tournament_format: "mixed" });
    const page = await open();
    await page.tap("Make the first round");
    await page.tap("tile-0");
    const gone = vi.spyOn(state.ds, "getById").mockRejectedValue(new Error("no line"));
    await page.tap("tile-4");
    expect(page.has("make-round")).toBe(false);
    gone.mockRestore();
    await page.tap("Try again");
    expect(page.chosen("tile")).toEqual(["4", "Other"]);
    expect(page.sheet()).not.toMatch(/\D0 min/);
  });

  it("goes on with its semi-finals the same day, one after the other", async () => {
    vi.setSystemTime(new Date(2026, 11, 26, 11, 50));
    const won = (group_name: string, home: string) => ({ stage: "group", round: 1, group_name, status: "completed", result_type: "win", winning_team_id: home });
    cup(["A", "B", "C", "D"], { tournament_format: "mixed" }, { matches: [planned("A", "C", [26, 10], won("A", "A")), planned("B", "D", [26, 11], won("B", "B"))] });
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
