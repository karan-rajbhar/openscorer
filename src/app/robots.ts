import type { MetadataRoute } from "next";

/**
 * Keeps crawlers off pages that are not content but cost a server render
 * and Firestore reads per fetch: the OBS overlay, the scoring screen, the
 * printable report (already noindex), the scorers' Players page, signed-in areas, search, the design
 * reference, the API and Firebase Auth's helper pages. Match, player,
 * team, club and tournament pages stay crawlable, and so does each match's
 * link preview image (`/matches/<id>/og`). Of a tournament's auction only
 * its board stays: the auctioneer's screen, the registration form and the
 * printable report are not content.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/__/",
        "/overlay/",
        "/matches/*/score",
        "/matches/*/report",
        "/matches/*/players",
        "/clubs/*/stats-report",
        "/clubs/*/stats.csv",
        "/tournaments/*/auction/run",
        "/tournaments/*/auction/register",
        "/tournaments/*/auction/report",
        "/dashboard",
        "/invitations",
        "/more",
        "/search",
        "/design",
      ],
    },
  };
}
