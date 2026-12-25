import { describe, expect, it } from "vitest";
import {
  dayLines,
  daysOfPlay,
  mostInARound,
  onPitch,
  pitchOf,
  timetable,
  usualMinutes,
  type MatchToPlan,
  type TimetablePlan,
} from "./timetable";
import { leagueToPlan } from "./timetable-page";
import { generateRoundRobinFixtures, missingFixtures } from "./tournament-scheduler";

/** Saturday, ten in the morning, by the clock of whoever looks. */
const SATURDAY = new Date(2026, 11, 26, 10);
const NOW = new Date(2026, 11, 25, 18);

/** Every pair of so many teams once, as a league's matches come: "A", "B", ... */
const league = (teams: number): MatchToPlan[] =>
  generateRoundRobinFixtures("ABCDEFGHIJKLMNOPQRST".slice(0, teams).split("")).map(
    (f) => ({ teams: [f.homeTeamId, f.awayTeamId], round: f.round }),
  );

const oneDay = (over: Partial<TimetablePlan> = {}): TimetablePlan => ({
  every: "once",
  minutes: 45,
  pitches: 1,
  ...over,
});

/** The timetable as somebody reads it: each time once, with who plays then. */
function read(
  matches: MatchToPlan[],
  plan: TimetablePlan,
  first: Date = SATURDAY,
) {
  const turns = new Map<number, string[]>();
  timetable(matches, first, plan).forEach((time, i) => {
    const at = Date.parse(time.scheduled_at);
    turns.set(at, [...(turns.get(at) ?? []), ...matches[i]!.teams]);
  });
  return [...turns].sort(([a], [b]) => a - b).map(([at, on]) => ({ at, on }));
}

/** How often each team plays again at once, without a match's rest. */
function atOnce(matches: MatchToPlan[], plan: TimetablePlan) {
  const turns = read(matches, plan);
  const often = new Map(turns.flatMap((t) => t.on).map((team) => [team, 0]));
  turns.forEach(({ at, on }, i) => {
    const next = turns[i + 1];
    if (next?.at !== at + plan.minutes * 60_000) return;
    for (const team of on.filter((t) => next.on.includes(t)))
      often.set(team, often.get(team)! + 1);
  });
  return [...often.values()];
}

describe("timetable", () => {
  it("puts the matches of one day after each other on one pitch", () => {
    const times = timetable(league(4), SATURDAY, oneDay());
    expect(times.map((t) => t.scheduled_at).sort()).toEqual(
      [0, 45, 90, 135, 180, 225].map((minutes) =>
        new Date(SATURDAY.getTime() + minutes * 60_000).toISOString(),
      ),
    );
    expect(times.every((t) => t.pitch === null)).toBe(true);
  });

  it("answers in the order it was asked, each match once", () => {
    const matches = league(6);
    const times = timetable(matches, SATURDAY, oneDay({ pitches: 2 }));
    expect(times).toHaveLength(matches.length);
    const places = times.map((t) => `${t.scheduled_at} ${t.pitch}`);
    expect(new Set(places).size).toBe(matches.length);
  });

  it.each([5, 6, 7, 8, 9, 10])(
    "with %i teams on one pitch nobody plays twice in a row, and the rounds stay in their order",
    (teams) => {
      const matches = league(teams);
      expect(Math.max(...atOnce(matches, oneDay()))).toBe(0);
      const times = timetable(matches, SATURDAY, oneDay());
      const rounds = matches
        .map((m, i) => ({ round: m.round, at: times[i]!.scheduled_at }))
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((m) => m.round);
      expect(rounds).toEqual([...rounds].sort((a, b) => a - b));
    },
  );

  it("shares it out where it cannot be helped", () => {
    // Four teams on one pitch: two of them, once each.
    expect(atOnce(league(4), oneDay()).sort()).toEqual([0, 0, 1, 1]);
    // Six teams on two pitches: everybody twice, and nobody three in a row.
    const six = league(6);
    expect(atOnce(six, oneDay({ pitches: 2 }))).toEqual([2, 2, 2, 2, 2, 2]);
    const turns = read(six, oneDay({ pitches: 2 }));
    turns.slice(2).forEach(({ on }, i) => {
      const before = [turns[i]!.on, turns[i + 1]!.on];
      expect(on.filter((t) => before.every((b) => b.includes(t)))).toEqual([]);
    });
  });

  it.each([
    [3, 2],
    [4, 2],
    [5, 3],
    [6, 2],
    [7, 3],
    [8, 4],
    [10, 4],
  ])("%i teams on %i pitches: nobody in two places at once", (teams, pitches) => {
    const matches = league(teams);
    const turns = read(matches, oneDay({ pitches }));
    for (const { on } of turns) expect(new Set(on).size).toBe(on.length);
    // No pitch stands empty for the sake of a rest.
    const most = Math.min(pitches, Math.floor(teams / 2));
    expect(turns).toHaveLength(Math.ceil(matches.length / most));
  });

  it.each([3, 4, 5, 6, 7, 8])(
    "with %i teams that meet twice, the second time comes after the first",
    (teams) => {
      const matches = leagueToPlan(missingFixtures("ABCDEFGH".slice(0, teams).split(""), [], 2));
      expect(matches).toHaveLength(teams * (teams - 1));
      for (const plan of [oneDay(), oneDay({ pitches: 3 }), oneDay({ every: "day", pitches: 2, perDay: 5 })]) {
        for (const { on } of read(matches, plan)) expect(new Set(on).size).toBe(on.length);
        const at = timetable(matches, SATURDAY, plan).map((t) => t.scheduled_at);
        matches.forEach(({ teams: [home, away], round }, first) => {
          const second = matches.findIndex((m) => m.teams[0] === away && m.teams[1] === home);
          if (matches[second]!.round > round) expect(at[second]! > at[first]!).toBe(true);
        });
      }
    },
  );

  it("says which pitch, from the first on, where there is more than one", () => {
    const times = timetable(league(4), SATURDAY, oneDay({ pitches: 2 }));
    expect(times.map((t) => t.pitch).sort()).toEqual([1, 1, 1, 2, 2, 2]);
  });

  it("plays a round a day, or a week, from the same time each", () => {
    for (const [every, days] of [["day", 1], ["week", 7]] as const) {
      const matches = league(4);
      const turns = read(matches, oneDay({ every, perDay: 2 }));
      expect(turns.map((t) => t.at)).toEqual(
        [0, 1, 2].flatMap((round) =>
          [0, 45].map((minutes) =>
            SATURDAY.getTime() + (round * days * 24 * 60 + minutes) * 60_000,
          ),
        ),
      );
      // Everybody once each time.
      for (const i of [0, 2, 4])
        expect([...turns[i]!.on, ...turns[i + 1]!.on].sort()).toEqual(["A", "B", "C", "D"]);
    }
  });

  it("begins at the same hour by the clock of whoever asks, also when summer time begins or ends", () => {
    const three = (first: string, plan: Partial<TimetablePlan>) =>
      timetable(league(3), first, oneDay({ every: "week", ...plan })).map((t) => t.scheduled_at.slice(0, 16));
    // Ten in the morning in London and in Sydney, half past eleven at night, and a day each.
    expect(three("2026-10-18T09:00:00.000Z", { zone: "Europe/London" })).toEqual(["2026-10-18T09:00", "2026-10-25T10:00", "2026-11-01T10:00"]);
    expect(three("2026-09-27T00:00:00.000Z", { zone: "Australia/Sydney" })).toEqual(["2026-09-27T00:00", "2026-10-03T23:00", "2026-10-10T23:00"]);
    expect(three("2027-03-20T23:30:00.000Z", { zone: "Europe/London" })).toEqual(["2027-03-20T23:30", "2027-03-27T23:30", "2027-04-03T22:30"]);
    expect(three("2026-10-24T09:00:00.000Z", { zone: "Europe/London", every: "day" })).toEqual(["2026-10-24T09:00", "2026-10-25T10:00", "2026-10-26T10:00"]);
    // Where there is none, or nobody knows the place: 24 hours each.
    for (const zone of ["Asia/Kolkata", "Nowhere/Else", undefined])
      expect(three("2026-10-18T04:30:00.000Z", { zone })).toEqual(["2026-10-18T04:30", "2026-10-25T04:30", "2026-11-01T04:30"]);
  });

  it("plays as many a day as there are pitches when nobody says how many", () => {
    const semis: MatchToPlan[] = [
      { teams: ["A", "D"], round: 1 },
      { teams: ["B", "C"], round: 1 },
    ];
    const [one, two] = timetable(semis, SATURDAY, oneDay({ every: "day" }));
    expect(Date.parse(two!.scheduled_at) - Date.parse(one!.scheduled_at)).toBe(
      24 * 60 * 60_000,
    );
  });

  it("begins no day before the one before is over", () => {
    const matches = league(6);
    const turns = read(matches, oneDay({ every: "day", perDay: 9, minutes: 240 }));
    turns.slice(1).forEach(({ at }, i) => {
      expect(at - turns[i]!.at).toBeGreaterThanOrEqual(240 * 60_000);
    });
  });

  it("keeps a final after its semi-finals, whatever the pitches", () => {
    const matches: MatchToPlan[] = [
      { teams: ["A", "B"], round: 1, stage: 2 },
      { teams: ["A", "C"], round: 1, stage: 1 },
      { teams: ["B", "D"], round: 1, stage: 1 },
      { teams: ["E", "F"], round: 3 },
    ];
    const at = timetable(matches, SATURDAY, oneDay({ pitches: 3 })).map((t) =>
      Date.parse(t.scheduled_at),
    );
    expect(at).toEqual([at[3]! + 90 * 60_000, at[3]! + 45 * 60_000, at[3]! + 45 * 60_000, SATURDAY.getTime()]);
  });

  it("is the same every time, and has nothing to say of no matches", () => {
    const matches = league(8);
    const plan = oneDay({ pitches: 2 });
    expect(timetable(matches, SATURDAY, plan)).toEqual(
      timetable(matches, SATURDAY.toISOString(), plan),
    );
    expect(timetable([], SATURDAY, plan)).toEqual([]);
  });

  it("goes through all of a season's matches", () => {
    const matches = league(20);
    const perDay = mostInARound(matches);
    expect(perDay).toBe(10);
    const turns = read(matches, oneDay({ every: "week", perDay, pitches: 2 }));
    expect(turns).toHaveLength(19 * 5);
  });
});

describe("usualMinutes", () => {
  it("goes by the overs, to a quarter of an hour, as cups here were played", () => {
    const by = [2, 5, 6, 8, 10, 20, 50].map((overs) => [overs, usualMinutes(overs)]);
    expect(by).toEqual([[2, 15], [5, 45], [6, 60], [8, 75], [10, 90], [20, 195], [50, 480]]);
  });
  it("takes a day for a match without a limit", () => {
    expect(usualMinutes(null)).toBe(480);
  });
});

describe("days of play", () => {
  const at = (day: number, hour: number, minute = 0) => ({
    scheduled_at: new Date(2026, 11, day, hour, minute).toISOString(),
  });

  it("goes on past midnight as long as they play", () => {
    const night = timetable(league(5).slice(0, 9), new Date(2026, 11, 26, 21), oneDay());
    expect(dayLines(night, 45, NOW)).toEqual(["Sat 26 Dec: 9 matches, 21:00 to 03:45"]);
  });

  it("says on which day it ends when that is a whole day later or more", () => {
    // Eight teams on one pitch: 28 matches do not go into a Saturday.
    const line = (minutes: number) => dayLines(timetable(league(8), SATURDAY, oneDay({ minutes })), minutes, NOW);
    expect(line(75)).toEqual(["Sat 26 Dec: 28 matches, 10:00 to 21:00 on Sun 27 Dec"]);
    expect(line(45)).toEqual(["Sat 26 Dec: 28 matches, 10:00 to 07:00"]);
  });

  it("begins anew the next morning, or after the night on the same date", () => {
    const days = daysOfPlay([at(26, 22), at(27, 14), at(27, 0, 30), at(28, 9), at(28, 20)]);
    expect(days.map((d) => d.length)).toEqual([2, 1, 2]);
  });

  it("leaves out what has no time", () => {
    expect(daysOfPlay([{ scheduled_at: null }, at(26, 10)])).toEqual([[at(26, 10)]]);
  });

  it("says a line a day", () => {
    const plan = oneDay({ every: "day", perDay: 2, minutes: 60 });
    expect(dayLines(timetable(league(4), SATURDAY, plan), 60, NOW)).toEqual([
      "Sat 26 Dec: 2 matches, 10:00 to 12:00",
      "Sun 27 Dec: 2 matches, 10:00 to 12:00",
      "Mon 28 Dec: 2 matches, 10:00 to 12:00",
    ]);
    expect(dayLines([at(26, 10)], 90, NOW)).toEqual(["Sat 26 Dec: 1 match, 10:00 to 11:30"]);
  });

  it("names the first few days of a season, and the last", () => {
    const plan = oneDay({ every: "week", perDay: 4 });
    expect(dayLines(timetable(league(8), SATURDAY, plan), 45, NOW)).toEqual([
      "Sat 26 Dec: 4 matches, 10:00 to 13:00",
      "Sat 2 Jan 2027: 4 matches, 10:00 to 13:00",
      "Sat 9 Jan 2027: 4 matches, 10:00 to 13:00",
      "Then 4 more days, the last on Sat 6 Feb 2027",
    ]);
  });
});

describe("the pitch in a ground", () => {
  it("stands behind the ground, or alone", () => {
    expect(onPitch("Mill Lane", 2)).toBe("Mill Lane, pitch 2");
    expect(onPitch(null, 2)).toBe("Pitch 2");
    expect(onPitch("Mill Lane, pitch 1", 3)).toBe("Mill Lane, pitch 3");
    expect(onPitch("Pitch 1", 3)).toBe("Pitch 3");
  });
  it("can be taken off again", () => {
    expect(onPitch("Mill Lane, pitch 2", null)).toBe("Mill Lane");
    expect(onPitch("Pitch 2", null)).toBeNull();
    expect(onPitch("High Pitch 7s Ground", null)).toBe("High Pitch 7s Ground");
  });
  it("is read from it", () => {
    expect([pitchOf("Mill Lane, pitch 2"), pitchOf("Pitch 12"), pitchOf("Mill Lane"), pitchOf(null)]).toEqual([2, 12, null, null]);
  });
});
