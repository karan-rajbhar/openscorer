/**
 * Who may sign in (anyone with a Google account), and invites: they no
 * longer open the door, but still make the person they name a scorer,
 * streamer, auction owner or club member at their next sign-in. Only pending
 * invites count: accepted ones are used up and revoked ones are withdrawn.
 */

import type { DataSource } from "../datasource";
import { DbQueryError, newId } from "../query-builder";
import { runScoringTransaction } from "../scoring/tx";
import { derivedFieldsDataSource } from "../derived-fields";
import type {
  ClubInvitationsRow,
  ClubMembershipsRow,
  InvitationsRow,
  MatchesRow,
  UsersRow,
} from "../types";
import { normaliseEmail, userIdsByEmail } from "../user-private";
import { acceptOwnerInvite } from "~/lib/auction/owner-invites";
import { assertMayAdd } from "~/lib/blocks/store";
import { isMatchAdmin, isTournamentOrganiser } from "./auth-helpers";
import {
  addToPendingInvite,
  changeMatchStreamer,
  isWaiting,
  type InviteList,
} from "./streamers";
import { changeTournamentScorer, ORGANISERS_ONLY } from "./tournament-scorers";

export { canSignIn } from "../can-sign-in";

/**
 * Makes `userId` a scorer of a match, or no longer one; the match's creator
 * always is. In a transaction, on the list as it is then: written from a
 * list read earlier, a scorer removed in between came back. `by`: who asks,
 * who must still be one of its scorers themselves.
 */
export async function changeMatchScorer(
  ds: DataSource,
  matchId: string,
  userId: string,
  scores: boolean,
  by?: string | null,
): Promise<void> {
  await runScoringTransaction({ ds }, async (t) => {
    const match = await t.doc<MatchesRow>("matches", matchId);
    if (by !== undefined && !(await isMatchAdmin(ds, matchId, by, match))) {
      throw new DbQueryError("not_authorized", "42501");
    }
    if (!match || match.created_by === userId) return;
    const admins = match.match_admins ?? [];
    if (admins.includes(userId) === scores) return;
    if (scores && by) await assertMayAdd(t, by, userId);
    t.patch("matches", matchId, {
      match_admins: scores
        ? [...admins, userId]
        : admins.filter((id) => id !== userId),
      updated_at: new Date().toISOString(),
    });
  });
}

/** A club invite that still counts: pending and not expired. */
export function isOpenClubInvite(
  invite: Pick<ClubInvitationsRow, "status" | "expires_at">,
  now = Date.now(),
): boolean {
  return (
    invite.status === "pending" &&
    (!invite.expires_at || new Date(invite.expires_at).getTime() > now)
  );
}

/**
 * Makes `uid` an active member of every club whose open invite names this
 * email, and marks those invites accepted. A membership the user already
 * has keeps its role (a left one is reactivated).
 */
async function acceptClubInvitations(
  ds: DataSource,
  email: string,
  uid: string,
): Promise<void> {
  const invites = (await ds.query("club_invitations", [
    { field: "email", op: "==", value: email },
  ])) as unknown as ClubInvitationsRow[];
  const open = invites.filter((i) => isOpenClubInvite(i) && i.club_id);
  if (open.length === 0) return;
  // Memberships carry the member's name snapshot (derived on write).
  const dds = derivedFieldsDataSource(ds);
  const now = new Date().toISOString();
  for (const invite of open) {
    const [existing] = (await ds.query("club_memberships", [
      { field: "club_id", op: "==", value: invite.club_id },
      { field: "user_id", op: "==", value: uid },
    ])) as unknown as ClubMembershipsRow[];
    if (!existing) {
      // One id per club and user: two sign-ins accepting at once (the
      // browser can send overlapping session requests) write the same
      // document instead of two memberships.
      await dds.insert("club_memberships", [
        {
          id: `${invite.club_id}_${uid}`,
          club_id: invite.club_id,
          user_id: uid,
          role: "member",
          status: "active",
          joined_at: now,
          updated_at: now,
        },
      ]);
    } else if (existing.status !== "active") {
      await dds.update("club_memberships", existing.id, {
        status: "active",
        updated_at: now,
      });
    }
    await ds.update("club_invitations", invite.id, {
      status: "accepted",
      user_id: uid,
      updated_at: now,
    });
  }
}

/**
 * An invite they sign in to, as it is then: null when it was taken back at
 * that moment. From here on nobody can (`isWaiting`), but it stays pending
 * until all it holds is given: where a server stopped, their next sign-in
 * goes on.
 */
async function takeUp(
  ds: DataSource,
  inviteId: string,
  uid: string,
): Promise<InvitationsRow | null> {
  return runScoringTransaction({ ds }, async (t) => {
    const invite = await t.doc<InvitationsRow>("invitations", inviteId);
    if (invite?.status !== "pending") return null;
    t.patch("invitations", inviteId, { accepted_by: uid });
    return invite;
  });
}

/**
 * Marks the email's pending app invites as used by `uid`, makes them a
 * scorer for any matches or tournaments they were invited to score (and a
 * streamer for any they were invited to stream), and a member of any club
 * that invited them.
 */
export async function acceptInvitations(
  ds: DataSource,
  email: string | null,
  uid: string,
): Promise<void> {
  const clean = normaliseEmail(email);
  if (!clean) return;
  await acceptClubInvitations(ds, clean, uid);
  const invites = (await ds.query("invitations", [
    { field: "email", op: "==", value: clean },
  ])) as unknown as InvitationsRow[];
  const now = new Date().toISOString();
  for (const { id } of invites.filter((i) => i.status === "pending")) {
    const invite = await takeUp(ds, id, uid);
    if (!invite) continue;
    for (const matchId of invite.scorer_match_ids ?? []) {
      await changeMatchScorer(ds, matchId, uid, true);
    }
    for (const tournamentId of invite.scorer_tournament_ids ?? []) {
      await changeTournamentScorer(ds, tournamentId, uid, true);
    }
    // Streamer invites (overlay graphics only, see ./streamers).
    for (const matchId of invite.streamer_match_ids ?? []) {
      await changeMatchStreamer(ds, matchId, uid, true);
    }
    // Teams they were named an owner of in a tournament's auction.
    await acceptOwnerInvite(ds, invite, uid);
    await ds.update("invitations", invite.id, {
      status: "accepted",
      accepted_by: uid,
      updated_at: now,
    });
  }
}

export type InviteStatus =
  | "invited"
  | "already_invited"
  | "already_member"
  | "added_scorer"
  | "already_scorer";

/**
 * Lets an existing user invite an email. Idempotent: inviting the same
 * email twice keeps one pending invite.
 *
 * With `matchId` the caller must be able to score that match, and the
 * invitee becomes a scorer: immediately if they already have access,
 * otherwise on their first sign-in.
 */
export async function inviteEmail(
  ds: DataSource,
  callerId: string | null,
  rawEmail: string,
  matchId?: string | null,
): Promise<{ status: InviteStatus; name?: string | null }> {
  if (!callerId || !(await ds.getById("users", callerId))) {
    throw new DbQueryError("Authentication required", "42501");
  }
  const email = normaliseEmail(rawEmail);
  if (!email) throw new DbQueryError("Enter a valid email address", "22023");
  if (matchId && !(await isMatchAdmin(ds, matchId, callerId))) {
    throw new DbQueryError(
      "Only this match's scorers can invite scorers",
      "42501",
    );
  }

  const [memberId] = await userIdsByEmail(ds, email);
  const member = memberId
    ? ((await ds.getById("users", memberId)) as unknown as UsersRow | null)
    : null;
  if (member) {
    if (!matchId) return { status: "already_member", name: member.full_name };
    const match = (await ds.getById(
      "matches",
      matchId,
    )) as unknown as MatchesRow | null;
    const already =
      match?.created_by === member.id ||
      (match?.match_admins ?? []).includes(member.id);
    if (!already) {
      await changeMatchScorer(ds, matchId, member.id, true, callerId);
    }
    return {
      status: already ? "already_scorer" : "added_scorer",
      name: member.full_name,
    };
  }

  if (await addToPendingInvite(ds, email, "scorer_match_ids", matchId)) {
    return { status: "already_invited" };
  }

  const now = new Date().toISOString();
  await ds.insert("invitations", [
    {
      id: newId(),
      email,
      invited_by: callerId,
      status: "pending",
      accepted_by: null,
      scorer_match_ids: matchId ? [matchId] : [],
      created_at: now,
      updated_at: now,
    },
  ]);
  return { status: "invited" };
}

/**
 * Whether `callerId` has a say over everything the invite would grant: a
 * scorer of each of its matches and an organiser of each of its tournaments
 * and auctions.
 */
async function hasSayOverInvite(
  ds: DataSource,
  invite: InvitationsRow,
  callerId: string,
): Promise<boolean> {
  const matchIds = [
    ...(invite.scorer_match_ids ?? []),
    ...(invite.streamer_match_ids ?? []),
  ];
  const tournamentIds = [
    ...(invite.scorer_tournament_ids ?? []),
    ...(invite.auction_ids ?? []),
  ];
  if (matchIds.length + tournamentIds.length === 0) return false;
  for (const matchId of matchIds) {
    if (!(await isMatchAdmin(ds, matchId, callerId))) return false;
  }
  for (const tournamentId of tournamentIds) {
    if (!(await isTournamentOrganiser(ds, tournamentId, callerId))) return false;
  }
  return true;
}

/**
 * Withdraws a pending app invite, so signing in with its email no longer
 * grants what it carried (`acceptInvitations` honours pending ones). The
 * inviter may revoke it; so may a scorer of every match the invite would
 * make the invitee a scorer of. Accepted invites cannot be revoked: the
 * person already has a profile.
 */
export async function revokeInvitation(
  ds: DataSource,
  callerId: string | null,
  inviteId: string,
): Promise<{ status: "revoked" | "already_revoked" }> {
  if (!callerId) throw new DbQueryError("Authentication required", "42501");
  const invite = (await ds.getById(
    "invitations",
    inviteId,
  )) as unknown as InvitationsRow | null;
  if (!invite) throw new DbQueryError("Invite not found", "P0002");

  const allowed =
    invite.invited_by === callerId ||
    (await hasSayOverInvite(ds, invite, callerId));
  if (!allowed) {
    throw new DbQueryError(
      "Only the person who sent this invite can revoke it",
      "42501",
    );
  }
  return runScoringTransaction({ ds }, async (t) => {
    const now = await t.doc<InvitationsRow>("invitations", inviteId);
    if (now?.status === "revoked") return { status: "already_revoked" };
    if (!now || !isWaiting(now)) {
      throw new DbQueryError("This invite was already accepted", "22023");
    }
    t.patch("invitations", inviteId, {
      status: "revoked",
      updated_at: new Date().toISOString(),
    });
    return { status: "revoked" };
  });
}

/** Somebody invited to a match, or a tournament, who has not signed in yet. */
export type InvitedToMatch = Pick<
  InvitationsRow,
  "id" | "email" | "created_at"
>;

/** Who has no say over the match, or the tournament, an invite is to is refused. */
async function assertSay(
  ds: DataSource,
  callerId: string | null,
  id: string,
  list: InviteList,
): Promise<void> {
  if (list === "scorer_tournament_ids") {
    if (await isTournamentOrganiser(ds, id, callerId)) return;
    throw new DbQueryError(ORGANISERS_ONLY, "42501");
  }
  if (await isMatchAdmin(ds, id, callerId)) return;
  throw new DbQueryError("not_authorized", "42501");
}

/**
 * Who is invited to score a match, to run its stream's graphics or to score a
 * whole tournament, and not here yet. The match's own scorers see them all,
 * and so do the tournament's organisers, whoever sent the invite.
 */
export async function invitedToMatch(
  ds: DataSource,
  callerId: string | null,
  id: string,
  list: InviteList,
): Promise<InvitedToMatch[]> {
  await assertSay(ds, callerId, id, list);
  const invites = (await ds.query("invitations", [
    { field: list, op: "array-contains", value: id },
  ])) as unknown as InvitationsRow[];
  return invites
    .filter(isWaiting)
    .map(({ id, email, created_at }) => ({ id, email, created_at }))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
}

/** What signing in lets them do, by the list that says so. */
const THEY_CAN: Record<InviteList, string> = {
  scorer_match_ids: "score this match",
  streamer_match_ids: "run the graphics",
  scorer_tournament_ids: "score this tournament",
};

/**
 * Takes a match, or a tournament, out of a pending invite, so signing in no
 * longer makes them its scorer, or no longer lets them run its graphics. What
 * else the invite holds (another of these, a team in an auction) stays
 * theirs; one that holds nothing more is withdrawn. Any scorer of the match
 * may, and any organiser of the tournament, unlike `revokeInvitation`, which
 * ends all of it.
 */
export async function takeInviteBack(
  ds: DataSource,
  callerId: string | null,
  inviteId: string,
  id: string,
  list: InviteList,
): Promise<void> {
  await runScoringTransaction({ ds }, async (t) => {
    await assertSay(ds, callerId, id, list);
    const invite = await t.doc<InvitationsRow>("invitations", inviteId);
    const ids = invite?.[list] ?? [];
    if (!invite || !ids.includes(id)) return;
    if (invite.accepted_by || invite.status === "accepted") {
      throw new DbQueryError(
        `They have signed in meanwhile and can ${THEY_CAN[list]}.`,
        "22023",
      );
    }
    const left = { ...invite, [list]: ids.filter((other) => other !== id) };
    const more = [
      ...(left.scorer_match_ids ?? []),
      ...(left.streamer_match_ids ?? []),
      ...(left.scorer_tournament_ids ?? []),
      ...(left.auction_owner_keys ?? []),
    ];
    t.patch("invitations", inviteId, {
      [list]: left[list],
      status: more.length > 0 ? invite.status : "revoked",
      updated_at: new Date().toISOString(),
    });
  });
}
