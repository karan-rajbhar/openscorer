"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { revalidatePath } from "next/cache";
import { createServerClient } from "~/lib/firebase/server";
import type { InvitedToMatch, InviteStatus } from "~/lib/firebase/rpc/access";
import { invalidateMatchCache } from "~/lib/match-cache";
import { friendlyError } from "~/app/matches/errors";

function message(status: InviteStatus, name?: string | null): string {
  const who = name || "They";
  switch (status) {
    case "invited":
      return "Invite saved. Send them the message below.";
    case "already_invited":
      return "That email is already invited. You can send the message again.";
    case "already_member":
      return `${who} ${name ? "is" : "are"} already on OpenScorer.`;
    case "added_scorer":
      return `${who} can now score this match.`;
    case "already_scorer":
      return `${who} can already score this match.`;
  }
}

/**
 * Invites an email to OpenScorer. Any signed-in user may invite. With
 * `matchId`, the invitee also becomes a scorer for that match.
 */
export async function inviteToApp(email: string, matchId?: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };
  const refusal = await allowanceRefusal(db, "invite");
  if (refusal) return { error: refusal };

  const { data, error } = await db.rpc("invite_email", {
    p_email: email,
    p_match_id: matchId ?? null,
  });
  if (error) return { error: error.message };

  const { status, name } = data as { status: InviteStatus; name?: string };
  if (matchId && status === "added_scorer") {
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
  }
  const needsMessage = status === "invited" || status === "already_invited";
  return {
    success: true,
    status,
    message: message(status, name),
    // Only people not on OpenScorer yet need a message to sign in.
    shareEmail: needsMessage ? email.trim().toLowerCase() : null,
  };
}

/**
 * Revokes a pending invite the caller sent (or, for a scorer invite, one
 * for matches the caller scores). It no longer grants anything.
 */
export async function revokeInvite(invitationId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const { error } = await db.rpc("revoke_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) return { error: error.message };
  revalidatePath("/invitations");
  return { success: true };
}

async function invitedTo(
  rpc: "invited_scorers" | "invited_streamers",
  matchId: string,
): Promise<{ data: InvitedToMatch[] | null; error: string | null }> {
  const db = await createServerClient();
  const { data, error } = await db.rpc<InvitedToMatch[]>(rpc, {
    p_match_id: matchId,
  });
  return { data, error: error ? friendlyError(error.message) : null };
}

async function takeBack(
  rpc: "take_scorer_invite_back" | "take_streamer_invite_back",
  invitationId: string,
  matchId: string,
): Promise<{ error: string | null }> {
  const db = await createServerClient();
  const { error } = await db.rpc(rpc, {
    p_invitation_id: invitationId,
    p_match_id: matchId,
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/invitations");
  return { error: null };
}

/** Who was invited to score a match and has not signed in yet, for its scorers. */
export async function getInvitedScorers(matchId: string) {
  return invitedTo("invited_scorers", matchId);
}

/** The same of those who are to run the graphics of its stream. */
export async function getInvitedStreamers(matchId: string) {
  return invitedTo("invited_streamers", matchId);
}

/**
 * Takes one match out of a pending invite: signing in no longer makes them
 * its scorer. What else they were invited to stays (`revokeInvite` ends all).
 */
export async function takeScorerInviteBack(
  invitationId: string,
  matchId: string,
) {
  return takeBack("take_scorer_invite_back", invitationId, matchId);
}

/** The same for the graphics of its stream. */
export async function takeStreamerInviteBack(
  invitationId: string,
  matchId: string,
) {
  return takeBack("take_streamer_invite_back", invitationId, matchId);
}
