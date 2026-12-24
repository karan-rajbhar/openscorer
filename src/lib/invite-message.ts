/**
 * What an invite says, for the site's share buttons and the phone apps' own
 * share sheet.
 */

import { cardDate, timeOfDay } from "~/lib/dates";
import { invitedTo } from "~/lib/invited";

/**
 * Sign-in link for an invite to nothing in particular, or (`next`) to a page
 * that is on the site only or has no word for an invite in the phone app.
 */
export function inviteLink(email: string, next?: string): string {
  const after = next ? `&next=${encodeURIComponent(next)}` : "";
  return `${window.location.origin}${invitedTo("/auth/login", email)}${after}`;
}

/** The match, club or team they are invited to: opens in the phone app. */
export const invitedLink = (email: string, page: string): string =>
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
  const link = match
    ? invitedLink(email, `/matches/${match.id}/score`)
    : inviteLink(email);
  return (
    `${who} invited you ${what}\n` +
    (when ? `${when}\n` : "") +
    `Open ${link} and sign in with Google using ${email}.`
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
    `Open ${invitedLink(email, `/clubs/${club.id}`)} and sign in with Google using ${email}.`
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
