/**
 * Words and links for the auction's registration form
 * (`/tournaments/{id}/auction/register`), shared by the organiser's panel
 * and anything on the server that names the form. A plain module: server
 * pages cannot call what a "use client" file exports.
 */

import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";

/** The public form's path: opens signed out. */
export function auctionRegistrationPath(tournamentId: string): string {
  return `/tournaments/${tournamentId}/auction/register`;
}

/**
 * The message an organiser shares so players can put themselves forward.
 * No email is sent: it goes out on WhatsApp or is copied.
 */
export function auctionRegistrationMessage(
  tournamentName: string,
  link: string,
): string {
  const name = tournamentName.trim() || "our tournament";
  return (
    `Player auction for ${name} on OpenScorer\n` +
    `To be in it, put your name forward here: ${link}\n` +
    `No sign-in needed. The organisers add you to the player list.`
  );
}

/** "Bowler · Left-hand bat · Left-arm orthodox": what a player said. */
export function registrationDetailLine(registration: {
  role: string | null;
  batting_hand: string | null;
  bowling_style: string | null;
}): string {
  return [
    playingRoleLabel(registration.role),
    playerDetailLine({
      batting_hand: registration.batting_hand as never,
      bowling_style: registration.bowling_style as never,
    }),
  ]
    .filter(Boolean)
    .join(" · ");
}
