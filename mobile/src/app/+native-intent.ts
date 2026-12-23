import type { NativeIntent } from "expo-router";
import { openSitePageWhenReady } from "@/links/site-page";
import { landingOf } from "@/links/where";
import { closeMatchSheet } from "@/matches/match-sheet-store";

/** Every link that opens the app comes by here before the router sees it. */
export const redirectSystemPath: NativeIntent["redirectSystemPath"] = ({ path }) => {
  // It is of no page, so it would lie over the one that comes now.
  closeMatchSheet();
  const landing = landingOf(path);
  if (!landing) return path;
  if (landing.site) openSitePageWhenReady(landing.site);
  return landing.page;
};
