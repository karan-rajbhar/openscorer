/**
 * The timetable of a tournament: which match begins when, and on which
 * pitch. Pure and without a clock of its own: the page shows with it what
 * the server then makes.
 */

import { cardDate, shortDate, timeOfDay } from "./dates";

export interface TimetablePlan {
  /** All after each other on one day (or in one night), or so many a day. */
  every: "once" | "day" | "week";
  /** From the start of a match to the start of the next on its pitch. */
  minutes: number;
  /** So many at the same time. */
  pitches: number;
  /** For every day or week. Without it, as many as there are pitches. */
  perDay?: number;
  /**
   * By whose clock every day begins at the same hour ("Europe/London").
   * Without it a day has 24 hours.
   */
  zone?: string;
}

export interface MatchToPlan {
  teams: readonly [string, string];
  round: number;
  /** One of a later stage waits until all before it are played: a final for its semi-finals. */
  stage?: number;
}

export interface MatchTime {
  scheduled_at: string;
  /** From 1. Null where there is only one. */
  pitch: number | null;
}

/** What the page offers and the server takes. */
export const MATCH_MINUTES = { min: 5, max: 600 };
export const MOST_PITCHES = 4;
export const MOST_A_DAY = 100;

const MINUTE = 60_000;
const DAY = 24 * 60;

/** What makes a timetable worse. A match passed over by one of a later round costs 1. */
const TWICE_IN_A_ROW = 100;
const EMPTY_PITCH = 1_000_000;
/** So many matches are thought of for each place, and so many timetables kept in all: the same work for a large cup as for a small one. */
const CHOICES = 12;
const KEPT = 1500;

/** What holds for all of them: the matches, each side by its number, and how much goes into a day. */
interface Task {
  matches: { sides: number[]; round: number; stage: number }[];
  pitches: number;
  perDay: number;
  turnsADay: number;
}

/** A timetable so far: the matches in it, those left (the first round first), and how the day stands. */
interface Draft {
  cost: number;
  left: number[];
  placed: { match: number; day: number; turn: number; pitch: number }[];
  day: number;
  /** Matches of the day begin together in turns, from 0. */
  turn: number;
  here: number[];
  today: number;
  /** For each team its last turn today, how many in a row that made, and how often it had no rest. */
  teams: { last: number; inRow: number; again: number }[];
}

interface Choice {
  draft: Draft;
  match: number;
  cost: number;
}

const RESTED = -2;

/** What can begin in this turn, and what each would cost. */
function choicesOf(task: Task, draft: Draft): Choice[] {
  const { matches, pitches, perDay } = task;
  const found: Choice[] = [];
  if (draft.here.length >= pitches || draft.today >= perDay) return found;
  const { stage } = matches[draft.left[0]!]!;
  if (draft.here.some((m) => matches[m]!.stage !== stage)) return found;
  let earlier = 0;
  for (const [i, match] of draft.left.entries()) {
    const it = matches[match]!;
    if (found.length === CHOICES || it.stage !== stage) break;
    if (it.round !== matches[draft.left[earlier]!]!.round) earlier = i;
    const two = it.sides.map((t) => draft.teams[t]!);
    if (two.some((t) => t.last === draft.turn)) continue;
    const tired = two
      .filter((t) => t.last === draft.turn - 1)
      .reduce((sum, t) => sum + t.again + t.inRow, 0);
    const cost = draft.cost + earlier + tired * TWICE_IN_A_ROW;
    found.push({ draft, match, cost });
  }
  return found;
}

function nextTurn({ pitches, perDay, turnsADay }: Task, draft: Draft): Draft {
  if (draft.today >= perDay || draft.turn + 1 >= turnsADay) {
    const teams = draft.teams.map((t) => ({ ...t, last: RESTED }));
    return { ...draft, day: draft.day + 1, turn: 0, here: [], today: 0, teams };
  }
  const cost = draft.cost + (pitches - draft.here.length) * EMPTY_PITCH;
  return { ...draft, cost, turn: draft.turn + 1, here: [] };
}

function withMatch(task: Task, { draft, match, cost }: Choice): Draft {
  const { day, turn, here } = draft;
  const teams = [...draft.teams];
  for (const t of task.matches[match]!.sides) {
    const { last, inRow, again } = teams[t]!;
    teams[t] =
      last === turn - 1
        ? { last: turn, inRow: inRow + 1, again: again + 1 }
        : { last: turn, inRow: 1, again };
  }
  return {
    ...draft,
    cost,
    teams,
    left: draft.left.filter((m) => m !== match),
    placed: [...draft.placed, { match, day, turn, pitch: here.length + 1 }],
    here: [...here, match],
    today: draft.today + 1,
  };
}

/** The best way through `task`. It looks a few matches ahead: to take the best one each time leaves the same team over for the last ones. */
function bestOf(task: Task, teams: number): Draft {
  const { matches } = task;
  const left = matches
    .map((_, i) => i)
    .sort((a, b) => {
      const [one, two] = [matches[a]!, matches[b]!];
      return one.stage - two.stage || one.round - two.round;
    });
  const rested = { last: RESTED, inRow: 0, again: 0 };
  let drafts: Draft[] = [
    {
      cost: 0,
      left,
      placed: [],
      day: 0,
      turn: 0,
      here: [],
      today: 0,
      teams: Array.from({ length: teams }, () => rested),
    },
  ];
  while (drafts[0]!.left.length) {
    drafts = drafts
      .flatMap((draft) => {
        const now = choicesOf(task, draft);
        return now.length ? now : choicesOf(task, nextTurn(task, draft));
      })
      .sort((a, b) => a.cost - b.cost)
      .slice(0, Math.ceil(KEPT / matches.length))
      .map((choice) => withMatch(task, choice));
  }
  return drafts[0]!;
}

/** A clock there; none where nobody has told, or knows, the place. */
function clockIn(timeZone?: string): Intl.DateTimeFormat | null {
  if (!timeZone) return null;
  try {
    const hour = { hour: "2-digit", minute: "2-digit" } as const;
    return new Intl.DateTimeFormat("en-GB", { ...hour, timeZone });
  } catch {
    return null;
  }
}

/**
 * So many days after `start`, at the same hour by the clock in `zone`: the
 * day on which summer time begins or ends has not 24 hours.
 */
function daysFrom(start: number, zone?: string): (days: number) => number {
  // One for all days: a phone takes its time to make it.
  const clock = clockIn(zone);
  const minuteOf = (at: number) => {
    const shown = /(\d+)\D+(\d+)/.exec(clock?.format(at) ?? "");
    return shown ? Number(shown[1]) * 60 + Number(shown[2]) : 0;
  };
  const first = minuteOf(start);
  return (days) => {
    const at = start + days * DAY * MINUTE;
    const off = first - minuteOf(at);
    // Around midnight, the short way.
    return at + (off - Math.round(off / DAY) * DAY) * MINUTE;
  };
}

/**
 * When and where each match is played, in the order given. Nobody plays two
 * at once, nor twice in a row where it can be helped; where not, it is
 * shared out. Otherwise the rounds stay in their order.
 */
export function timetable(
  matches: readonly MatchToPlan[],
  first: string | Date,
  { every, minutes, pitches, perDay = pitches, zone }: TimetablePlan,
): MatchTime[] {
  const teams = [...new Set(matches.flatMap((m) => m.teams))];
  const { placed } = bestOf(
    {
      matches: matches.map((m) => ({
        sides: m.teams.map((t) => teams.indexOf(t)),
        round: m.round,
        stage: m.stage ?? 0,
      })),
      pitches,
      perDay: every === "once" ? Infinity : perDay,
      turnsADay: every === "once" ? Infinity : Math.floor(DAY / minutes),
    },
    teams.length,
  );
  const dayAfter = daysFrom(new Date(first).getTime(), zone);
  const days: number[] = [];
  const times: MatchTime[] = [];
  for (const { match, day, turn, pitch } of placed) {
    days[day] ??= dayAfter(every === "week" ? day * 7 : day);
    const at = new Date(days[day] + turn * minutes * MINUTE);
    times[match] = {
      scheduled_at: at.toISOString(),
      pitch: pitches > 1 ? pitch : null,
    };
  }
  return times;
}

/** How many matches the largest round has: so many a day, if nobody says otherwise. */
export function mostInARound(matches: readonly { round: number }[]): number {
  const sizes = new Map<number, number>();
  for (const { round } of matches) sizes.set(round, (sizes.get(round) ?? 0) + 1);
  return Math.max(1, ...sizes.values());
}

/**
 * How long a match takes until the next can begin, to a quarter of an hour.
 * By cups that were scored here: six overs a side an hour, five three
 * quarters, twenty three and a quarter. Null, no limit of overs: a day.
 */
export const usualMinutes = (overs: number | null): number =>
  overs === null ? 480 : Math.max(15, Math.round((overs * 9.5 + 2) / 15) * 15);

/** A match that begins so soon after the one before is of the same day of play, also past midnight. */
export const GOES_ON = 4 * 60 * MINUTE;

/** Matches by the day they are played on, each day in the order of its times. */
export function daysOfPlay<M extends { scheduled_at?: string | null }>(
  matches: readonly M[],
  zone?: string,
): M[][] {
  const at = (m: M) => Date.parse(m.scheduled_at ?? "");
  const days: M[][] = [];
  const dated = matches.filter((m) => !Number.isNaN(at(m)));
  for (const match of dated.sort((a, b) => at(a) - at(b))) {
    const day = days.at(-1);
    const goesOn =
      day &&
      (at(match) - at(day.at(-1)!) <= GOES_ON ||
        shortDate(at(match), zone) === shortDate(at(day[0]!), zone));
    if (goesOn) day.push(match);
    else days.push([match]);
  }
  return days;
}

/** "1 match", "5 matches". */
export const matchCount = (n: number): string =>
  `${n} ${n === 1 ? "match" : "matches"}`;

/** So many days are named one by one; of more, the first three and the last. */
const DAYS_NAMED = 4;

/** What a timetable comes to, a line a day: "Sat 26 Dec: 6 matches, 10:00 to 14:30". */
export function dayLines(
  times: readonly { scheduled_at: string }[],
  minutes: number,
  now = new Date(),
): string[] {
  const days = daysOfPlay(times);
  const named = days.length > DAYS_NAMED ? DAYS_NAMED - 1 : days.length;
  const lines = days.slice(0, named).map((day) => {
    const end = Date.parse(day.at(-1)!.scheduled_at) + minutes * MINUTE;
    // Round the clock: the hour alone would be taken for one of that day.
    const late = end - Date.parse(day[0]!.scheduled_at) >= DAY * MINUTE;
    const on = late ? ` on ${cardDate(end, now)}` : "";
    return `${cardDate(day[0]!.scheduled_at, now)}: ${matchCount(day.length)}, ${timeOfDay(day[0]!.scheduled_at)} to ${timeOfDay(end)}${on}`;
  });
  return named === days.length
    ? lines
    : [
        ...lines,
        `Then ${days.length - named} more days, the last on ${cardDate(days.at(-1)![0]!.scheduled_at, now)}`,
      ];
}

/** Matches about to be made, of these rounds, each at its time and on its pitch. */
export function withTimes<
  M extends {
    team1_id: string;
    team2_id: string;
    venue: string | null;
    scheduled_at: string;
  },
>(made: M[], rounds: number[], first: string | Date, plan: TimetablePlan): M[] {
  const times = timetable(
    made.map((m, i) => ({
      teams: [m.team1_id, m.team2_id],
      round: rounds[i]!,
    })),
    first,
    plan,
  );
  return made.map((m, i) => {
    const { scheduled_at, pitch } = times[i]!;
    const venue = pitch ? onPitch(m.venue, pitch) : m.venue;
    return { ...m, scheduled_at, venue };
  });
}

const PITCH = /(?:^|, )pitch (\d+)$/i;

/** Which pitch a match's ground names, if any. */
export const pitchOf = (venue: string | null | undefined): number | null =>
  Number(PITCH.exec(venue ?? "")?.[1]) || null;

/** The ground with the pitch behind it, "Mill Lane, pitch 2", or without one (null). */
export function onPitch(
  venue: string | null | undefined,
  pitch: number | null,
): string | null {
  const ground = (venue ?? "").trim().replace(PITCH, "");
  if (!pitch) return ground || null;
  return ground ? `${ground}, pitch ${pitch}` : `Pitch ${pitch}`;
}
