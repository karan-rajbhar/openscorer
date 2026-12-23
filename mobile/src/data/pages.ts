import { useQuery } from "@tanstack/react-query";
import { callAction } from "../bridge/call-action";
import { battingRowsOfPlayerMatch, bowlingRowsOfPlayerMatch } from "~/lib/firebase/scorecard";
import { attachMatchTeams, MATCH_TEAM_COLUMNS } from "~/lib/firebase/team-snapshot";
import type { PlayerMatchesRow } from "~/lib/firebase/types";
import { createClient } from "~/lib/firebase/client";
import type { Match } from "~/lib/match-types";
import { parsePlayerRef, playerLookup } from "~/lib/player-ref";
import { seasonFigures, seasonsOf, type SeasonBatting, type SeasonBowling, type SeasonFielding } from "~/lib/season-stats";

/**
 * What the app's pages read, with the site's own client and columns. The
 * site's pages do the same on its server.
 */

const MATCH_COLUMNS = `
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
async function read<T>(query: PromiseLike<unknown>): Promise<T | null> {
  const { data, error } = (await query) as Answer<T>;
  if (error) throw new Error(error.message);
  return data;
}

/** Matches with both sides filled in (a match holds a copy of each). */
async function readMatches(query: PromiseLike<unknown>): Promise<Match[]> {
  const rows = (await read<Match[]>(query)) ?? [];
  await attachMatchTeams(createClient(), rows as never);
  return rows;
}

const newestFirst = (rows: Match[]) =>
  [...new Map(rows.map((m) => [m.id, m])).values()].sort((a, b) => String(b.scheduled_at ?? "").localeCompare(String(a.scheduled_at ?? "")));

export interface TeamPage {
  team: { id: string; name: string; short_name: string | null; logo_url: string | null; description: string | null; created_by: string | null; club: { id: string; name: string } | null };
  squad: { id: string; user_id: string; role_in_team: string | null; jersey_number: number | null; batting_order: number | null; user: { id: string; full_name: string; avatar_url: string | null; username: string | null } | null }[];
  matches: Match[];
}

export function useTeamPage(id: string) {
  return useQuery({
    queryKey: ["app", "team", id],
    queryFn: async (): Promise<TeamPage | null> => {
      const db = createClient();
      const [team, squad, home, away] = await Promise.all([
        read<TeamPage["team"]>(db.from("teams").select("id, name, short_name, logo_url, description, created_by, club:clubs(id, name)").eq("id", id).maybeSingle()),
        read<TeamPage["squad"]>(db.from("team_players").select("id, user_id, role_in_team, jersey_number, batting_order, user:users(id, full_name, avatar_url, username)").eq("team_id", id)),
        readMatches(db.from("matches").select(MATCH_COLUMNS).eq("team1_id", id).order("scheduled_at", { ascending: false }).limit(20)),
        readMatches(db.from("matches").select(MATCH_COLUMNS).eq("team2_id", id).order("scheduled_at", { ascending: false }).limit(20)),
      ]);
      return team && { team, squad: squad ?? [], matches: newestFirst([...home, ...away]) };
    },
  });
}

export interface PlayerPage {
  user: { id: string; full_name: string; avatar_url: string | null; username: string | null; location: string | null; playing_role: string | null; batting_hand: string | null; bowling_style: string | null };
  teams: { id: string; name: string; short_name: string | null; logo_url: string | null }[];
  seasons: number[];
  batting: SeasonBatting[];
  bowling: SeasonBowling[];
  fielding: SeasonFielding[];
  /** Newest first: what they did in each match. */
  form: { matchId: string; date: string | null; bat: string | null; bowl: string | null }[];
}

export function usePlayerPage(raw: string) {
  return useQuery({
    queryKey: ["app", "player", raw],
    queryFn: async (): Promise<PlayerPage | null> => {
      const ref = parsePlayerRef(raw);
      if (!ref) return null;
      const db = createClient();
      const { column, value } = playerLookup(ref);
      const user = await read<PlayerPage["user"]>(
        db.from("users").select("id, full_name, avatar_url, username, location, playing_role, batting_hand, bowling_style").eq(column, value).maybeSingle(),
      );
      if (!user) return null;
      const [memberships, stored] = await Promise.all([
        read<{ team: PlayerPage["teams"][number] | null }[]>(
          db.from("team_players").select("id, created_at, team:teams(id, name, short_name, logo_url)").eq("user_id", user.id).order("created_at", { ascending: false }),
        ),
        read<PlayerMatchesRow[]>(db.from("player_matches").select("*").eq("user_id", user.id)),
      ]);
      const records = [...(stored ?? [])].sort((a, b) => String(b.match_date ?? "").localeCompare(String(a.match_date ?? "")));
      const batting = records.flatMap(battingRowsOfPlayerMatch) as unknown as SeasonBatting[];
      const bowling = records.flatMap(bowlingRowsOfPlayerMatch) as unknown as SeasonBowling[];
      const fielding = records.map((r) => {
        const f = (r.fielding ?? {}) as { catches?: number; stumpings?: number; run_outs?: number };
        return { match_id: r.match_id, created_at: r.match_date, catches: f.catches ?? 0, stumpings: f.stumpings ?? 0, run_outs: f.run_outs ?? 0 };
      }) as unknown as SeasonFielding[];
      return {
        user,
        teams: [...new Map((memberships ?? []).flatMap((m) => (m.team ? [[m.team.id, m.team] as const] : []))).values()],
        seasons: seasonsOf(batting, bowling, fielding),
        batting,
        bowling,
        fielding,
        form: records.slice(0, 12).map((r) => ({
          matchId: r.match_id,
          date: r.match_date ?? null,
          bat: battingRowsOfPlayerMatch(r).map((b) => `${b.runs_scored}${b.is_out ? "" : "*"} (${b.balls_faced})`).join(" & ") || null,
          bowl: bowlingRowsOfPlayerMatch(r).filter((b) => (b.balls_bowled ?? 0) > 0).map((b) => `${b.wickets_taken}/${b.runs_conceded}`).join(" & ") || null,
        })),
      };
    },
  });
}

export { seasonFigures };

export interface ClubRow { id: string; name: string; short_name: string | null; location: string | null; logo_url: string | null; description?: string | null; team_count?: number | null; is_public?: boolean | null }
export interface ClubMember { id: string; role: string; user: { id: string; full_name: string; avatar_url: string | null } | null }

export const useClubs = () =>
  useQuery({
    queryKey: ["app", "clubs"],
    queryFn: async () =>
      (await read<ClubRow[]>(createClient().from("clubs").select("id, name, short_name, location, club_type, logo_url, is_public, team_count, name_lower").eq("is_public", true).order("name_lower").limit(60))) ?? [],
  });

export interface ClubPage {
  club: ClubRow;
  teams: { id: string; name: string; short_name: string | null; logo_url: string | null }[];
  matches: Match[];
}

/** Read by the server: a phone may not read the memberships itself. */
const clubMembers = callAction("clubs", "getClubMembers") as (id: string) => Promise<{ members: ClubMember[]; more: boolean } | null>;

export const useClubMembers = (id: string) =>
  useQuery({ queryKey: ["app", "club-members", id], queryFn: () => clubMembers(id) });

export function useClubPage(id: string) {
  return useQuery({
    queryKey: ["app", "club", id],
    queryFn: async (): Promise<ClubPage | null> => {
      const db = createClient();
      const club = await read<ClubRow>(db.from("clubs").select("*").eq("id", id).maybeSingle());
      if (!club) return null;
      // A private club is there for its owner and members only: the server knows who they are.
      if (club.is_public === false && !(await clubMembers(id))) return null;
      const [teams, matches] = await Promise.all([
        read<ClubPage["teams"]>(db.from("teams").select("id, name, short_name, logo_url").eq("club_id", id).order("name").limit(60)),
        readMatches(db.from("matches").select(MATCH_COLUMNS).eq("club_id", id).order("scheduled_at", { ascending: false }).limit(30)),
      ]);
      return { club, teams: teams ?? [], matches };
    },
  });
}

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
