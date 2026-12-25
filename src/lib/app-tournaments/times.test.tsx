// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { timeOfDay } from "~/lib/dates";
import { cup, heard, open, planned, state } from "./__fixtures__/cup-page";

/** The times of a tournament's matches, moved on the phone of its organiser. */

/** What stands on the server: "CD 11:15". */
const times = async () =>
  Object.fromEntries((await state.ds.query("matches", [])).map((m) => [m.id, `${new Date(String(m.scheduled_at)).getDate()} ${timeOfDay(String(m.scheduled_at))} ${m.venue as string}`]));
const now = (day: number, hour: number, minute = 0) => vi.setSystemTime(new Date(2026, 11, day, hour, minute));

/** Four teams on one morning, a match every 45 minutes: the first is on, and it is late. */
const MORNING = [
  planned("A", "B", [26, 10], { status: "live" }), planned("C", "D", [26, 10, 45]), planned("A", "C", [26, 11, 30]),
  planned("B", "D", [26, 12, 15]), planned("A", "D", [26, 13]), planned("B", "C", [26, 13, 45]),
];
const morning = (more: object[] = []) => cup(["A", "B", "C", "D"], { overs_per_innings: 5 }, { matches: structuredClone([...MORNING, ...more]) as never });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  now(26, 11, 5);
  morning();
});

describe("later", () => {
  async function later() {
    const page = await open();
    await page.tap("Times");
    await page.tap("Later");
    return page;
  }

  it("moves the rest of the day with one tap, a look and one more", async () => {
    const page = await later();
    // Nothing is chosen: nothing can be sent.
    expect(page.enabled("move-times")).toBe(false);
    await page.tap("tile-30");
    expect(page.sheet()).toContain("Team C v Team D 11:15, was 10:45");
    expect(page.sheet()).toContain("Move 5 matches 30 minutes later");
    await page.twice("move-times");
    expect(heard.toasts).toEqual(["5 matches moved"]);
    expect(await times()).toEqual({
      AB: "26 10:00 Mill Lane", CD: "26 11:15 Mill Lane", AC: "26 12:00 Mill Lane", BD: "26 12:45 Mill Lane", AD: "26 13:30 Mill Lane", BC: "26 14:15 Mill Lane",
    });
  });

  it("moves only from one match on, earlier too", async () => {
    const page = await later();
    await page.tap("tile-15");
    await page.tap("from-AD");
    expect(page.chosen("from")).toEqual(["Team A v Team D 13:15, was 13:00 ", "Team B v Team C 14:00, was 13:45 "]);
    expect(page.sheet()).toContain("Team B v Team D 12:15 ");
    await page.tap("one-earlier");
    expect(page.sheet()).toContain("Move 2 matches 15 minutes earlier");
    await page.tap("move-times");
    expect(await times()).toMatchObject({ BD: "26 12:15 Mill Lane", AD: "26 12:45 Mill Lane", BC: "26 13:30 Mill Lane" });
  });

  it("takes another number, and an hour by its name", async () => {
    const page = await later();
    await page.tap("tile-60");
    expect(page.sheet()).toContain("Move 5 matches 1 hour later");
    await page.tap("tile-0");
    expect(page.enabled("move-times")).toBe(false);
    await page.type("later-minutes", "20");
    expect(page.sheet()).toContain("Move 5 matches 20 minutes later");
  });

  it("opens with the day that is on, and moves another one when asked", async () => {
    morning([planned("A", "E", [19, 10]), planned("B", "E", [27, 10]), planned("C", "E", [27, 11])]);
    const page = await later();
    expect(page.chosen("tab")).toEqual(["Sat 26 Dec"]);
    await page.tap("tab-Sun 27 Dec");
    await page.tap("tile-60");
    expect(page.sheet()).toContain("Move 2 matches 1 hour later");
    await page.tap("move-times");
    expect(await times()).toMatchObject({ AE: "19 10:00 Mill Lane", CD: "26 10:45 Mill Lane", BE: "27 11:00 Mill Lane", CE: "27 12:00 Mill Lane" });
  });

  it("leaves a match alone that has begun meanwhile, and keeps what was chosen when it does not go", async () => {
    const page = await later();
    await page.tap("tile-30");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const line = vi.spyOn(state.ds, "getById").mockRejectedValue(new Error("unavailable"));
    await page.tap("move-times");
    expect(heard.toasts).toHaveLength(1);
    expect(page.sheet()).toContain("Move 5 matches 30 minutes later");
    line.mockRestore();
    await state.ds.update("matches", "CD", { status: "live" });
    await page.tap("move-times");
    expect(heard.toasts.at(-1)).toBe("4 matches moved");
    expect(await times()).toMatchObject({ CD: "26 10:45 Mill Lane", AC: "26 12:00 Mill Lane" });
  });
});

describe("plan them again", () => {
  async function again() {
    const page = await open();
    await page.tap("Times");
    await page.tap("Plan them again");
    return page;
  }

  it("asks what is asked for new matches, with the timetable there is filled in", async () => {
    const page = await again();
    expect([page.value("First match"), page.value("Starts at"), page.chosen("one"), page.chosen("tile")]).toEqual(["2026-12-26", "11:15", ["One day"], ["45 min"]]);
    expect(page.sheet()).toContain("Sat 26 Dec: 5 matches, 11:15 to 15:00");
    await page.tap("Pitches more");
    expect(page.sheet()).toContain("Sat 26 Dec: 5 matches, 11:15 to 13:30");
    await page.twice("plan-again");
    expect(heard.toasts).toEqual(["5 matches moved"]);
    const after = await times();
    // The one that is on stays; the others are on two pitches, and nobody plays two at once.
    expect(after.AB).toBe("26 10:00 Mill Lane");
    const slots = Object.entries(after).filter(([id]) => id !== "AB").map(([id, at]) => [String(at).slice(3, 8), id] as const);
    expect(slots.map(([time]) => time).sort()).toEqual(["11:15", "11:15", "12:00", "12:00", "12:45"]);
    for (const time of ["11:15", "12:00"]) expect(new Set(slots.filter(([t]) => t === time).flatMap(([, id]) => [...id])).size).toBe(4);
    expect(Object.values(after).filter((at) => /pitch [12]$/.test(at))).toHaveLength(5);
  });

  it("makes one day of a cup that had a round a day, all at the same minute", async () => {
    now(25, 18);
    cup(["A", "B", "C", "D"], {}, { matches: [planned("A", "B", [26, 10]), planned("C", "D", [26, 10]), planned("A", "C", [27, 10]), planned("B", "D", [27, 10]), planned("A", "D", [28, 10]), planned("B", "C", [28, 10])] });
    const page = await again();
    expect(page.chosen("one")).toEqual(["One day"]);
    expect(page.sheet()).toContain("Sat 26 Dec: 6 matches, 10:00 to 16:00");
    await page.tap("plan-again");
    expect(Object.values(await times()).sort()).toEqual([10, 11, 12, 13, 14, 15].map((hour) => `26 ${hour}:00 Mill Lane`));
  });
});

it("is there for the organiser, as long as something is still to be played", async () => {
  state.organiser = false;
  expect((await open()).has("Times")).toBe(false);
  cup(["A", "B"], {}, { matches: [planned("A", "B", [26, 10], { status: "completed", result_type: "win", winning_team_id: "A" })] });
  expect((await open()).has("Times")).toBe(false);
  cup(["A", "B"], { status: "completed" }, { matches: [planned("A", "B", [26, 12])] });
  expect((await open()).has("Times")).toBe(false);
});
