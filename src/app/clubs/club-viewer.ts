import "server-only";
import { revalidatePath } from "next/cache";
import {
  clubMilestonesOf,
  type ClubMilestoneAggregates,
  type ClubMilestoneFigures,
  type MilestoneMatch,
} from "~/lib/firebase/club-milestones";
import {
  freshenOpenInnings,
  type ScopeMatch,
} from "~/lib/firebase/leaderboards";
import { isOpenClubInvite } from "~/lib/firebase/rpc/access";
import {
  attachMatchTeams,
  MATCH_TEAM_COLUMNS,
} from "~/lib/firebase/team-snapshot";
import { clubViewer } from "./[id]/club-view";

/**
 * What the phone apps' club page needs the server for: who is looking, the
 * club's figures, and two settings the website has no switch for.
 */

export interface ClubInvite {
  id: string;
  email: string;
  created_at: string | null;
}

export interface ClubViewerInfo {
  isOwner: boolean;
  isAdmin: boolean;
  isMember: boolean;
  /** Present members. */
  members: number;
  /** Invitations nobody has taken up yet, newest first; for admins only. */
  invites: ClubInvite[];
}

const viewerOf = async (clubId: unknown) =>
  typeof clubId === "string" ? clubViewer(clubId) : null;

/**
 * What the person asking is to a club. Null for a club that is not there or
 * that they may not see, as on the club's page.
 */
export async function getClubViewer(
  clubId: string,
): Promise<ClubViewerInfo | null> {
  const viewer = await viewerOf(clubId);
  if (!viewer) return null;
  const { db, club, isOwner, isAdmin, isMember } = viewer;
  const [{ count }, { data: invites }] = await Promise.all([
    db
      .from("club_memberships")
      .select("id", { count: "exact", head: true })
      .eq("club_id", club.id)
      .eq("status", "active"),
    isAdmin
      ? db
          .from("club_invitations")
          .select("id, email, status, expires_at, created_at")
          .eq("club_id", club.id)
      : Promise.resolve({ data: [] }),
  ]);
  return {
    isOwner,
    isAdmin,
    isMember,
    members: count ?? 0,
    invites: (invites ?? [])
      .filter((i) => i.email && isOpenClubInvite(i))
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
      .map((i) => ({
        id: i.id,
        email: i.email!,
        created_at: i.created_at ?? null,
      })),
  };
}

/** What the live matches are read with: their innings count from fresh. */
const LIVE_COLUMNS = `
  id, status, scheduled_at, club_side, summary_runs, summary_wickets,
  ${MATCH_TEAM_COLUMNS},
  innings(id, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs, is_completed)
`;

/**
 * A club in figures, as its Stats tab on the website has them: matches,
 * runs, wickets and the highest total. Null when there are none to give.
 */
export async function getClubFigures(
  clubId: string,
): Promise<ClubMilestoneFigures | null> {
  const viewer = await viewerOf(clubId);
  if (!viewer) return null;
  const { db, club } = viewer;
  const { data: rows } = await db
    .from("matches")
    .select(LIVE_COLUMNS)
    .eq("club_id", club.id)
    .eq("status", "live");
  const live = (await attachMatchTeams(
    db,
    rows ?? [],
  )) as unknown as MilestoneMatch[];
  const [{ data: sums }] = await Promise.all([
    db.rpc<ClubMilestoneAggregates>("club_milestones", {
      p_club_id: club.id,
      p_live_count: live.length,
    }),
    freshenOpenInnings(db, live as unknown as ScopeMatch[]),
  ]);
  if (!sums?.matches) return null;
  return clubMilestonesOf(
    { ...sums, top: await attachMatchTeams(db, sums.top) },
    live,
  );
}

/** The club's admin asking, or what to tell anybody else. */
async function adminOf(clubId: unknown) {
  const viewer = await viewerOf(clubId);
  return viewer?.isAdmin
    ? { viewer, error: null }
    : { viewer: null, error: "Only the club's admins can change this" };
}

/** Whether everybody sees the club's page, or its members only. */
export async function setClubVisibility(
  clubId: string,
  isPublic: boolean,
): Promise<{ error: string | null }> {
  if (typeof isPublic !== "boolean") return { error: "Choose who sees the club" };
  const { viewer, error } = await adminOf(clubId);
  if (!viewer) return { error };
  const { error: failed } = await viewer.db
    .from("clubs")
    .update({ is_public: isPublic, updated_at: new Date().toISOString() })
    .eq("id", viewer.club.id);
  if (failed) return { error: failed.message };
  revalidatePath(`/clubs/${viewer.club.id}`);
  revalidatePath("/clubs");
  return { error: null };
}

/** Makes one of the club's seasons the current one. */
export async function setCurrentSeason(
  clubId: string,
  seasonId: string,
): Promise<{ error: string | null }> {
  const { viewer, error } = await adminOf(clubId);
  if (!viewer) return { error };
  const { db, club } = viewer;
  const { data } = await db
    .from("club_seasons")
    .select("id, is_current")
    .eq("club_id", club.id);
  const seasons = data ?? [];
  if (!seasons.some((s) => s.id === seasonId)) {
    return { error: "That season is no longer there" };
  }
  // The new one first: should the second write fail, there are two for a
  // moment, not none.
  const { error: failed } = await db
    .from("club_seasons")
    .update({ is_current: true })
    .eq("id", seasonId);
  if (failed) return { error: failed.message };
  const before = seasons
    .filter((s) => s.is_current && s.id !== seasonId)
    .map((s) => s.id);
  if (before.length) {
    await db
      .from("club_seasons")
      .update({ is_current: false })
      .in("id", before);
  }
  revalidatePath(`/clubs/${club.id}`);
  return { error: null };
}
