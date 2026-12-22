/**
 * Permission predicates, ported from the `is_*` SQL helper functions.
 * They run on any DataSource (server or browser); the rules themselves are
 * in `../who-may.ts`.
 */

import type { DataSource } from "../datasource";
import type {
  ClubMembershipsRow,
  ClubsRow,
  MatchesRow,
  TournamentsRow,
} from "../types";
import {
  mayDeleteMatch,
  mayOrganise,
  mayScoreMatch,
  membershipRunsClub,
  type RightsReads,
} from "../who-may";

export async function isClubAdmin(
  ds: DataSource,
  clubId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!clubId || !userId) return false;
  const club = (await ds.getById(
    "clubs",
    clubId,
  )) as unknown as ClubsRow | null;
  if (club?.owner_id === userId) return true;
  const memberships = await ds.query("club_memberships", [
    { field: "club_id", op: "==", value: clubId },
    { field: "user_id", op: "==", value: userId },
  ]);
  return (memberships as unknown as ClubMembershipsRow[]).some(
    membershipRunsClub,
  );
}

/** What the rules read, from `ds`. */
const readsOf = (ds: DataSource, userId: string): RightsReads => ({
  runsClub: (clubId) => isClubAdmin(ds, clubId, userId),
  tournament: async (id) =>
    (await ds.getById("tournaments", id)) as unknown as TournamentsRow | null,
});

export async function isClubMember(
  ds: DataSource,
  clubId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!clubId || !userId) return false;
  const club = (await ds.getById(
    "clubs",
    clubId,
  )) as unknown as ClubsRow | null;
  if (club?.owner_id === userId) return true;
  const memberships = await ds.query("club_memberships", [
    { field: "club_id", op: "==", value: clubId },
    { field: "user_id", op: "==", value: userId },
  ]);
  return memberships.some((m) => m.status === "active");
}

export async function isTeamMember(
  ds: DataSource,
  teamId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!teamId || !userId) return false;
  const rows = await ds.query("team_players", [
    { field: "team_id", op: "==", value: teamId },
    { field: "user_id", op: "==", value: userId },
  ]);
  return rows.length > 0;
}

/** A tournament's organisers: its creator and the admins of its club. */
export async function isTournamentOrganiser(
  ds: DataSource,
  tournamentId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!tournamentId || !userId) return false;
  const reads = readsOf(ds, userId);
  return mayOrganise(
    await reads.tournament(tournamentId),
    userId,
    reads.runsClub,
  );
}

/**
 * Who may delete a match: stricter than scoring. The match creator, admins
 * of the match's club, and for tournament matches the tournament creator
 * and admins of the tournament's club. Co-scorers listed in `match_admins`
 * may score but not delete.
 */
export async function canDeleteMatch(
  ds: DataSource,
  matchId: string | null | undefined,
  userId: string | null | undefined,
  loaded?: Pick<MatchesRow, "created_by" | "club_id" | "tournament_id"> | null,
): Promise<boolean> {
  if (!matchId || !userId) return false;
  const match =
    loaded ??
    ((await ds.getById("matches", matchId)) as unknown as MatchesRow | null);
  if (!match) return false;
  return mayDeleteMatch(match, userId, readsOf(ds, userId));
}

/** Who may score a match: its scorers, and whoever may delete it. */
export async function isMatchAdmin(
  ds: DataSource,
  matchId: string | null | undefined,
  userId: string | null | undefined,
  loaded?: Pick<
    MatchesRow,
    "created_by" | "match_admins" | "club_id" | "tournament_id"
  > | null,
): Promise<boolean> {
  if (!matchId || !userId) return false;
  const match =
    loaded ??
    ((await ds.getById("matches", matchId)) as unknown as MatchesRow | null);
  if (!match) return false;
  return mayScoreMatch(match, userId, readsOf(ds, userId));
}

/**
 * Who may drive a match's overlay graphics (control room, producer
 * commands, remote tokens, putting it on a stream channel): its admins
 * ({@link isMatchAdmin}) plus its streamers (`match_streamers`). Streamers
 * may not score: `isMatchAdmin` stays false for them.
 */
export async function canProduceOverlay(
  ds: DataSource,
  matchId: string | null | undefined,
  userId: string | null | undefined,
  loaded?: MatchesRow | null,
): Promise<boolean> {
  if (!matchId || !userId) return false;
  const match =
    loaded ??
    ((await ds.getById("matches", matchId)) as unknown as MatchesRow | null);
  if (!match) return false;
  if ((match.match_streamers ?? []).includes(userId)) return true;
  return isMatchAdmin(ds, matchId, userId, match);
}
