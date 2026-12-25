"use server";

import { revalidatePath } from "next/cache";
import { friendlyError } from "~/app/matches/errors";
import type { MatchScorerUser } from "~/app/matches/mutations";
import { allowanceRefusal } from "~/lib/allowance";
import type { InvitedToMatch } from "~/lib/firebase/rpc/access";
import type { TournamentInviteStatus } from "~/lib/firebase/rpc/tournament-scorers";
import { createServerClient } from "~/lib/firebase/server";
import { isHere } from "~/lib/former-player";
import { invalidateMatchCache } from "~/lib/match-cache";

/**
 * Who scores every match of a tournament (`tournaments.scorer_ids`). Its
 * organisers, whom the procedures check, put people on that list and take
 * them off it; the matches follow (`~/lib/firebase/rpc/tournament-scorers`).
 */

/** The names on the list, in the order they came to it. */
export async function getTournamentScorers(
  tournamentId: string,
): Promise<{ data: MatchScorerUser[] | null; error: string | null }> {
  const db = await createServerClient();
  const { data: tournament, error } = await db
    .from("tournaments")
    .select("scorer_ids")
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) return { data: null, error: friendlyError(error.message) };
  if (!tournament) return { data: null, error: "Tournament not found" };
  const ids = (tournament.scorer_ids ?? []) as string[];
  if (ids.length === 0) return { data: [], error: null };
  const { data: users, error: failed } = await db
    .from("users")
    .select("id, full_name, avatar_url, username, is_former")
    .in("id", ids);
  if (failed) return { data: null, error: friendlyError(failed.message) };
  const byId = new Map(
    ((users ?? []) as MatchScorerUser[]).map((u) => [u.id, u]),
  );
  return { data: ids.map((id) => byId.get(id)).filter(isHere), error: null };
}

/** Puts somebody on the list, or takes them off it, as whoever is signed in. */
async function change(
  tournamentId: string,
  userId: string,
  scores: boolean,
): Promise<{ success: boolean; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { success: false, error: "You must be logged in" };
  if (scores) {
    const { data: target, error } = await db
      .from("users")
      .select("id, is_placeholder, is_former")
      .eq("id", userId)
      .maybeSingle();
    if (error) return { success: false, error: friendlyError(error.message) };
    if (!isHere(target) || target.is_placeholder) {
      return { success: false, error: "Player not found" };
    }
  }
  const { data, error } = await db.rpc<{ matches: string[] }>(
    "change_tournament_scorer",
    { p_tournament_id: tournamentId, p_user_id: userId, p_scores: scores },
  );
  if (error) return { success: false, error: friendlyError(error.message) };
  data?.matches.forEach((id) => invalidateMatchCache(id));
  return { success: true, error: null };
}

/** Somebody with an account (picked from the search) scores all its matches. */
export async function addTournamentScorer(tournamentId: string, userId: string) {
  return change(tournamentId, userId, true);
}

/** They score none of its matches that are not over, but for those they made. */
export async function removeTournamentScorer(
  tournamentId: string,
  userId: string,
) {
  return change(tournamentId, userId, false);
}

function inviteMessageFor(status: TournamentInviteStatus, name?: string | null) {
  const who = name || "They";
  switch (status) {
    case "invited":
      return "Invite saved. Send them the message below.";
    case "already_invited":
      return "That email is already invited. You can send the message again.";
    case "added_scorer":
      return `${who} can now score every match of this tournament.`;
    case "already_scorer":
      return `${who} can already score every match of this tournament.`;
  }
}

/**
 * Invites an email to score all its matches: an existing user is put on the
 * list at once, anyone else gets a sign-in invite (shared by the caller, no
 * email sent).
 */
export async function inviteTournamentScorer(
  email: string,
  tournamentId: string,
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };
  const refusal = await allowanceRefusal(db, "invite");
  if (refusal) return { error: refusal };

  const { data, error } = await db.rpc<{
    status: TournamentInviteStatus;
    name?: string | null;
    matches?: string[];
  }>("invite_tournament_scorer", {
    p_email: email,
    p_tournament_id: tournamentId,
  });
  if (error || !data) {
    return { error: friendlyError(error?.message ?? "Invite failed") };
  }

  data.matches?.forEach((id) => invalidateMatchCache(id));
  const needsMessage =
    data.status === "invited" || data.status === "already_invited";
  return {
    success: true as const,
    status: data.status,
    message: inviteMessageFor(data.status, data.name),
    shareEmail: needsMessage ? email.trim().toLowerCase() : null,
  };
}

/** Who was invited to that and has not signed in yet, for its organisers. */
export async function getInvitedTournamentScorers(
  tournamentId: string,
): Promise<{ data: InvitedToMatch[] | null; error: string | null }> {
  const db = await createServerClient();
  const { data, error } = await db.rpc<InvitedToMatch[]>(
    "invited_tournament_scorers",
    { p_tournament_id: tournamentId },
  );
  return { data, error: error ? friendlyError(error.message) : null };
}

/**
 * Takes the tournament out of a pending invite: signing in no longer lets
 * them score it. What else they were invited to stays.
 */
export async function takeTournamentScorerInviteBack(
  invitationId: string,
  tournamentId: string,
): Promise<{ error: string | null }> {
  const db = await createServerClient();
  const { error } = await db.rpc("take_tournament_scorer_invite_back", {
    p_invitation_id: invitationId,
    p_tournament_id: tournamentId,
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/invitations");
  return { error: null };
}
