import { SITE_URL } from "../bridge/env";

/** The auction's addresses, on the site and in the app. No phone code: tested in `src/lib/app-auction`. */

/** What anybody follows: it opens in the app where there is one. */
export const auctionUrl = (id: string) => `${SITE_URL}/tournaments/${id}/auction`;

/** For the laptop at the projector: dark all over, where without `bg` it lies over a film. */
export const bigScreenUrl = (id: string) => `${SITE_URL}/overlay/auction/${id}?bg=night`;

/** What an auction is made of, each on a page of its own. */
export const PARTS = ["rules", "teams", "players", "categories", "registration"] as const;
export type Part = (typeof PARTS)[number];

/** The app's page of a part; whoever bids for a team is named beside the team. */
export const partPath = (id: string, part: Part | "owners") => `/tournaments/${id}/auction/${part === "owners" ? "teams" : part}`;
