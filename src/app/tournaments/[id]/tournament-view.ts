import "server-only";
import { cache } from "react";
import { createServerClient } from "~/lib/firebase/server";
import { MATCH_TEAM_COLUMNS } from "~/lib/firebase/team-snapshot";

/** What the tournament page's layout and its tab page share. */

const TOURNAMENT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isTournamentId = (id: string) => TOURNAMENT_ID.test(id);

export const TOURNAMENT_MATCH_COLUMNS = `
                id, title, match_format, overs_per_innings, innings_per_side, days, current_day, play_break, status, venue, scheduled_at, actual_end_time,
                umpire1_name, umpire2_name, result_type, win_margin, win_margin_type, result_description, winning_team_id,
                ${MATCH_TEAM_COLUMNS},
                innings(id, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs, is_completed, declared, follow_on)
            `;

/** The tournament: read once per request, by the page and its title. */
export const loadTournament = cache(async (id: string) => {
  const db = await createServerClient();
  return (
    db
      .from("tournaments")
      // owner_id: the club admin check below needs no second club read.
      .select("*, club:clubs(id, name, short_name, owner_id)")
      .eq("id", id)
      .single()
  );
});

type Db = Awaited<ReturnType<typeof createServerClient>>;

/**
 * Whether `userId` organises the tournament: its creator, or an admin of
 * its club (the owner from the club the tournament was read with, else an
 * active owner / admin membership: 1 read).
 */
export async function organisesTournament(
  db: Db,
  tournament: {
    created_by: string;
    club_id: string | null;
    club?: unknown;
  },
  userId: string,
): Promise<boolean> {
  if (tournament.created_by === userId) return true;
  if (!tournament.club_id) return false;
  const club = tournament.club as { owner_id?: string | null } | null;
  if (club?.owner_id === userId) return true;
  const { data: membership } = await db
    .from("club_memberships")
    .select("id")
    .eq("club_id", tournament.club_id)
    .eq("user_id", userId)
    .in("role", ["owner", "admin"])
    .eq("status", "active")
    .maybeSingle();
  return !!membership;
}

/**
 * Who is looking at the tournament, for a tab's page: a tab renders
 * without the layout, so it checks for itself.
 */
export const loadTournamentViewer = cache(async (id: string) => {
  const db = await createServerClient();
  const [
    { data: tournament },
    {
      data: { user },
    },
  ] = await Promise.all([loadTournament(id), db.auth.getUser()]);
  const isOrganiser =
    !!user &&
    !!tournament &&
    (await organisesTournament(db, tournament, user.id));
  return { db, user, tournament, isOrganiser };
});
