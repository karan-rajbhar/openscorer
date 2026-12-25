import "server-only";
import { isClubAdminOf } from "~/lib/firebase/permissions";
import { createServerClient } from "~/lib/firebase/server";
import { leadsTeam, mayDeleteTeam } from "~/lib/firebase/who-may";
import { squadClaims, type PlayerClaim } from "~/lib/squad-claims";

export interface TeamViewerInfo {
  /** Its creator, captain, vice-captain, or an admin of its club. */
  manages: boolean;
  /** Made it or runs its club (`mayDeleteTeam`): out of its squad too. */
  owns?: boolean;
  /** Squad players without an account, for those who manage the team. */
  claims: Record<string, PlayerClaim>;
}

const VISITOR: TeamViewerInfo = { manages: false, claims: {} };

/**
 * What the person asking may do with a team, for the phone apps (the
 * website's page works it out as it renders). The players' emails stay
 * here: only a masked form leaves.
 */
export async function getTeamViewer(teamId: string): Promise<TeamViewerInfo> {
  if (typeof teamId !== "string" || !/^[\w-]{1,64}$/.test(teamId)) return VISITOR;
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return VISITOR;
  const { data: team } = await db
    .from("teams")
    .select("created_by, captain_id, vice_captain_id, club_id")
    .eq("id", teamId)
    .maybeSingle();
  const owns = await mayDeleteTeam(team, user.id, (clubId) =>
    isClubAdminOf(db, clubId, user.id),
  );
  if (!owns && !leadsTeam(team, user.id)) return VISITOR;
  const { data: squad } = await db
    .from("team_players")
    .select("user_id")
    .eq("team_id", teamId);
  const ids = [...new Set((squad ?? []).map((p) => p.user_id).filter(Boolean))];
  if (!ids.length) return { manages: true, owns, claims: {} };
  const [{ data: profiles }, { data: privates }] = await Promise.all([
    db.from("users").select("id, is_placeholder").in("id", ids),
    db.from("users_private").select("id, email").in("id", ids),
  ]);
  return {
    manages: true,
    owns,
    claims: squadClaims(profiles ?? [], privates ?? []),
  };
}
