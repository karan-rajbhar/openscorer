import { describe, expect, it } from "vitest";
import {
  againMoves,
  dayInFront,
  daysToCome,
  inWords,
  laterMoves,
  movedTo,
  presentWhen,
  timesOf,
  timesText,
  type PlannedMatch,
} from "./timetable-moves";

const NOW = new Date(2026, 11, 26, 11, 5);
const iso = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

/** "AB" plays then: A against B. */
const match = (id: string, scheduled_at: string, more: Partial<PlannedMatch> = {}): PlannedMatch => ({
  id, scheduled_at, status: "scheduled", venue: "Mill Lane", title: `${id[0]} vs ${id[1]}`,
  team1_id: id[0]!, team2_id: id[1]!, team1: { name: `Team ${id[0]}` }, team2: { name: `Team ${id[1]}` }, ...more,
});
/** Four teams on one morning, a match every 45 minutes; the first is on. */
const MORNING = [
  match("AB", iso(26, 10), { status: "live" }), match("CD", iso(26, 10, 45)), match("AC", iso(26, 11, 30)),
  match("BD", iso(26, 12, 15)), match("AD", iso(26, 13)), match("BC", iso(26, 13, 45)),
];
const CUP = { start: "2026-12-26", end: "2026-12-26", overs: 5 };
const at = (moves: { id: string; at: string }[]) => moves.map((m) => `${m.id} ${new Date(m.at).toTimeString().slice(0, 5)}`);

describe("the matches to come, by day", () => {
  it("are those that have not begun, on each day by their time and then their pitch", () => {
    const days = daysToCome([
      match("EF", iso(27, 10)), match("GH", iso(26, 12), { venue: "Mill Lane, pitch 2" }), match("CD", iso(26, 12), { venue: "Mill Lane, pitch 1" }),
      match("AB", iso(26, 10), { status: "completed" }), match("AC", iso(26, 11)), match("AD", iso(26, 9), { status: "abandoned" }),
    ]);
    expect(days.map((day) => day.map((m) => m.id))).toEqual([["AC", "CD", "GH"], ["EF"]]);
  });

  it("open with the one that is on, or comes next", () => {
    const days = daysToCome([match("AB", iso(19, 10)), match("CD", iso(26, 10, 30)), match("AC", iso(27, 10))]);
    expect(dayInFront(days, NOW)).toBe(1);
    // A night that runs late: past midnight it is still that one.
    const night = daysToCome([match("AB", iso(25, 23, 15)), match("CD", iso(26, 21))]);
    expect(dayInFront(night, new Date(2026, 11, 26, 0, 10))).toBe(0);
    expect(dayInFront(night, new Date(2026, 11, 26, 14))).toBe(1);
    // All of them should have been played by now.
    expect(dayInFront(days, new Date(2027, 0, 9))).toBe(2);
  });
});

describe("later", () => {
  const [day] = daysToCome(MORNING);

  it("moves all of the day that have not begun, or those from one on", () => {
    expect(at(laterMoves(day!, 30))).toEqual(["CD 11:15", "AC 12:00", "BD 12:45", "AD 13:30", "BC 14:15"]);
    expect(at(laterMoves(day!, 60, day![3]))).toEqual(["AD 14:00", "BC 14:45"]);
    // The same amount earlier.
    expect(at(laterMoves(day!, -15, day![4]))).toEqual(["BC 13:30"]);
  });

  it("takes both that begin together, whichever of the two was chosen", () => {
    const pair = [match("AB", iso(26, 12), { venue: "Pitch 1" }), match("CD", iso(26, 12), { venue: "Pitch 2" }), match("AC", iso(26, 11))];
    const [two] = daysToCome(pair);
    expect(at(laterMoves(two!, 15, two!.find((m) => m.id === "CD")))).toEqual(["AB 12:15", "CD 12:15"]);
  });

  it("is said in words", () => {
    expect([1, 15, 60, 90, 120].map(inWords)).toEqual(["1 minute", "15 minutes", "1 hour", "90 minutes", "2 hours"]);
  });

  it("says nothing of the pitch: the ground stays as it is", () => {
    expect(laterMoves(day!, 30)[0]).toEqual({ id: "CD", at: iso(26, 11, 15) });
  });
});

describe("planned again", () => {
  const left = daysToCome(MORNING).flat();

  it("fills in what the timetable is now, from the next quarter of an hour", () => {
    // 10:45 has passed: the first can begin at 11:15.
    expect(presentWhen(left, CUP, NOW)).toEqual({ day: "2026-12-26", time: "11:15", every: "once", minutes: 45, pitches: 1, perDay: 2 });
    // The day before it begins where it did.
    expect(presentWhen(left, CUP, new Date(2026, 11, 25))).toMatchObject({ day: "2026-12-26", time: "10:45" });
  });

  it("knows a timetable on two pitches, over days or weeks, with a break in it", () => {
    const pairs = (day: number) => [[10], [11], [13]].flatMap(([hour]) => ["1", "2"].map((p) => match(`${day}${hour!}${p}`, iso(day, hour!), { venue: `Mill Lane, pitch ${p}` })));
    expect(presentWhen([...pairs(27), ...pairs(28)], CUP, NOW)).toMatchObject({ every: "day", minutes: 60, pitches: 2, perDay: 6 });
    expect(presentWhen([...pairs(20), ...pairs(27)], CUP, new Date(2026, 11, 1))).toMatchObject({ every: "week", perDay: 6 });
  });

  it("takes a match that names no pitch for one on those there are", () => {
    // A final made after the others were given theirs.
    const left = [match("AB", iso(26, 10), { venue: "Pitch 1" }), match("CD", iso(26, 10), { venue: "Pitch 2" }), match("AC", iso(26, 11), { venue: "Pitch 1" }), match("BD", iso(26, 12))];
    expect(presentWhen(left, CUP, NOW).pitches).toBe(2);
    expect(presentWhen(left.slice(2), CUP, NOW).pitches).toBe(1);
  });

  it("fills in one that can be played where there is none: all of a round at the same minute", () => {
    const old = [match("AB", iso(26, 10)), match("CD", iso(26, 10)), match("AC", iso(27, 10)), match("BD", iso(27, 10)), match("AD", iso(28, 10)), match("BC", iso(28, 10))];
    const when = presentWhen(old, CUP, new Date(2026, 11, 25));
    expect(when).toMatchObject({ day: "2026-12-26", time: "10:00", every: "once", minutes: 45, pitches: 1 });
  });

  it("keeps who plays whom, and lets nobody play twice in a row where it can be helped", () => {
    const plan = { every: "once", minutes: 60, pitches: 1 } as const;
    const five = ["AB", "AC", "AD", "AE", "BC", "BD", "BE", "CD", "CE", "DE"].map((id, i) => match(id, iso(26, 10 + i)));
    const moves = againMoves(five, iso(26, 12), plan);
    expect(new Set(moves.map((m) => m.id)).size).toBe(10);
    const order = [...moves].sort((a, b) => a.at.localeCompare(b.at)).map((m) => m.id);
    for (const [i, id] of order.entries()) if (i) expect([...order[i - 1]!].some((team) => id.includes(team)), order.join()).toBe(false);
  });

  it("gives each its pitch, and takes it off again when there is only one", () => {
    const on = (first: string, second: string) => [match("AB", iso(26, 10), { venue: first }), match("CD", iso(26, 11), { venue: second })];
    const plan = (pitches: number) => ({ every: "once", minutes: 60, pitches }) as const;
    expect(againMoves(on("Mill Lane", "Mill Lane"), iso(26, 12), plan(2))).toEqual([{ id: "AB", at: iso(26, 12), pitch: 1 }, { id: "CD", at: iso(26, 12), pitch: 2 }]);
    expect(againMoves(on("Pitch 1", "Pitch 2"), iso(26, 12), plan(1)).map((m) => m.pitch)).toEqual([null, null]);
    // The one they have is a name that its organiser gave.
    const seven = on("Oval, pitch 7", "Oval, pitch 7");
    expect(presentWhen(seven, CUP, NOW).pitches).toBe(1);
    expect(againMoves(seven, iso(26, 12), plan(1)).map((m) => m.pitch)).toEqual([undefined, undefined]);
  });

  it("fills in nothing that cannot be sent", () => {
    // Moved by hand: one in the morning, one at night, and two almost together.
    const far = presentWhen([match("AB", iso(26, 8)), match("CD", iso(26, 20)), match("AC", iso(26, 20, 2))], CUP, new Date(2026, 11, 25));
    expect(far).toMatchObject({ every: "once", minutes: 45 });
    const many = Array.from({ length: 6 }, (_, i) => match(`${i}x`, iso(26, 10 + i), { venue: `Pitch ${i + 1}` }));
    expect(presentWhen(many, CUP, NOW).pitches).toBe(4);
  });

  it("leaves a final to the end", () => {
    const final = match("AB", iso(26, 10), { stage: "knockout", round: 1, title: "Final: A vs B" });
    const moves = againMoves([final, match("CD", iso(26, 11)), match("AC", iso(26, 12))], iso(26, 14), { every: "once", minutes: 60, pitches: 2 });
    expect(at(moves)[0]).toBe("AB 16:00");
  });
});

describe("once they are saved", () => {
  it("the matches stand at their new times, in that order; one that has begun stays", () => {
    const moves = [{ id: "CD", at: iso(26, 15), pitch: 2 }, { id: "AC", at: iso(26, 14) }, { id: "AB", at: iso(26, 16) }];
    const after = movedTo(MORNING.slice(0, 4), moves);
    expect(after.map((m) => `${m.id} ${new Date(m.scheduled_at!).getHours()} ${m.venue}`)).toEqual(["AB 10 Mill Lane", "BD 12 Mill Lane", "AC 14 Mill Lane", "CD 15 Mill Lane, pitch 2"]);
  });
});

describe("the times, for the group", () => {
  const url = "https://site.test/tournaments/t1?tab=fixtures";
  const text = (matches: PlannedMatch[]) => timesText("Mill Cup", timesOf(daysToCome(matches), NOW), url);

  it("are the days with their matches, and the link", () => {
    const matches = [
      match("AB", iso(26, 12), { venue: "Mill Lane, pitch 1" }), match("CD", iso(26, 12), { venue: "Mill Lane, pitch 2" }),
      match("AC", iso(27, 10), { venue: "Mill Lane, pitch 1", stage: "knockout", title: "Semi-final 1: Team A vs Team C" }),
    ];
    expect(text(matches)).toBe(`Mill Cup
Mill Lane

Sat 26 Dec
12:00 Team A v Team B (pitch 1)
12:00 Team C v Team D (pitch 2)

Sun 27 Dec
10:00 Semi-final 1: Team A v Team C (pitch 1)

${url}`);
  });

  it("name each ground where there is more than one, and none where nobody gave it", () => {
    expect(text([match("AB", iso(26, 12)), match("CD", iso(26, 13), { venue: "Oak Park, pitch 2" })])).toContain("Mill Cup\n\nSat 26 Dec\n12:00 Team A v Team B (Mill Lane)\n13:00 Team C v Team D (Oak Park, pitch 2)");
    expect(text([match("AB", iso(26, 12), { venue: null })])).toBe(`Mill Cup\n\nSat 26 Dec\n12:00 Team A v Team B\n\n${url}`);
    expect(text([match("AB", iso(26, 12), { venue: "Pitch 1" }), match("CD", iso(26, 12), { venue: "Pitch 2" })])).toContain("12:00 Team C v Team D (pitch 2)");
  });

  it("say where a night goes past midnight", () => {
    expect(text([match("AB", iso(26, 23, 15)), match("CD", iso(27, 0)), match("AC", iso(27, 0, 45))])).toContain("Sat 26 Dec\n23:15 Team A v Team B\nAfter midnight\n00:00 Team C v Team D\n00:45 Team A v Team C\n");
  });
});
