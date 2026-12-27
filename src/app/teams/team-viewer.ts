import "server-only";
import type { NamedTeam } from "~/lib/claims/types";
import { isClubAdminOf } from "~/lib/firebase/permissions";
import { createServerClient } from "~/lib/firebase/server";
import type { ServerClient } from "~/lib/firebase/server-client";
import { leadsTeam, mayDeleteTeam } from "~/lib/firebase/who-may";
import { squadClaims, type PlayerClaim } from "~/lib/squad-claims";

export interface TeamViewerInfo {
  /** Its creator, captain, vice-captain, or an admin of its club. */
  manages: boolean;
  /** Made it or runs its club (`mayDeleteTeam`): out of its squad too. */
  owns?: boolean;
  /** Squad players without an account, for those who manage the team. */
  claims: Record<string, PlayerClaim>;
  /** Of these, the ones another team has a say over (`rpc/whose-player.ts`): the team they are from. */
  guests?: Record<string, NamedTeam>;
}

const VISITOR: TeamViewerInfo = { manages: false, claims: {} };

/**
 * Of a squad, for whoever runs the team: who has no account yet, and whose
 * the guests are. The players' emails stay here: only a masked form leaves,
 * and none of a player another team has invited.
 */
export async function withoutAccount(
  db: ServerClient,
  squad: readonly { user_id: string; guest?: boolean | null }[],
): Promise<Pick<TeamViewerInfo, "claims" | "guests">> {
  const ids = [...new Set(squad.map((p) => p.user_id).filter(Boolean))];
  if (!ids.length) return { claims: {} };
  const taken = squad.filter((p) => p.guest === true).map((p) => p.user_id);
  const [{ data: profiles }, { data: privates }, guests] = await Promise.all([
    db.from("users").select("id, is_placeholder").in("id", ids),
    db.from("users_private").select("id, email").in("id", ids),
    taken.length
      ? db.rpc<Record<string, NamedTeam>>("players_of_others", { p_user_ids: taken }).then((r) => r.data)
      : null,
  ]);
  const claims = squadClaims(profiles ?? [], privates ?? []);
  for (const id of taken) {
    if (claims[id] && (!guests || guests[id])) claims[id] = { state: "placeholder" };
  }
  return { claims, guests: guests ?? {} };
}

/**
 * What the person asking may do with a team, for the phone apps (the
 * website's page works it out as it renders).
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
    .select("user_id, guest")
    .eq("team_id", teamId);
  return { manages: true, owns, ...(await withoutAccount(db, squad ?? [])) };
}
