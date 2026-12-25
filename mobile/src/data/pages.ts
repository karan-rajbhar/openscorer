import { attachMatchTeams, MATCH_TEAM_COLUMNS } from "~/lib/firebase/team-snapshot";
import { createClient } from "~/lib/firebase/client";
import type { Match } from "~/lib/match-types";

/**
 * What the app's pages read, with the site's own client and columns. The
 * site's pages do the same on its server.
 */

export const MATCH_COLUMNS = `
  id, title, match_format, overs_per_innings, innings_per_side, days, current_day, play_break, balls_per_over, status, venue, scheduled_at, actual_end_time,
  result_type, win_margin, win_margin_type, result_description, winning_team_id, through, team1_id, team2_id,
  tournament_id, tournament:tournaments(id, name),
  ${MATCH_TEAM_COLUMNS},
  innings(id, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs, is_completed, declared, follow_on, all_out, target_runs)
`;

interface Answer<T> {
  data: T | null;
  error: { message: string } | null;
}

/** The rows, or the error thrown, so a page can say it did not load. */
export async function read<T>(query: PromiseLike<unknown>): Promise<T | null> {
  const { data, error } = (await query) as Answer<T>;
  if (error) throw new Error(error.message);
  return data;
}

/** Matches with both sides filled in (a match holds a copy of each). */
export async function readMatches(query: PromiseLike<unknown>): Promise<Match[]> {
  const rows = (await read<Match[]>(query)) ?? [];
  await attachMatchTeams(createClient(), rows as never);
  return rows;
}

export const newestFirst = (rows: Match[]) =>
  [...new Map(rows.map((m) => [m.id, m])).values()].sort((a, b) => String(b.scheduled_at ?? "").localeCompare(String(a.scheduled_at ?? "")));
