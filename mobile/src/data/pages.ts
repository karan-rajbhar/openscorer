import { useQuery } from "@tanstack/react-query";
import { attachMatchTeams, MATCH_TEAM_COLUMNS } from "~/lib/firebase/team-snapshot";
import { createClient } from "~/lib/firebase/client";
import type { Match } from "~/lib/match-types";

/**
 * What the app's pages read, with the site's own client and columns. The
 * site's pages do the same on its server.
 */

export const MATCH_COLUMNS = `
  id, title, match_format, overs_per_innings, innings_per_side, days, current_day, play_break, balls_per_over, status, venue, scheduled_at,
  result_type, win_margin, win_margin_type, result_description, winning_team_id, team1_id, team2_id,
  tournament_id, tournament:tournaments(id, name),
  ${MATCH_TEAM_COLUMNS},
  innings(id, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs, is_completed, declared, follow_on, target_runs)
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

export interface TournamentRow { id: string; name: string; status: string | null; start_date: string | null; end_date: string | null; venue: string | null; match_format: string | null; tournament_format: string | null; overs_per_innings: number | null; description?: string | null }

export const useTournaments = () =>
  useQuery({
    queryKey: ["app", "tournaments"],
    queryFn: async () =>
      (await read<TournamentRow[]>(createClient().from("tournaments").select("id, name, status, start_date, end_date, venue, match_format, tournament_format, overs_per_innings").order("start_date", { ascending: false }).limit(60))) ?? [],
  });

export interface Standing { id: string; team_id: string; matches_played: number; wins: number; losses: number; ties: number; no_results: number; points: number; net_run_rate: number | null; team?: { id: string; name: string; short_name: string | null; logo_url: string | null } }
export interface TournamentPage { tournament: TournamentRow & { club: { id: string; name: string } | null }; table: Standing[]; matches: Match[] }

export function useTournamentPage(id: string) {
  return useQuery({
    queryKey: ["app", "tournament", id],
    queryFn: async (): Promise<TournamentPage | null> => {
      const db = createClient();
      const tournament = await read<TournamentPage["tournament"]>(db.from("tournaments").select("*, club:clubs(id, name)").eq("id", id).maybeSingle());
      if (!tournament) return null;
      const [table, matches] = await Promise.all([
        read<Standing[]>(db.from("tournament_standings").select("*, team:teams(id, name, short_name, logo_url)").eq("tournament_id", id)),
        readMatches(db.from("matches").select(MATCH_COLUMNS).eq("tournament_id", id).order("scheduled_at", { ascending: false }).limit(80)),
      ]);
      return {
        tournament,
        table: (table ?? []).sort((a, b) => b.points - a.points || (b.net_run_rate ?? 0) - (a.net_run_rate ?? 0) || b.wins - a.wins),
        matches,
      };
    },
  });
}
