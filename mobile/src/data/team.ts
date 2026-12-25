import { useQuery } from "@tanstack/react-query";
import { isTryAgain } from "~/app/matches/errors";
import { getTeams, previewMergePlayer } from "~/app/teams/actions";
import type { TeamViewerInfo } from "~/app/teams/team-viewer";
import { useAuth } from "~/lib/auth";
import { createClient } from "~/lib/firebase/client";
import { prefixSearch } from "~/lib/firebase/search";
import { keysetPage, PAGE_SIZE, parseCursor } from "~/lib/keyset";
import { FINISHED_STATUSES, teamRecordFromCounts } from "~/lib/team-record";
import { callAction } from "../bridge/call-action";
import type { Compared } from "../teams/team";
import { SLOW, useNames, type Listed } from "./list-query";
import { read } from "./pages";

/** What the teams' pages read. */

export interface TeamRow { id: string; name: string; short_name: string | null; logo_url: string | null; created_by?: string | null; club?: { id: string; name: string } | null; name_lower?: string }

const ROW = "id, name, short_name, logo_url, created_by, club:clubs(id, name)";

/** All teams by name, a page at a time. */
export async function readTeams(after: string | null): Promise<Listed<TeamRow>> {
  const rows = await read<TeamRow[]>(createClient().from("teams").select(`${ROW}, name_lower`).order("name_lower").keyset(parseCursor(after)).limit(PAGE_SIZE + 1));
  return { ...keysetPage(rows ?? [], (t) => t.name_lower ?? ""), cut: false };
}

/** Among all teams there are. */
export async function findTeams(words: string): Promise<Listed<TeamRow>> {
  const { data, error } = await prefixSearch(createClient(), "teams", words, ROW, PAGE_SIZE);
  if (error) throw new Error(error);
  return { rows: data as unknown as TeamRow[], next: null, cut: data.length >= PAGE_SIZE };
}

/** All teams, or those with these words in their name. */
export const useTeams = (words: string) => useNames("teams", words, words ? () => findTeams(words) : readTeams);

/** Those this person made, leads or plays in. */
export function useMyTeams() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["app", "teams", "mine", user?.id ?? null],
    queryFn: async () => {
      const { data, error } = await getTeams({ mine: true });
      if (error) throw new Error(error);
      return data as unknown as (TeamRow & { player_count?: number })[];
    },
    enabled: Boolean(user),
    ...SLOW,
  });
}

export interface Team extends TeamRow { description: string | null; club_id: string | null; primary_color: string | null; secondary_color: string | null }
export interface SquadPlayer {
  id: string;
  user_id: string;
  role_in_team: string | null;
  jersey_number: number | null;
  batting_order: number | null;
  user: { id: string; full_name: string; avatar_url: string | null; username: string | null } | null;
}
export interface TeamPage { team: Team; squad: SquadPlayer[] }

/** The squad through its team, whose document holds a copy: two reads, not two for each player. */
export async function loadTeam(id: string): Promise<TeamPage | null> {
  const found = await read<Team & { squad: SquadPlayer[] }>(
    createClient().from("teams").select(`
      id, name, short_name, logo_url, description, club_id, primary_color, secondary_color, club:clubs(id, name),
      squad:team_players(id, user_id, role_in_team, jersey_number, batting_order, user:users(id, full_name, avatar_url, username))
    `).eq("id", id).maybeSingle(),
  );
  if (!found) return null;
  const { squad, ...team } = found;
  return { team, squad };
}

export const useTeam = (id: string) => useQuery({ queryKey: ["app", "team", id], queryFn: () => loadTeam(id) });

const viewerOf = callAction("teams", "getTeamViewer") as (id: string) => Promise<TeamViewerInfo>;

export const VISITOR: TeamViewerInfo = { manages: false, claims: {} };

/** What this person may do here; undefined while it is asked. No answer makes them a visitor. `about`: a player, who may have been added since: not known here, they are asked about anew. */
export function useTeamViewer(id: string, about?: string): TeamViewerInfo | undefined {
  const { user, loading } = useAuth();
  const { data, isError } = useQuery({
    queryKey: ["app", "team-viewer", id, user?.id ?? null],
    queryFn: () => viewerOf(id),
    enabled: Boolean(user),
    refetchOnMount: (query) => (about && !(query.state.data as TeamViewerInfo | undefined)?.claims[about] ? "always" : true),
  });
  if (!user) return loading ? undefined : VISITOR;
  return data ?? (isError ? VISITOR : undefined);
}

/** Before one player is merged into another. A no is an answer; a database that gave none is asked again. */
export async function compareTwo(teamId: string, from: string, to: string): Promise<Compared> {
  const { data, error } = await previewMergePlayer(teamId, from, to);
  if (data) return data;
  const refused = error ?? "These players could not be compared";
  if (isTryAgain(refused)) throw new Error(refused);
  return { refused };
}

const SIDES = ["team1_id", "team2_id"] as const;

/** Played, won and lost in all its matches, counted by the database: a few reads, however many there are. */
export async function countRecord(id: string) {
  const finished = (side: string) => createClient().from("matches").select("id", { count: "exact", head: true }).eq(side, id).in("status", FINISHED_STATUSES);
  const count = async (narrow: (q: ReturnType<typeof finished>) => ReturnType<typeof finished> = (q) => q) => {
    const sides = await Promise.all(SIDES.map((side) => narrow(finished(side))));
    const failed = sides.find((s) => s.error)?.error;
    if (failed) throw new Error(failed.message);
    return sides.reduce((sum, s) => sum + (s.count ?? 0), 0);
  };
  const [played, won, decided] = await Promise.all([count(), count((q) => q.eq("winning_team_id", id)), count((q) => q.gt("winning_team_id", ""))]);
  return teamRecordFromCounts({ played, won, decided });
}

/** `on`: once a page has not read all of its matches, and cannot add them up itself. */
export const useTeamRecord = (id: string, on: boolean) => useQuery({ queryKey: ["app", "team-record", id], queryFn: () => countRecord(id), enabled: on });
