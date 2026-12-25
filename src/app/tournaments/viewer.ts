import "server-only";
import { teamsRunBy, type TeamChoice } from "~/lib/firebase/permissions";
import { hasMissedResult } from "~/lib/table-check";
import { tableMatches } from "~/lib/tournament-scheduler";
import { isTournamentId, loadTournamentViewer } from "./[id]/tournament-view";

export interface TournamentViewer {
  organiser: boolean;
  /** The teams a visitor may ask a place for; an organiser's list comes with `getRegistrableTeams`. */
  teams: TeamChoice[];
  /** The club's seasons, for an organiser to choose from. */
  seasons: { id: string; name: string }[];
}

/**
 * What the person asking may do on a tournament's page, for the phone apps
 * (the website's page works it out as it renders). Null: signed out, or no
 * such tournament.
 */
export async function getTournamentViewer(
  tournamentId: string,
): Promise<TournamentViewer | null> {
  if (typeof tournamentId !== "string" || !isTournamentId(tournamentId)) return null;
  const { db, user, tournament, isOrganiser } = await loadTournamentViewer(tournamentId);
  if (!user || !tournament) return null;
  if (!isOrganiser) {
    return { organiser: false, teams: await teamsRunBy(db, user.id), seasons: [] };
  }
  const { data: seasons } = tournament.club_id
    ? await db
        .from("club_seasons")
        .select("id, name")
        .eq("club_id", tournament.club_id)
        .order("created_at", { ascending: false })
    : { data: [] };
  return { organiser: true, teams: [], seasons: (seasons ?? []) as TournamentViewer["seasons"] };
}

/**
 * Puts a result in the points table that its own update missed, as the
 * website's page does before it shows the table. Asked by an app that sees
 * one missing; checked here again, so asking for nothing changes nothing.
 * True when the table was worked out again.
 */
export async function catchUpTable(tournamentId: string): Promise<boolean> {
  if (typeof tournamentId !== "string" || !isTournamentId(tournamentId)) return false;
  const { db, tournament } = await loadTournamentViewer(tournamentId);
  const [{ data: rows, error }, { data: matches }] = await Promise.all([
    db.from("tournament_standings").select("*").eq("tournament_id", tournamentId),
    db
      .from("matches")
      .select("id, status, team1_id, team2_id, winning_team_id, result_type, actual_end_time, stage, created_at")
      .eq("tournament_id", tournamentId),
  ]);
  if (error || !hasMissedResult(rows ?? [], tableMatches(tournament ?? {}, matches ?? []))) return false;
  const { error: failed } = await db.rpc("recalculate_tournament_standings", {
    p_tournament_id: tournamentId,
  });
  if (failed) console.error("The points table is behind:", failed);
  return !failed;
}
