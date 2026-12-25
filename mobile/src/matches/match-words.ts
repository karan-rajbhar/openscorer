import { chaseLine, displayStatusOf, formatMatchResult, formatPlayerRole, inningsOvers, teamName } from "~/lib/cricket";
import { cardDate, isLateFixture, timeOfDay } from "~/lib/dates";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { liveLine, type MatchSide } from "~/lib/match-lines";
import type { Innings, Match, TeamPlayer, UserRef } from "~/lib/match-types";
import { updatedAgo } from "~/lib/updated-ago";

export const bpoOf = (m: Match) => (m.balls_per_over && m.balls_per_over > 0 ? m.balls_per_over : 6);

export const isLive = (m: Match) => m.status === "live" || m.status === "innings_break";

/** In the place of "Live" while the score shown may be old (`line.ts`). */
export const DOWN = "Reconnecting";

/** "4.0" overs are 4. */
export const plainOvers = (overs: string) => overs.replace(/\.0$/, "");

/** "4 overs", "3.3 overs", "1 over". */
export const oversSaid = (overs: string) => `${plainOvers(overs)} ${plainOvers(overs) === "1" ? "over" : "overs"}`;

/** The name of somebody of the match: a live scorecard has it, or only the squads. */
export const nameOf = (match: Match, id: string, known?: UserRef | null): string =>
  known?.full_name || [...(match.team1.team_players ?? []), ...(match.team2.team_players ?? [])].find((p) => p.user_id === id)?.user?.full_name || "Player";

/** Under a name in the squads: their part in the side, and the number on their back. */
export const squadNote = ({ role_in_team: role, jersey_number: shirt }: Pick<TeamPlayer, "role_in_team" | "jersey_number">): string | null =>
  [role && role !== "player" && formatPlayerRole(role), shirt != null && `No. ${shirt}`].filter(Boolean).join(" · ") || null;

/** Said quietly: the side not batting, or the one that lost. */
export const isQuiet = (m: Match, { team, innings }: MatchSide) =>
  isLive(m) ? !innings || innings.is_completed : Boolean(m.winning_team_id) && m.winning_team_id !== team.id;

/** Wide enough for most: a letter of `strong` is 16 high, and about half as wide. */
export const LETTER = 9.6;

/** How many letters wide a name is on two lines, broken where that is least. */
export function onTwoLines(name: string): number {
  const words = name.split(" ");
  return Math.min(...words.map((_, i) => Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length)));
}

/** The one being played, or waiting for its first ball; else the last. */
export const inningsInPlayOf = (match: Match): Innings | undefined => {
  const all = [...(match.innings ?? [])].sort((a, b) => a.innings_number - b.innings_number);
  return all.find((i) => !i.is_completed) ?? all.at(-1);
};

/** The overs an innings has: a super over's is one. */
export const oversOf = (match: Match, inn: Innings) => inningsOvers(match, inn.innings_number);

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
      return `Super over: ${chaseLine(match, inn, name, bpoOf(match)) ?? `${name} ${inn.total_runs}/${inn.total_wickets}`}`;
    }
    const batting = sides.find((s) => s.innings && !s.innings.is_completed) ?? sides.at(-1);
    return batting ? liveLine(match, batting, bpoOf(match)) : null;
  }
  return formatMatchResult(match);
}

/** What goes with a link to the match. */
export const linkLine = (match: Match) => (match.status === "completed" || match.status === "abandoned" ? formatMatchResult(match) : "Follow the score live");

/** Balls should be coming: not at a break, when nobody wonders why nothing moves. */
export const isPlaying = (match: Match) => displayStatusOf(match) === "live" && !match.play_break;

/** When the score last changed, once that is a while ago: whether the match stands still or the page. Not when the last ball was: that may wait on the scorer's phone. Null while balls come. */
export function quietSince(updatedAt: string | null | undefined, now: number): string | null {
  const minutes = (now - Date.parse(updatedAt ?? "")) / 60_000;
  if (!(minutes >= 5)) return null;
  return `Updated ${minutes < 12 * 60 ? updatedAgo(updatedAt!, now) : `on ${cardDate(updatedAt!)}`}`;
}
