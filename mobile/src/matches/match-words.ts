import { chaseLine, displayStatusOf, formatMatchResult, inningsOvers, teamName } from "~/lib/cricket";
import { cardDate, isLateFixture, timeOfDay } from "~/lib/dates";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { liveLine, type MatchSide } from "~/lib/match-lines";
import type { Innings, Match } from "~/lib/match-types";
import { updatedAgo } from "~/lib/updated-ago";

export const bpoOf = (m: Match) => (m.balls_per_over && m.balls_per_over > 0 ? m.balls_per_over : 6);

export const isLive = (m: Match) => m.status === "live" || m.status === "innings_break";

/** Said quietly: the side not batting, or the one that lost. */
export const isQuiet = (m: Match, { team, innings }: MatchSide) =>
  isLive(m) ? !innings || innings.is_completed : Boolean(m.winning_team_id) && m.winning_team_id !== team.id;

/** The one being played, or waiting for its first ball; else the last. */
export const inningsInPlayOf = (match: Match): Innings | undefined => {
  const all = [...(match.innings ?? [])].sort((a, b) => a.innings_number - b.innings_number);
  return all.find((i) => !i.is_completed) ?? all.at(-1);
};

/** The overs an innings has: a super over's is one. */
export const oversOf = (match: Match, inn: Innings) => (isSuperOverInnings(match, inn.innings_number) ? 1 : inningsOvers(match, inn.innings_number));

/** The sentence under the scores: the chase, the result, or when it starts. */
export function matchNote(match: Match, sides: MatchSide[]): string | null {
  const status = displayStatusOf(match);
  if (status === "scheduled") {
    if (!match.scheduled_at) return "Time not set";
    if (isLateFixture(match)) return "Not started yet";
    return `${cardDate(match.scheduled_at)}, ${timeOfDay(match.scheduled_at)}`;
  }
  if (isLive(match)) {
    // The scores above are the match's own: a super over's is only here.
    const inn = inningsInPlayOf(match);
    if (inn && isSuperOverInnings(match, inn.innings_number)) {
      const name = teamName(match, inn.team_id);
      return `Super over: ${chaseLine({ overs_per_innings: 1 }, inn, name, bpoOf(match)) ?? `${name} ${inn.total_runs}/${inn.total_wickets}`}`;
    }
    const batting = sides.find((s) => s.innings && !s.innings.is_completed) ?? sides.at(-1);
    return batting ? liveLine(match, batting, bpoOf(match)) : null;
  }
  return formatMatchResult(match);
}

/** Balls should be coming: not at a break, when nobody wonders why nothing moves. */
export const isPlaying = (match: Match) => displayStatusOf(match) === "live" && !match.play_break;

/** When the last ball was, once that is a while ago: whether the match stands still or the page. Null while balls come. */
export function quietSince(lastBallAt: string | null | undefined, now: number): string | null {
  const minutes = (now - Date.parse(lastBallAt ?? "")) / 60_000;
  if (!(minutes >= 5)) return null;
  return `Last ball ${minutes < 12 * 60 ? updatedAgo(lastBallAt!, now) : `on ${cardDate(lastBallAt!)}`}`;
}
