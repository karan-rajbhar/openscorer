/**
 * What an invite says, for the site's share buttons and the phone apps' own
 * share sheet.
 */

import { cardDate, timeOfDay } from "~/lib/dates";
import { invitedTo } from "~/lib/invited";

/**
 * The link of an invite: the page it is to, which opens in the phone app, or
 * for an invite to nothing in particular the sign-in page. `proxy.ts` has to
 * know the page: there whoever is signed out is asked for this email first.
 */
export const inviteLink = (email: string, page = "/auth/login"): string =>
  window.location.origin + invitedTo(page, email);

/** The match a scorer is invited to, as the message names it. */
export interface InviteMatch {
  id: string;
  title?: string | null;
  scheduled_at?: string | null;
  venue?: string | null;
}

/** "Sun 22 Nov, 10:00 · East ground": when and where, if known. */
export function inviteMatchWhen(match: InviteMatch): string {
  const day = cardDate(match.scheduled_at);
  const time = timeOfDay(match.scheduled_at);
  return [day && time ? `${day}, ${time}` : day, match.venue?.trim()]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The sign-in message for an app invite; for a scorer, it names the match
 * (its title, day, time and ground), so the message says what it is for.
 */
export function inviteMessage(
  inviter: string | undefined,
  email: string,
  scoreMatch?: string | InviteMatch,
): string {
  const who = inviter?.trim() || "Someone";
  const match =
    typeof scoreMatch === "string" ? { id: scoreMatch } : scoreMatch;
  const title = match?.title?.trim();
  const what = match
    ? title
      ? `to help score ${title} on OpenScorer`
      : "to help score a match on OpenScorer"
    : "to OpenScorer";
  const when = match ? inviteMatchWhen(match) : "";
  const page = match ? `/matches/${match.id}/score` : undefined;
  return (
    `${who} invited you ${what}\n` +
    (when ? `${when}\n` : "") +
    `Open ${inviteLink(email, page)} and sign in with Google using ${email}.`
  );
}

/** The sign-in message for a club invite: they land on the club's page. */
export function clubInviteMessage(
  inviter: string | undefined,
  email: string,
  club: { id: string; name: string },
): string {
  const who = inviter?.trim() || "Someone";
  return (
    `${who} invited you to join ${club.name} on OpenScorer\n` +
    `Open ${inviteLink(email, `/clubs/${club.id}`)} and sign in with Google using ${email}.`
  );
}

/** The message an invited owner is sent: what it is for, and the link to the auction. */
export function ownerInviteMessage(
  inviter: string | undefined,
  email: string,
  team: string,
  tournament: { id: string; name: string },
): string {
  const who = inviter?.trim() || "Someone";
  return (
    `${who} invited you to bid for ${team} in the ${tournament.name} auction on OpenScorer\n` +
    `Open ${inviteLink(email, `/tournaments/${tournament.id}/auction`)} and sign in with Google using ${email}.`
  );
}

/** For somebody who is to score every match of a tournament: they land on its page. */
export function tournamentScorerMessage(
  inviter: string | undefined,
  email: string,
  tournament: { id: string; name: string },
): string {
  const who = inviter?.trim() || "Someone";
  return (
    `${who} asks you to score ${tournament.name} on OpenScorer\n` +
    `Open ${inviteLink(email, `/tournaments/${tournament.id}`)} and sign in with Google using ${email}.`
  );
}

/**
 * For somebody who runs the graphics of a match's stream and does not score:
 * they land on its stream page.
 */
export function streamerInviteMessage(
  inviter: string | undefined,
  email: string,
  matchId: string,
): string {
  const who = inviter?.trim() || "Someone";
  return (
    `${who} invited you to run the graphics for a match's live stream on OpenScorer\n` +
    `Open ${inviteLink(email, `/matches/${matchId}/stream`)} and sign in with Google using ${email}.`
  );
}

/** The scoring link with what it is for: the match, when and where. */
export function scoringLinkMessage(match: InviteMatch): string {
  const title = match.title?.trim();
  return [
    title ? `Score ${title} on OpenScorer` : "Score this match on OpenScorer",
    inviteMatchWhen(match),
    `${window.location.origin}/matches/${match.id}/score`,
  ]
    .filter(Boolean)
    .join("\n");
}
