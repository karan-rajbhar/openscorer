import { describe, expect, it } from "vitest";
import { toLocalDateTimeInput } from "./local-datetime";
import type { MatchToPlan } from "./timetable";
import {
  comesTo,
  lasts,
  minuteChoices,
  nextStart,
  toSend,
  usualWhen,
} from "./timetable-page";
import { generateRoundRobinFixtures } from "./tournament-scheduler";

/** Friday evening before the cup. */
const NOW = new Date(2026, 11, 25, 18);
const at = (day: number, hour: number, minute = 0) => ({
  scheduled_at: new Date(2026, 11, day, hour, minute).toISOString(),
});
const league = (teams: number): MatchToPlan[] =>
  generateRoundRobinFixtures("ABCDEFGHIJ".slice(0, teams).split("")).map((f) => ({
    teams: [f.homeTeamId, f.awayTeamId],
    round: f.round,
  }));

describe("nextStart", () => {
  const cup = { start: "2026-12-26", end: "2026-12-26" };

  it("begins on the first day at ten, or at once where that is today", () => {
    expect(nextStart(cup, [], 60, NOW)).toEqual({ day: "2026-12-26", time: "10:00" });
    expect(nextStart({}, [], 60, NOW)).toEqual({ day: "2026-12-26", time: "10:00" });
    expect(nextStart({}, [], 60, new Date(2026, 11, 25, 8))).toEqual({ day: "2026-12-25", time: "10:00" });
    // Made as the teams stand at the ground.
    expect(nextStart(cup, [], 60, new Date(2026, 11, 26, 10, 31))).toEqual({ day: "2026-12-26", time: "10:45" });
    // Never in the past.
    expect(nextStart(cup, [], 60, new Date(2027, 0, 3, 14))).toEqual({ day: "2027-01-04", time: "10:00" });
  });

  it("goes on the next day, at the hour the last one began", () => {
    const made = [at(26, 9, 30), at(26, 10, 30), at(27, 9, 30), at(27, 10, 30)];
    const weekend = { start: "2026-12-26", end: "2026-12-30" };
    expect(nextStart(weekend, made, 60, new Date(2026, 11, 27, 12))).toEqual({ day: "2026-12-28", time: "09:30" });
    // The round before was played a while ago.
    expect(nextStart(weekend, made, 60, new Date(2026, 11, 29, 12))).toEqual({ day: "2026-12-30", time: "09:30" });
  });

  it("goes on the same day in a cup of one day, once the last match can be over", () => {
    const made = [at(26, 10), at(26, 10, 45), at(26, 11, 30)];
    expect(nextStart(cup, made, 45, new Date(2026, 11, 26, 12, 2))).toEqual({ day: "2026-12-26", time: "12:15" });
    // They run late: from now on, to the quarter of an hour.
    expect(nextStart(cup, made, 45, new Date(2026, 11, 26, 12, 47))).toEqual({ day: "2026-12-26", time: "13:00" });
    // Nobody gave it a last day, but they are played one after the other.
    expect(nextStart({ start: "2026-12-26" }, made, 45, new Date(2026, 11, 26, 12, 2))).toEqual({ day: "2026-12-26", time: "12:15" });
    // The final under lights, if the cup has only this day; else tomorrow.
    const evening = new Date(2026, 11, 26, 19, 5);
    expect(nextStart(cup, made, 45, evening)).toEqual({ day: "2026-12-26", time: "19:15" });
    expect(nextStart({ start: "2026-12-26" }, made, 45, evening)).toEqual({ day: "2026-12-27", time: "10:00" });
    // All at the same minute: a round a day, as it was made before.
    expect(nextStart({}, [at(26, 10), at(26, 10)], 45, new Date(2026, 11, 26, 13))).toEqual({ day: "2026-12-27", time: "10:00" });
  });

  it("goes on after midnight in the same night, and not the day after", () => {
    const night = [at(26, 21), at(26, 22), at(26, 23)];
    expect(nextStart(cup, night, 60, new Date(2026, 11, 26, 23, 50))).toEqual({ day: "2026-12-27", time: "00:00" });
    expect(nextStart(cup, night, 60, new Date(2026, 11, 27, 18))).toEqual({ day: "2026-12-27", time: "21:00" });
  });
});

describe("usualWhen", () => {
  const start = "2026-12-26";
  const filled = (teams: number, overs: number | null, end?: string, part?: "groups" | "knockout") => {
    const { every, minutes, pitches, perDay } = usualWhen(league(teams), { overs, start, end, made: [] }, part, NOW);
    return [every, minutes, pitches, perDay];
  };

  it("plays a cup of one day on that day, however long it takes", () => {
    expect(filled(4, 6, "2026-12-26")).toEqual(["once", 60, 1, 2]);
    expect(filled(6, 10, "2026-12-26")).toEqual(["once", 90, 1, 3]);
  });

  it("without a last day goes by whether it fits into one", () => {
    expect(filled(4, 6)).toEqual(["once", 60, 1, 2]);
    expect(filled(5, 5)).toEqual(["once", 45, 1, 2]);
    expect(filled(4, 20)).toEqual(["day", 195, 1, 2]);
    expect(filled(3, null)).toEqual(["day", 480, 1, 1]);
  });

  it("plays a round a day, more where the days would not do, and a round a week in a season", () => {
    expect(filled(4, 6, "2026-12-30")).toEqual(["day", 60, 1, 2]);
    expect(filled(6, 6, "2026-12-27")).toEqual(["day", 60, 1, 8]);
    expect(filled(4, 20, "2027-01-24")).toEqual(["week", 195, 1, 2]);
    // Its last day is over: then that says nothing.
    expect(filled(4, 6, "2026-12-01")).toEqual(["once", 60, 1, 2]);
  });

  it("leaves the last day of a cup to the knockout after its groups", () => {
    expect(filled(4, 6, "2026-12-27", "groups")).toEqual(["once", 60, 1, 2]);
    expect(filled(4, 6, "2026-12-28", "groups")).toEqual(["day", 60, 1, 3]);
  });

  it("plays a round of the knockout on one day, whatever the cup's own days", () => {
    const semis: MatchToPlan[] = [{ teams: ["A", "D"], round: 2 }, { teams: ["B", "C"], round: 2 }];
    const when = usualWhen(semis, { overs: 6, start, end: "2027-03-28", made: [at(26, 10)] }, "knockout", NOW);
    expect(when).toEqual({ day: "2026-12-27", time: "10:00", every: "once", minutes: 60, pitches: 1, perDay: 0 });
  });
});

describe("what is sent, and what it comes to", () => {
  const when = { day: "2026-12-26", time: "10:00", every: "once", minutes: 45, pitches: 1, perDay: 2 } as const;

  it("says a line a day", () => {
    expect(comesTo(league(4), when, NOW)).toEqual(["Sat 26 Dec: 6 matches, 10:00 to 14:30"]);
    expect(comesTo(league(4), { ...when, every: "day" }, NOW)).toHaveLength(3);
  });

  it("says nothing while something is missing", () => {
    expect(comesTo(league(4), { ...when, minutes: 0 }, NOW)).toEqual([]);
    expect(comesTo(league(4), { ...when, day: "" }, NOW)).toEqual([]);
    expect(comesTo([], when, NOW)).toEqual([]);
  });

  it("sends how many a day only where that was asked", () => {
    const at = new Date(2026, 11, 26, 10).toISOString();
    expect(toSend(when)).toEqual({ at, plan: { every: "once", minutes: 45, pitches: 1 } });
    // And by whose clock its days go, as they are not all of 24 hours.
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(toSend({ ...when, every: "week" })).toEqual({ at, plan: { every: "week", minutes: 45, pitches: 1, perDay: 2, zone } });
    expect(toSend({ ...when, every: "day", perDay: 0 })).toEqual({ at, plan: { every: "day", minutes: 45, pitches: 1, zone } });
  });

  it("says what is missing", () => {
    for (const minutes of [0, 4, 601]) expect(toSend({ ...when, minutes })).toEqual({ missing: "Type 5 to 600 minutes" });
    expect(toSend({ ...when, time: "" })).toEqual({ missing: "Pick the first match's day and time" });
  });
});

describe("how long a match takes, in words", () => {
  it("offers what is usual for the overs too", () => {
    expect(minuteChoices(60)).toEqual([30, 45, 60, 90]);
    expect(minuteChoices(75)).toEqual([30, 45, 60, 75, 90]);
    expect(minuteChoices(195)).toEqual([30, 45, 60, 90, 195]);
    // A number that is still being typed is none.
    for (const typed of [0, 4, 999]) expect(minuteChoices(typed)).toEqual([30, 45, 60, 90]);
  });
  it("is in minutes as long as those are easily read", () => {
    expect([30, 90, 120, 195, 480].map(lasts)).toEqual(["30 min", "90 min", "2 hours", "3 h 15", "8 hours"]);
  });
});

it("gives a time that the fields can hold", () => {
  const { day, time } = nextStart({}, [at(26, 9, 5), at(26, 9, 50)], 40, new Date(2026, 11, 26, 10, 31));
  expect(toLocalDateTimeInput(new Date(`${day}T${time}`).toISOString())).toBe(`${day}T${time}`);
  expect(time).toBe("10:45");
});
