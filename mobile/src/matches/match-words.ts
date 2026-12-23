import { displayStatusOf, formatMatchResult } from "~/lib/cricket";
import { cardDate, isLateFixture, timeOfDay } from "~/lib/dates";
import { liveLine, type MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";

export const bpoOf = (m: Match) => (m.balls_per_over && m.balls_per_over > 0 ? m.balls_per_over : 6);

export const isLive = (m: Match) => m.status === "live" || m.status === "innings_break";

/** Said quietly: the side not batting, or the one that lost. */
export const isQuiet = (m: Match, { team, innings }: MatchSide) =>
  isLive(m) ? !innings || innings.is_completed : Boolean(m.winning_team_id) && m.winning_team_id !== team.id;

/** The sentence under the scores: the chase, the result, or when it starts. */
export function matchNote(match: Match, sides: MatchSide[]): string | null {
  const status = displayStatusOf(match);
  if (status === "scheduled") {
    if (!match.scheduled_at) return "Time not set";
    if (isLateFixture(match)) return "Not started yet";
    return `${cardDate(match.scheduled_at)}, ${timeOfDay(match.scheduled_at)}`;
  }
  if (isLive(match)) {
    const batting = sides.find((s) => s.innings && !s.innings.is_completed) ?? sides.at(-1);
    return batting ? liveLine(match, batting, bpoOf(match)) : null;
  }
  return formatMatchResult(match);
}
