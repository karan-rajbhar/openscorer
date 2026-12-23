import "server-only";
import {
  clubViewer,
  MEMBER_COLUMNS,
  MEMBER_PAGE,
  shownCount,
  type MemberRow,
} from "./[id]/club-view";

/**
 * A club's present members, for the phone apps: a phone may not read the
 * memberships itself (`firestore.rules`). Null for a club that is not there
 * or that this person may not see, as on the club's page. Its admins manage
 * them, so they get everyone; anybody else a page, or as many as `shown`.
 */
export async function getClubMembers(
  clubId: string,
  shown?: number,
): Promise<{ members: MemberRow[]; more: boolean } | null> {
  const viewer = typeof clubId === "string" ? await clubViewer(clubId) : null;
  if (!viewer) return null;
  const present = viewer.db
    .from("club_memberships")
    .select(MEMBER_COLUMNS)
    .eq("club_id", viewer.club.id)
    .eq("status", "active")
    .order("joined_at", { ascending: true });
  const limit = viewer.isAdmin
    ? Infinity
    : shownCount(String(shown), MEMBER_PAGE);
  const { data, error } = await (viewer.isAdmin
    ? present
    : present.limit(limit + 1));
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as MemberRow[];
  return { members: rows.slice(0, limit), more: rows.length > limit };
}
