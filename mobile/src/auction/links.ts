import { SITE_URL } from "@/bridge/env";

/** The auction's addresses on the site. No phone code besides the site's name. */

/** What anybody follows: it opens in the app where there is one. */
export const auctionUrl = (id: string) => `${SITE_URL}/tournaments/${id}/auction`;
