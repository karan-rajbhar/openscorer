/**
 * The times of matches that are there already: a day that runs late, all
 * that is left planned again, and the times as the group is told them. For
 * the app and the site; days and times are by the clock of whoever looks.
 */

import { cardDate, shortDate, timeOfDay } from "./dates";
import {
  daysOfPlay,
  MATCH_MINUTES,
  MOST_PITCHES,
  onPitch,
  pitchOf,
  timetable,
  type MatchToPlan,
  type TimetablePlan,
} from "./timetable";
import {
  inFields,
  soon,
  usualWhen,
  type CupToPlan,
  type When,
} from "./timetable-page";

/** A match as the pages have it. */
export interface PlannedMatch {
  id: string;
  title?: string | null;
  status?: string | null;
  scheduled_at?: string | null;
  venue?: string | null;
  stage?: string | null;
  round?: number | null;
  team1_id?: string | null;
  team2_id?: string | null;
  team1?: { name: string } | null;
  team2?: { name: string } | null;
}

/** Where a match goes. */
export interface MatchMove {
  id: string;
  /** Its new start, an ISO timestamp. */
  at: string;
  /** Its pitch, null for none. Not said: the ground stays as it is. */
  pitch?: number | null;
}

const MINUTE = 60_000;
const HALF_A_DAY = 12 * 60 * MINUTE;
const startOf = (m: PlannedMatch) => Date.parse(m.scheduled_at ?? "");

/** The matches that have not begun, by day of play, as they follow each other. */
export function daysToCome<M extends PlannedMatch>(
  matches: readonly M[],
): M[][] {
  const left = matches
    .filter((m) => m.status === "scheduled")
    .sort((a, b) => (pitchOf(a.venue) ?? 0) - (pitchOf(b.venue) ?? 0));
  return daysOfPlay(left);
}

/** Which of these days is on or comes next. One that was over half a day ago is not. */
export function dayInFront(days: readonly PlannedMatch[][], now = new Date()) {
  const next = days.findIndex(
    (day) => startOf(day.at(-1)!) + HALF_A_DAY > now.getTime(),
  );
  return next < 0 ? Math.max(0, days.length - 1) : next;
}

/** Those of a day that begin with `from` or after it, so many minutes later. Below 0: earlier. */
export const laterMoves = (
  day: readonly PlannedMatch[],
  minutes: number,
  from = day[0],
): MatchMove[] =>
  day
    .filter((m) => from && startOf(m) >= startOf(from))
    .map((m) => ({
      id: m.id,
      at: new Date(startOf(m) + minutes * MINUTE).toISOString(),
    }));

/** By how much: "30 minutes", "1 hour". */
export function inWords(minutes: number): string {
  if (minutes % 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
}

/** Matches to plan again: who plays whom stays, and as far as it can so does their order. */
export function toPlanAgain(left: readonly PlannedMatch[]): MatchToPlan[] {
  const times = [...new Set(left.map(startOf))].sort((a, b) => a - b);
  return left.map((m) => ({
    teams: [String(m.team1_id), String(m.team2_id)],
    round: times.indexOf(startOf(m)),
    // A final waits for the matches before it.
    stage: m.stage === "knockout" ? (m.round ?? 1) : 0,
  }));
}

/** The pitches they name, and null if one of them names none. */
const pitchesOf = (matches: readonly PlannedMatch[]) =>
  new Set(matches.map((m) => pitchOf(m.venue)));

/** The number in the middle, the smaller of two. */
const middle = (numbers: number[]) =>
  [...numbers].sort((a, b) => a - b)[Math.ceil(numbers.length / 2) - 1];

/**
 * What is filled in to plan these again: the timetable they have, if it is
 * one (all of a round at the same minute is none), else as for new matches.
 * It begins when it does now, or as soon as that is still to come.
 */
export function presentWhen(
  left: readonly PlannedMatch[],
  cup: Omit<CupToPlan, "made">,
  now = new Date(),
): When {
  const days = daysOfPlay(left).map((day) => day.map(startOf));
  const usual = usualWhen(toPlanAgain(left), { ...cup, made: [] }, "league", now);
  const start = days[0]?.[0];
  if (start === undefined) return usual;
  const first = start > now.getTime() ? inFields(start) : soon(now.getTime());
  const gapsOf = (times: number[]) =>
    times.slice(1).map((at, i) => Math.round((at - times[i]!) / MINUTE));
  const { min, max } = MATCH_MINUTES;
  const minutes = middle(
    days.flatMap(gapsOf).filter((gap) => gap >= min && gap <= max),
  );
  if (!minutes) return { ...usual, ...first };
  const daysApart = middle(gapsOf(days.map((d) => d[0]!)));
  const teams = new Set(left.flatMap((m) => [m.team1_id, m.team2_id]));
  return {
    ...first,
    every: !daysApart ? "once" : daysApart > 4 * 24 * 60 ? "week" : "day",
    minutes,
    // A match without one, like a final made since, is on one of these.
    pitches: Math.min(
      MOST_PITCHES,
      [...pitchesOf(left)].filter(Boolean).length || 1,
    ),
    // Of one day nothing tells how many a day would take: a round's.
    perDay: daysApart
      ? Math.max(...days.map((d) => d.length))
      : Math.floor(teams.size / 2),
  };
}

/** All of them planned again, each with its new time and its pitch. */
export function againMoves(
  left: readonly PlannedMatch[],
  first: string,
  plan: TimetablePlan,
): MatchMove[] {
  // Where all are on one pitch now, that is part of the ground's own name.
  const none = pitchesOf(left).size > 1 ? null : undefined;
  return timetable(toPlanAgain(left), first, plan).map((time, i) => ({
    id: left[i]!.id,
    at: time.scheduled_at,
    pitch: time.pitch ?? none,
  }));
}

/** The matches as they stand once these are saved: for the page, until it has read them again. */
export function movedTo<M extends PlannedMatch>(
  matches: readonly M[],
  moves: readonly MatchMove[],
): M[] {
  const to = new Map(moves.map((move) => [move.id, move]));
  return matches
    .map((m) => {
      const move = m.status === "scheduled" ? to.get(m.id) : undefined;
      if (!move) return m;
      const venue =
        move.pitch === undefined ? m.venue : onPitch(m.venue, move.pitch);
      return { ...m, scheduled_at: move.at, venue };
    })
    .sort((a, b) => startOf(a) - startOf(b));
}

export interface Times<M> {
  /** Where all of them are played, if that is one place. */
  ground: string | null;
  days: {
    day: string;
    matches: {
      match: M;
      time: string;
      /** The first of a night's that begins on the next day. */
      afterMidnight: boolean;
      /** "Semi-final 1"; null in a league or a group. */
      label: string | null;
      /** "pitch 2", or the ground where there is more than one. */
      where: string | null;
    }[];
  }[];
}

/** The times as the group is told them, day by day. */
export function timesOf<M extends PlannedMatch>(
  days: readonly M[][],
  now = new Date(),
): Times<M> {
  const grounds = new Set(days.flat().map((m) => onPitch(m.venue, null)));
  const one = grounds.size === 1;
  return {
    ground: one ? [...grounds][0]! : null,
    days: days.map((matches) => ({
      day: cardDate(matches[0]!.scheduled_at, now),
      matches: matches.map((match, i) => {
        const pitch = pitchOf(match.venue);
        const onIt = pitch ? `pitch ${pitch}` : null;
        const before = shortDate((matches[i - 1] ?? match).scheduled_at);
        return {
          match,
          time: timeOfDay(match.scheduled_at),
          afterMidnight: shortDate(match.scheduled_at) !== before,
          label:
            match.stage === "knockout"
              ? (/^(.+?): /.exec(match.title ?? "")?.[1] ?? null)
              : null,
          where: one ? onIt : (match.venue ?? null),
        };
      }),
    })),
  };
}

/** The same as a message: "10:00 Kettle Lane v Iron Gate (pitch 2)", and the link at its end. */
export function timesText(
  name: string,
  { ground, days }: Times<PlannedMatch>,
  url: string,
): string {
  const parts = days.map(({ day, matches }) =>
    [
      day,
      ...matches.flatMap(({ match: m, time, afterMidnight, label, where }) => [
        ...(afterMidnight ? ["After midnight"] : []),
        `${time} ${label ? `${label}: ` : ""}${m.team1?.name ?? "Team 1"} v ${m.team2?.name ?? "Team 2"}${where ? ` (${where})` : ""}`,
      ]),
    ].join("\n"),
  );
  return [ground ? `${name}\n${ground}` : name, ...parts, url].join("\n\n");
}
