import { useQuery } from "@tanstack/react-query";
import { getRegistrableTeams } from "~/app/tournaments/actions";
import { getTournamentScorers } from "~/app/tournaments/scorers";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { useAuth } from "~/lib/auth";
import { createClient } from "~/lib/firebase/client";
import { prefixSearch } from "~/lib/firebase/search";
import { useUserManagedClubsQuery } from "~/lib/hooks/useMatchQueries";
import { byPitch } from "~/lib/match-groups";
import type { Match } from "~/lib/match-types";
import { hasMissedResult } from "~/lib/table-check";
import { byEntry, tableMatches, withGroups } from "~/lib/tournament-scheduler";
import { inTableOrder } from "~/lib/tournament-standings";
import { callAction } from "../bridge/call-action";
import { SLOW } from "./list-query";
import { MATCH_COLUMNS, read, readMatches } from "./pages";

/** What the app's tournament pages read, with the site's own client and columns. */

export interface TournamentRow {
  id: string;
  name: string;
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  venue: string | null;
  match_format: string | null;
  tournament_format: string | null;
  overs_per_innings: number | null;
  created_by?: string | null;
}

const ROW = "id, name, status, start_date, end_date, venue, match_format, tournament_format, overs_per_innings, created_by";

/** The list holds the latest of them; older ones are found by their name. */
export const LISTED = 60;

export const useTournaments = (on: boolean) =>
  useQuery({
    queryKey: ["app", "tournaments"],
    queryFn: async () => (await read<TournamentRow[]>(createClient().from("tournaments").select(ROW).order("start_date", { ascending: false }).limit(LISTED))) ?? [],
    enabled: on,
    ...SLOW,
  });

/** By name, among all there are. */
export const useTournamentSearch = (typed: string) =>
  useQuery({
    queryKey: ["app", "tournaments", "search", typed],
    queryFn: async () => (await read<TournamentRow[]>(prefixSearch(createClient(), "tournaments", typed, ROW, 20))) ?? [],
    enabled: typed.length >= 2,
  });

/** Those this person made, and those of the clubs they run. */
export function useMyTournaments(on: boolean) {
  const { user } = useAuth();
  const clubs = useUserManagedClubsQuery(on ? user?.id : undefined);
  const ids = clubs.data?.map((c) => c.id).slice(0, 30);
  const query = useQuery({
    queryKey: ["app", "tournaments", "mine", user?.id, ids],
    queryFn: async () => {
      const from = () => createClient().from("tournaments").select(ROW);
      const [made, ofClubs] = await Promise.all([
        read<TournamentRow[]>(from().eq("created_by", user?.id ?? "")),
        ids?.length ? read<TournamentRow[]>(from().in("club_id", ids)) : null,
      ]);
      return [...new Map([...(made ?? []), ...(ofClubs ?? [])].map((t) => [t.id, t])).values()];
    },
    enabled: on && Boolean(user && ids),
    ...SLOW,
  });
  return { ...query, rows: (user && query.data) || [], loading: clubs.isLoading || query.isLoading };
}

export interface PageTeam { id: string; name: string; short_name: string | null; logo_url: string | null }

export interface Standing {
  id: string;
  team_id: string;
  matches_played: number;
  wins: number;
  losses: number;
  ties: number;
  draws?: number | null;
  no_results: number;
  points: number;
  net_run_rate: number | null;
  points_adjustment?: number | null;
  adjustment_reason?: string | null;
  qualification_status?: string | null;
  updated_at?: string | null;
  team?: PageTeam | null;
}

/** A team in the tournament, or one that asked to be. */
export interface Entry {
  id: string;
  team_id: string;
  status: string | null;
  registered_at: string | null;
  team: (PageTeam & { team_players?: { count: number }[] | null; captain?: { full_name: string | null } | null }) | null;
}

/** A match with its place in the tournament. */
export type CupMatch = Match & { stage?: string | null; round?: number | null; group_name?: string | null; created_at?: string | null };

export interface TournamentPage {
  tournament: TournamentRow & {
    description: string | null;
    custom_overs?: number | null;
    match_days?: number | null;
    wickets_per_innings?: number | null;
    last_man_stands?: boolean | null;
    season_id?: string | null;
    club_id: string | null;
    auction_status?: "setup" | "live" | "paused" | "finished" | null;
    knockout_seeds?: string[] | null;
    knockout_made_at?: string | null;
    /** Who scores all its matches, besides the organisers. */
    scorer_ids?: string[] | null;
    club: { id: string; name: string } | null;
  };
  table: Standing[];
  entries: Entry[];
  /** The first to be played first. */
  matches: CupMatch[];
}

const catchUpTable = callAction("tournaments", "catchUpTable") as (id: string) => Promise<boolean>;

/** Kept with the lists of matches: when a live one ends they are all read again, and the table with them. */
export const tournamentKey = (id: string) => ["matches", "tournament", id] as const;

/** Told each time and not when it is read: a match that is put in later (`putMatch`) comes without its group. */
const inGroups = (d: TournamentPage | null) => d && { ...d, matches: withGroups(byPitch(d.matches)) };

/** The page in front keeps it fresh (`useKeptFresh`): behind the scoring page it would be read for nobody. */
export function useTournamentPage(id: string) {
  return useQuery({
    queryKey: tournamentKey(id),
    queryFn: async (): Promise<TournamentPage | null> => {
      const db = createClient();
      const tournament = await read<TournamentPage["tournament"]>(db.from("tournaments").select("*, club:clubs(id, name)").eq("id", id).maybeSingle());
      if (!tournament) return null;
      const readTable = () => read<Standing[]>(db.from("tournament_standings").select("*").eq("tournament_id", id));
      const [stored, entries, matches] = await Promise.all([
        readTable(),
        read<Entry[]>(db.from("tournament_registrations").select("*, team:teams(id, name, short_name, logo_url, team_players(count), captain:users!teams_captain_id_fkey(full_name))").eq("tournament_id", id)),
        readMatches(db.from("matches").select(`${MATCH_COLUMNS}, stage, round, group_name, created_at, wickets_per_innings, last_man_stands, dls_revision, umpire1_name, umpire2_name`).eq("tournament_id", id).order("scheduled_at", { ascending: true })),
      ]);
      // A result whose update of the table failed: the server puts it in.
      const behind = hasMissedResult(stored ?? [], tableMatches(tournament, matches)) && (await catchUpTable(id).catch(() => false));
      const table = (behind ? await readTable() : stored) ?? [];
      // The table's teams have come already: with their entry, or with a match of a side that plays without one.
      const sides = [...matches.flatMap((m) => [m.team1, m.team2]), ...(entries ?? []).map((e) => e.team)].flatMap((t) => t ?? []);
      const teams = new Map(sides.map(({ id: teamId, name, short_name = null, logo_url = null }) => [teamId, { id: teamId, name, short_name, logo_url }] as const));
      return {
        tournament,
        table: inTableOrder(table.map((r) => ({ ...r, team: teams.get(r.team_id) ?? null }))),
        entries: (entries ?? []).sort(byEntry),
        matches: matches as CupMatch[],
      };
    },
    select: inGroups,
    ...SLOW,
  });
}

const getTournamentViewer = callAction("tournaments", "getTournamentViewer") as (id: string) => Promise<TournamentViewer | null>;

const VISITOR: TournamentViewer = { organiser: false, teams: [], seasons: [] };

/** What the server says about who is looking. Kept fresh as the page is. */
export function useViewerQuery(id: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["app", "tournament-viewer", id, user?.id],
    queryFn: () => getTournamentViewer(id),
    enabled: Boolean(user),
    ...SLOW,
  });
}

/** Who is looking. A visitor until the server says more, and when it cannot be asked. */
export const useTournamentViewer = (id: string): TournamentViewer => useViewerQuery(id).data ?? VISITOR;

/** The teams an organiser may put in. */
export const useRegistrableTeams = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ["app", "registrable", id],
    queryFn: async () => {
      const { data, error } = await getRegistrableTeams(id);
      if (error) throw new Error(error);
      return data;
    },
    enabled,
  });

/** The names of those (`scorer_ids`). */
export const useTournamentScorers = (id: string) =>
  useQuery({
    queryKey: ["app", "tournament-scorers", id],
    queryFn: async () => {
      const { data, error } = await getTournamentScorers(id);
      if (!data) throw new Error(error ?? "Not found");
      return data;
    },
  });
