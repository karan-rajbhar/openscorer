/**
 * What the match actions are sent, checked before it is used. An action is
 * a public address: its arguments can be any value, whatever their
 * TypeScript type says, and a venue stored as an object breaks every page
 * that lists the match, for everybody. So each field is the kind it should
 * be and no longer than it may be, and fields nobody asked for are dropped.
 * The rules between fields (a Test's innings, a chase's target) stay with
 * the actions.
 */

import { z } from "zod";
import type { AbandonParams, MatchSettingsUpdate } from "~/lib/match-changes";
import {
  MATCH_MINUTES,
  MOST_A_DAY,
  MOST_PITCHES,
  type TimetablePlan,
} from "~/lib/timetable";
import type { MatchMove } from "~/lib/timetable-moves";
import type { PlayAction } from "./mutations";
import type { RescheduleInput } from "./reschedule";
import type { MatchFormData } from "./types";

/** A check for every field of `T`, so a new field cannot go unchecked. */
type Fields<T> = { [K in keyof Required<T>]: z.ZodType<T[K]> };

/** The refusal of an argument that is no set of fields at all. */
const NOTHING_SENT = { error: "Something was missing. Try again" };

/** Absent, null or blank: not given. */
const optional = <T extends z.ZodType>(schema: T) =>
  schema
    .nullish()
    .transform((v): z.output<T> | undefined =>
      v == null || v === "" ? undefined : (v as z.output<T>),
    );

/** Text a person types: `name` as they know it ("the venue"). */
const text = (name: string, max: number) =>
  z
    .string({ error: `Check ${name}: it must be text` })
    .trim()
    .max(max, `Keep ${name} to ${max} characters`);

/** Long enough for an address, a map's link or two long team names. */
const LINE = 300;
const title = text("the title", LINE);
const venue = text("the venue", LINE);
const umpire = text("the umpire's name", 120);

const whole = (min: number, max: number, message: string) =>
  z.number({ error: message }).int(message).min(min, message).max(max, message);

const id = (message: string) => z.string({ error: message }).max(128, message);
const yesNo = (name: string) =>
  z.boolean({ error: `Check ${name}: it is either on or off` });

const PICK_A_TIME = "Pick a date and time";
/** A date and time as the browser sends it, kept as a UTC timestamp. */
const time = z.string({ error: PICK_A_TIME }).transform((value, ctx) => {
  if (!value) return "";
  const date = new Date(value);
  const year = date.getUTCFullYear();
  if (year >= 1900 && year <= 2100) return date.toISOString();
  ctx.addIssue(PICK_A_TIME);
  return z.NEVER;
});

const rules = {
  wicketsPerInnings: optional(whole(1, 15, "Wickets must be between 1 and 15")),
  ballsPerOver: optional(
    whole(2, 12, "Balls per over must be between 2 and 12"),
  ),
  // Null: no limit.
  maxBallsPerOver: whole(
    2,
    50,
    "The most balls in an over must be between 2 and 50",
  ).nullish(),
  lastManStands: optional(yesNo("last man stands")),
  goldenBall: optional(yesNo("golden ball")),
  wideCountsAsBallFaced: optional(yesNo("wides as balls faced")),
  wideRunsToBatsman: optional(yesNo("wides to the batter")),
  noballExtrasToBatsman: optional(yesNo("no-balls to the batter")),
  freeHit: optional(yesNo("free hit")),
  noBallCountsAsBallFaced: optional(yesNo("no-balls as balls faced")),
  clubSide: optional(
    z.enum(["both", "team1", "team2"], {
      error: "Choose which side plays for the club",
    }),
  ),
};

/** The largest overs limit a form offers (each innings of a Test). */
const MAX_OVERS = 200;
const TOO_FEW_OVERS = "Overs per innings must be at least 1";
const overs = z
  .number({ error: TOO_FEW_OVERS })
  .int("Overs per innings must be a whole number")
  .min(1, TOO_FEW_OVERS)
  .max(MAX_OVERS, `Overs per innings can be at most ${MAX_OVERS}`);

const PICK_TEAMS = "Both Team 1 and Team 2 must be selected";
/** More than score one match. */
const MAX_SCORERS = 20;
const PICK_SCORERS = `Choose up to ${MAX_SCORERS} people who score it too`;

export const newMatchInput = z.object({
  ...rules,
  title: optional(title).transform((v) => v ?? ""),
  matchFormat: z.enum(["T20", "T10", "ODI", "Test", "Custom"], {
    error: "Unknown match format",
  }),
  oversPerInnings: overs.nullable(),
  inningsPerSide: optional(
    z.union([z.literal(1), z.literal(2)], {
      error: "Innings a side must be 1 or 2",
    }),
  ),
  days: optional(z.number({ error: "Days must be a number" })),
  team1Id: id(PICK_TEAMS),
  team2Id: id(PICK_TEAMS),
  venue: optional(venue),
  scheduledAt: optional(time),
  umpire1Name: optional(umpire),
  umpire2Name: optional(umpire),
  clubId: optional(id("Choose a club from the list")),
  tournamentId: optional(id("Choose a tournament from the list")),
  seasonId: optional(id("Choose a season from the list")),
  scorerIds: optional(
    z.array(id(PICK_SCORERS), PICK_SCORERS).max(MAX_SCORERS, PICK_SCORERS),
  ),
  scorersOf: optional(id(PICK_SCORERS)),
} satisfies Fields<MatchFormData>, NOTHING_SENT);

export const matchSettingsInput = z.object({
  ...rules,
  title: optional(title),
  // Any short name: the settings send back what an older match holds.
  matchFormat: optional(text("the match format", 40)),
  oversPerInnings: optional(overs),
  // Null: not set. A target's own rule (`isTargetRuns`) is the action's.
  targetRuns: z.number({ error: "The target must be at least 1 run" }).nullish(),
} satisfies Fields<MatchSettingsUpdate>, NOTHING_SENT);

const cleared = <T extends z.ZodType<string>>(schema: T) =>
  schema.nullish().transform((v) => v || null);

export const rescheduleInput = z.object({
  scheduledAt: time.refine(Boolean, PICK_A_TIME),
  venue: cleared(venue),
  umpire1Name: cleared(umpire),
  umpire2Name: cleared(umpire),
} satisfies Fields<RescheduleInput>, NOTHING_SENT);

/** When the matches of a tournament are played, as its organiser is asked. */
export const timetablePlanInput = z.object({
  every: z.enum(["once", "day", "week"], {
    error: "Choose one day, every day or every week",
  }),
  minutes: whole(
    MATCH_MINUTES.min,
    MATCH_MINUTES.max,
    `A match takes between ${MATCH_MINUTES.min} and ${MATCH_MINUTES.max} minutes`,
  ),
  pitches: whole(1, MOST_PITCHES, `Choose 1 to ${MOST_PITCHES} pitches`),
  perDay: optional(
    whole(1, MOST_A_DAY, `Choose 1 to ${MOST_A_DAY} matches a day`),
  ),
  zone: optional(text("the time zone", 64)),
} satisfies Fields<TimetablePlan>, NOTHING_SENT);

/** More than any tournament makes. */
const MOST_MOVES = 500;
const PICK_MATCHES = `Choose 1 to ${MOST_MOVES} matches`;

export const matchMovesInput = z
  .array(
    z.object({
      id: id("Choose a match of the tournament"),
      at: time.refine(Boolean, PICK_A_TIME),
      pitch: whole(1, MOST_PITCHES, `Choose 1 to ${MOST_PITCHES} pitches`).nullish(),
    } satisfies Fields<MatchMove>, NOTHING_SENT),
    { error: PICK_MATCHES },
  )
  .min(1, PICK_MATCHES)
  .max(MOST_MOVES, PICK_MATCHES);

export const abandonInput = z.object({
  reason: text("the reason", 500).min(1, "Choose a reason"),
  resultType: optional(
    z.enum(["abandoned", "no_result", "win"], {
      error: "Choose how the match ended",
    }),
  ),
  winningTeamId: id("Choose the side the match is awarded to").nullish(),
  notes: cleared(text("the notes", 2000)),
  beforeStart: optional(yesNo("the start")),
} satisfies Fields<AbandonParams>, NOTHING_SENT);

export const playActionInput: z.ZodType<PlayAction> = z.enum(
  ["lunch", "tea", "stumps", "resume", "next_day"],
  { error: "Choose lunch, tea or stumps" },
);

export const tossDecisionInput = z.enum(["bat", "bowl"], {
  error: "Choose to bat or bowl",
});

export const playerIdInput = id("Choose a player").min(1, "Choose a player");

/** `sent` as `schema` has it, or why not, in words for the person. */
export function checked<T extends z.ZodType>(
  schema: T,
  sent: unknown,
): { value: z.output<T> } | { error: string } {
  const result = schema.safeParse(sent);
  return result.success
    ? { value: result.data }
    : { error: result.error.issues[0]!.message };
}
