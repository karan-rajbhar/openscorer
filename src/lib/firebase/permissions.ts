import { DATABASE_UNAVAILABLE } from "~/lib/db-errors";
import type { DataSource } from "./datasource";
import { DbQueryError } from "./query-builder";
import { canProduceOverlay as canProduceOverlayOn } from "./rpc/auth-helpers";
import type { ServerClient } from "./server-client";
import {
  CLUB_ADMIN_ROLES,
  leadsTeam,
  mayOrganise,
  mayScoreMatch,
  membershipRunsClub,
  type MatchRights,
} from "./who-may";

/**
 * Permission checks for server actions, over the query builder. (The rpc
 * procedures ask the same over a DataSource in `rpc/auth-helpers.ts`.) The
 * rules themselves are in `who-may.ts`, so a fix reaches every caller.
 */

/** `single()`'s error for "there is none": an answer, not a failure. */
const NO_ROW = "PGRST116";

/**
 * The row a permission check read (null: there is none). A read that failed
 * throws instead: taken as "none" it would tell a scorer they may not score
 * because the database did not answer.
 */
export function answerOf<T>(read: {
  data: T | null;
  error?: { message: string; code?: string } | null;
}): T | null {
  if (read.error && read.error.code !== NO_ROW) {
    console.error("A permission could not be read:", read.error);
    throw new DbQueryError(DATABASE_UNAVAILABLE);
  }
  return read.data;
}

/**
 * The club's owner, or an active owner / admin member. Throws when the
 * database did not answer (see {@link answerOf}). `loaded`: the club, when
 * the caller has read it already.
 */
export async function readClubAdmin(
  db: ServerClient,
  clubId: string | null | undefined,
  userId: string,
  loaded?: { owner_id?: string | null },
): Promise<boolean> {
  if (!clubId) return false;
  const club =
    loaded ??
    answerOf(
      await db.from("clubs").select("owner_id").eq("id", clubId).single(),
    );
  if (club?.owner_id === userId) return true;

  const mem = answerOf(
    await db
      .from("club_memberships")
      .select("id")
      .eq("club_id", clubId)
      .eq("user_id", userId)
      .in("role", CLUB_ADMIN_ROLES)
      .eq("status", "active")
      .maybeSingle(),
  );
  return Boolean(mem);
}

/**
 * {@link readClubAdmin} for a settings screen, where a check that could not
 * be made may answer "no": its person presses the button again. Scoring
 * must not use it: a "no" there gives up on a ball.
 */
export async function isClubAdminOf(
  db: ServerClient,
  clubId: string | null | undefined,
  userId: string,
  loaded?: { owner_id?: string | null },
): Promise<boolean> {
  try {
    return await readClubAdmin(db, clubId, userId, loaded);
  } catch {
    return false;
  }
}

/**
 * Who may score a match (`mayScoreMatch`), from the match already read.
 * Throws when the database did not answer (see {@link answerOf}).
 */
export async function mayScore(
  db: ServerClient,
  match: MatchRights,
  userId: string,
): Promise<boolean> {
  return mayScoreMatch(match, userId, {
    runsClub: (clubId) => readClubAdmin(db, clubId, userId),
    tournament: async (id) =>
      answerOf(
        await db
          .from("tournaments")
          .select("created_by, club_id")
          .eq("id", id)
          .single(),
      ),
  });
}

/** Whether the user organises a tournament (`mayOrganise`). */
export async function organises(
  db: ServerClient,
  tournamentId: string,
  userId: string,
): Promise<boolean> {
  const { data: tournament } = await db
    .from("tournaments")
    .select("created_by, club_id")
    .eq("id", tournamentId)
    .single();
  return mayOrganise(tournament, userId, (clubId) =>
    isClubAdminOf(db, clubId, userId),
  );
}

/**
 * The user's standing in a club: "admin" (its owner, or an active owner /
 * admin member), "member" (any other active member) or null.
 */
export async function clubRoleOf(
  db: ServerClient,
  clubId: string,
  userId: string,
): Promise<"admin" | "member" | null> {
  const [{ data: club }, { data: rows }] = await Promise.all([
    db.from("clubs").select("owner_id").eq("id", clubId).maybeSingle(),
    db
      .from("club_memberships")
      .select("role, status")
      .eq("club_id", clubId)
      .eq("user_id", userId),
  ]);
  if (!club) return null;
  if (club.owner_id === userId) return "admin";
  const active = (rows ?? []).filter((m) => m.status === "active");
  if (active.some(membershipRunsClub)) return "admin";
  return active.length ? "member" : null;
}

/**
 * Who may change a match's club. A club's admins may score and delete its
 * matches, so moving a match into a club needs those rights over it already
 * (`canDeleteMatch`: its creator, or an admin of the club it is in now) and
 * a place in the club it goes to (`joining`: the user's role there;
 * undefined when it goes into no new club). Taking it out of its club, or
 * changing whose stats count, needs the same rights, which that club's
 * admins have.
 */
export function canSetMatchClub(
  canDeleteMatch: boolean,
  joining: "admin" | "member" | null | undefined,
): boolean {
  return canDeleteMatch && joining !== null;
}

/**
 * Who may manage a team or act for it (its squad, details, tournament
 * entries): its creator, captain or vice-captain, or an admin of its club.
 */
export async function canManageTeam(
  db: ServerClient,
  teamId: string,
  userId: string,
): Promise<boolean> {
  const { data: team } = await db
    .from("teams")
    .select("created_by, captain_id, vice_captain_id, club_id")
    .eq("id", teamId)
    .single();
  if (!team) return false;
  if (leadsTeam(team, userId)) return true;
  return isClubAdminOf(db, team.club_id, userId);
}

/** A team in a "Register team" list; `players` tells two of one name apart. */
export interface TeamChoice {
  id: string;
  name: string;
  short_name: string | null;
  players: number;
}

export const teamChoiceOf = (team: Record<string, unknown>): TeamChoice => ({
  id: String(team.id),
  name: String(team.name),
  short_name: (team.short_name as string | null | undefined) ?? null,
  players: Array.isArray(team.roster) ? team.roster.length : 0,
});

/**
 * Every team `canManageTeam` answers yes for, in name order, by indexed
 * queries (never the whole collection).
 */
export async function teamsRunBy(
  db: ServerClient,
  userId: string,
): Promise<TeamChoice[]> {
  // The roster rides on the team document: no read more.
  const COLUMNS = "id, name, short_name, roster";
  const [memberships, owned] = await Promise.all([
    db
      .from("club_memberships")
      .select("club_id")
      .eq("user_id", userId)
      .in("role", CLUB_ADMIN_ROLES)
      .eq("status", "active"),
    db.from("clubs").select("id").eq("owner_id", userId),
  ]);
  const clubIds = new Set<string>([
    ...(memberships.data ?? []).map((m) => String(m.club_id)),
    ...(owned.data ?? []).map((c) => String(c.id)),
  ]);
  const lists = await Promise.all([
    db.from("teams").select(COLUMNS).eq("created_by", userId),
    db.from("teams").select(COLUMNS).eq("captain_id", userId),
    db.from("teams").select(COLUMNS).eq("vice_captain_id", userId),
    clubIds.size
      ? db.from("teams").select(COLUMNS).in("club_id", [...clubIds])
      : { data: [] },
  ]);
  const byId = new Map<string, TeamChoice>();
  for (const { data } of lists) {
    for (const team of (data ?? []) as Record<string, unknown>[]) {
      byId.set(String(team.id), teamChoiceOf(team));
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
}

/**
 * Who may drive a match's overlay graphics: its admins (creator, scorers,
 * club / tournament admins) plus its streamers (`matches.match_streamers`).
 * Streamers cannot score: `is_match_admin` stays false for them.
 *
 * Takes the request's server client (asks `rpc("can_produce_overlay")`) or
 * a DataSource (the predicate in `rpc/auth-helpers.ts`, one copy).
 */
export async function canProduceOverlay(
  db: ServerClient | DataSource,
  matchId: string,
  userId: string,
): Promise<boolean> {
  if ("kind" in db) return canProduceOverlayOn(db, matchId, userId);
  const { data } = await db.rpc<boolean>("can_produce_overlay", {
    p_match_id: matchId,
    p_user_id: userId,
  });
  return data === true;
}
