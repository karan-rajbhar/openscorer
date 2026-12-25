import { parseStatsTab } from "~/lib/club-stats-export";

/** Where a tapped link to the site goes in the app. No phone code: tested with the site. */

import { PARTS, partPath } from "../auction/links";

/** The site whose links the phone gives us; `app.json` names the same host, and the folders. */
const SITE = "https://openscorer.in";

/** The site's pages that the app has too, at the same path. All others open in the in-app browser. */
const APP_PAGES = [
  "/",
  "/blocked",
  "/reports",
  "/matches",
  "/matches/create",
  "/matches/[id]",
  "/matches/[id]/score",
  "/matches/[id]/players",
  "/matches/[id]/stream",
  "/players",
  "/players/[id]",
  "/teams",
  "/teams/create",
  "/teams/[id]",
  "/clubs",
  "/clubs/create",
  "/clubs/[id]",
  "/tournaments",
  "/tournaments/create",
  "/tournaments/[id]",
  "/tournaments/[id]/auction",
  "/tournaments/[id]/auction/register",
  "/tournaments/[id]/auction/run",
  "/tournaments/[id]/auction/setup",
  ...PARTS.map((part) => partPath("[id]", part)),
  "/join/[id]",
  "/privacy",
  "/terms",
  "/contact",
  "/account/delete",
].map((page) => page.split("/").filter(Boolean));

/** What the site makes as a file, the app hands out itself: on the page above, with what opens the sheet for it there (`useAsked`). A club's `?tab=` is one of its tables. */
const FILES: Record<string, string> = {
  "/matches/[id]/report": "?report=1",
  "/matches/[id]/report.pdf": "?report=1",
  "/clubs/[id]/stats-report": "?files=1",
  "/clubs/[id]/stats-report.pdf": "?files=1",
  "/clubs/[id]/stats.csv": "?files=1",
  "/tournaments/[id]/auction/report": "",
  "/tournaments/[id]/auction/report.pdf": "",
};

/** What the site has in an id's place ("/clubs/create"): never somebody's id. */
const NOT_AN_ID = ["create"];

/** An id or a player's "@handle". Anything else ("a%2Fb") would name another document. */
const isId = (part: string) => /^[\w@.-]+$/.test(part) && !NOT_AN_ID.includes(part);

const inApp = (path: string[]) =>
  APP_PAGES.some((page) => page.length === path.length && page.every((part, i) => (part === "[id]" ? isId(path[i]!) : part === path[i])));

export interface Landing {
  /** The app's page to open, with what the link asked of it (`?tab=`). */
  page: string;
  /** Only the site has what was asked for: this address, in the in-app browser over `page`. */
  site: string | null;
}

/** Null: not a link to the site, so not for us to change. */
export function landingOf(link: string): Landing | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.origin !== SITE) return null;
  // "%40handle" is "@handle", as some apps write it.
  const path = url.pathname.replace(/%40/g, "@").split("/").filter(Boolean);
  // A tab there, a page of its own here, and one for each part of the tab.
  if (path[0] === "tournaments" && path.length === 2 && isId(path[1]!) && url.searchParams.get("tab") === "auction") {
    const part = PARTS.find((p) => p === url.searchParams.get("part"));
    return { page: part ? partPath(path[1]!, part) : `/${path.join("/")}/auction`, site: null };
  }
  if (inApp(path)) return { page: `/${path.join("/")}${url.search}`, site: null };
  let above = path.slice(0, -1);
  const file = isId(path[1] ?? "") ? FILES[`/${path[0]}/[id]/${path.slice(2).join("/")}`] : undefined;
  if (file !== undefined) {
    const table = path[0] === "clubs" && parseStatsTab(url.searchParams.get("tab"));
    return { page: `/${above.join("/")}${table ? file.replace("1", table) : file}`, site: null };
  }
  // Behind the browser: the nearest page above it, at the least Home.
  while (!inApp(above)) above = above.slice(0, -1);
  return { page: `/${above.join("/")}`, site: url.href };
}
