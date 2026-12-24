import { SITE_URL } from "../bridge/env";
import { signInLink } from "../clubs/club";

/** The auction's addresses on the site. No phone code: tested in `src/lib/app-auction`. */

/** What anybody follows: it opens in the app where there is one. */
export const auctionUrl = (id: string) => `${SITE_URL}/tournaments/${id}/auction`;

/** For the laptop at the projector: dark all over, where without `bg` it lies over a film. */
export const bigScreenUrl = (id: string) => `${SITE_URL}/overlay/auction/${id}?bg=night`;

/** What is done on the site only, by the names of its tab's parts (`HubPart`); a step of the set-up is one too. */
export type SitePart = "rules" | "categories" | "teams" | "players" | "owners" | "registration" | "results";

/**
 * A part of the auction's tab, or the tab. The site shows it to organisers
 * alone before the start, and the app's sign-in does not count there: it goes
 * by the sign-in page, which names the account and lets pass who has it already.
 */
export function partUrl(id: string, part?: SitePart, email?: string | null): string {
  // Whoever bids for a team is named beside the team.
  const tab = `/tournaments/${id}?tab=auction${part ? `&part=${part === "owners" ? "teams" : part}` : ""}`;
  return email ? signInLink(SITE_URL, email, tab) : SITE_URL + tab;
}
