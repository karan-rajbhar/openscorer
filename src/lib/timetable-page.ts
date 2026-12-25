/**
 * What is asked of whoever makes a tournament's matches or moves them, in
 * the app and on the site: what is filled in, what is sent, and what it
 * comes to in words. Days and times are by the clock of whoever looks.
 */

import {
  firstFixtureDay,
  localDateTimeToIso,
  todayLocalDateInput,
  toLocalDateTimeInput,
} from "./local-datetime";
import {
  dayLines,
  daysOfPlay,
  GOES_ON,
  MATCH_MINUTES,
  mostInARound,
  timetable,
  usualMinutes,
  type MatchToPlan,
  type TimetablePlan,
} from "./timetable";

/** The answers as they stand. `minutes` is 0 while a number is typed, `perDay` where it is not asked. */
export interface When extends Required<Omit<TimetablePlan, "zone">> {
  day: string;
  time: string;
}

export const EVERY: { value: TimetablePlan["every"]; label: string }[] = [
  { value: "once", label: "One day" },
  { value: "day", label: "Every day" },
  { value: "week", label: "Every week" },
];

interface CupDays {
  /** "2026-12-26", as its organiser gave them. */
  start?: string | null;
  end?: string | null;
}

/** What is known of a tournament when its matches are to be made. */
export interface CupToPlan extends CupDays {
  /** Overs a side; null where they have no limit. */
  overs: number | null;
  /** The matches there are. */
  made: readonly { scheduled_at?: string | null }[];
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const QUARTER = 15 * MINUTE;
/** So long a day of play may be without being asked for. */
const ONE_DAY_MINUTES = 8 * 60;

/** From one day to the other, both counted. */
const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from)) / DAY) + 1;

/** A time as the two fields have it. */
export function inFields(at: number): { day: string; time: string } {
  const input = toLocalDateTimeInput(new Date(at).toISOString());
  return { day: input.slice(0, 10), time: input.slice(11) };
}

/** The next quarter of an hour. */
export const soon = (at: number) =>
  inFields(Math.ceil(at / QUARTER) * QUARTER);

/**
 * Whether the last of these days of play is still on when the next match can
 * begin, at `free`: in a cup that has only this day, or, where
 * nobody gave it a last one, has played one match after the other so far.
 */
function goesOn(cup: CupDays, days: number[][], free: number, now: Date) {
  const last = days.at(-1)!;
  const soonAfter = free - last.at(-1)! <= GOES_ON;
  if (!cup.end)
    return soonAfter && days.length === 1 && new Set(last).size > 1;
  const today = todayLocalDateInput(now);
  const start = cup.start?.slice(0, 10);
  return start === cup.end.slice(0, 10) && (soonAfter || start === today);
}

/**
 * When new matches may begin. The first on the tournament's first day, at
 * ten or, if that has passed, at once. After others as soon as the last one
 * can be over, if that day of play is still on; else the next day, at the
 * hour it began.
 */
export function nextStart(
  cup: CupDays,
  made: readonly { scheduled_at?: string | null }[],
  minutes: number,
  now = new Date(),
): { day: string; time: string } {
  const days = daysOfPlay(made).map((day) =>
    day.map((m) => Date.parse(m.scheduled_at!)),
  );
  const last = days.at(-1);
  if (!last) {
    const start = cup.start?.slice(0, 10);
    const time = "10:00";
    return start === todayLocalDateInput(now) && now.getHours() >= 10
      ? soon(now.getTime())
      : { day: firstFixtureDay(start, time, now), time };
  }
  const free = Math.max(last.at(-1)! + minutes * MINUTE, now.getTime());
  if (goesOn(cup, days, free, now)) return soon(free);
  const { time } = inFields(last[0]!);
  const began = new Date(last[0]!);
  began.setDate(began.getDate() + 1);
  return { day: firstFixtureDay(todayLocalDateInput(began), time, now), time };
}

/** How so many matches are spread over the days there are; 0: nobody said. */
function spread(
  toPlan: readonly MatchToPlan[],
  minutes: number,
  days: number,
): Pick<When, "every" | "perDay"> {
  const perDay = mostInARound(toPlan);
  const fits = toPlan.length * minutes <= ONE_DAY_MINUTES;
  if (days === 1 || (!days && fits)) return { every: "once", perDay };
  if (!days) return { every: "day", perDay };
  const rounds = new Set(toPlan.map((m) => m.round)).size;
  if (rounds > 1 && days > (rounds - 1) * 7) return { every: "week", perDay };
  const needed = Math.ceil(toPlan.length / days);
  return { every: "day", perDay: Math.max(perDay, needed) };
}

/** What is filled in for matches about to be made: who changes nothing gets a timetable that can be played. */
export function usualWhen(
  toPlan: readonly MatchToPlan[],
  cup: CupToPlan,
  part: "league" | "groups" | "knockout" = "league",
  now = new Date(),
): When {
  const minutes = usualMinutes(cup.overs);
  const first = nextStart(cup, cup.made, minutes, now);
  const left = cup.end ? Math.max(0, daysFrom(first.day, cup.end)) : 0;
  const plan = { ...first, minutes, pitches: 1 };
  // The dates are the cup's, and not those of a round.
  if (part === "knockout")
    return { ...plan, ...spread(toPlan, minutes, 0), perDay: 0 };
  // After the groups the knockout wants a day of its own.
  const days = part === "groups" && left > 1 ? left - 1 : left;
  return { ...plan, ...spread(toPlan, minutes, days) };
}

type Ready =
  | { at: string; plan: TimetablePlan; missing?: undefined }
  | { at?: undefined; plan?: undefined; missing: string };

/** The first match and the plan as the server takes them, or what is missing. */
export function toSend(when: When): Ready {
  const { every, minutes, pitches, perDay } = when;
  const { min, max } = MATCH_MINUTES;
  const at = localDateTimeToIso(when.day, when.time);
  if (!at) return { missing: "Pick the first match's day and time" };
  if (minutes < min || minutes > max)
    return { missing: `Type ${min} to ${max} minutes` };
  const plan = { every, minutes, pitches };
  if (every === "once") return { at, plan };
  const { timeZone: zone } = Intl.DateTimeFormat().resolvedOptions();
  return { at, plan: { ...plan, zone, ...(perDay ? { perDay } : {}) } };
}

/** What comes out, a line a day. None as long as something is missing. */
export function comesTo(
  toPlan: readonly MatchToPlan[],
  when: When,
  now = new Date(),
): string[] {
  const ready = toSend(when);
  if (ready.missing !== undefined) return [];
  const times = timetable(toPlan, ready.at, ready.plan);
  return dayLines(times, when.minutes, now);
}

/** The matches a league lacks (`missingFixtures`), for its timetable. */
export const leagueToPlan = (
  lacks: readonly { homeTeamId: string; awayTeamId: string; turn: number }[],
): MatchToPlan[] =>
  lacks.map((f) => ({ teams: [f.homeTeamId, f.awayTeamId], round: f.turn }));

/**
 * What a match may take, with what is usual for its overs. A number that was
 * still being typed when the fields came anew may be none.
 */
export const minuteChoices = (usual: number): number[] =>
  [...new Set([30, 45, 60, 90, usual])]
    .filter((m) => m >= MATCH_MINUTES.min && m <= MATCH_MINUTES.max)
    .sort((a, b) => a - b);

/** "45 min", "2 hours", "3 h 15". */
export function lasts(minutes: number): string {
  if (minutes <= 90) return `${minutes} min`;
  const [hours, left] = [Math.floor(minutes / 60), minutes % 60];
  return left ? `${hours} h ${String(left).padStart(2, "0")}` : `${hours} hours`;
}
