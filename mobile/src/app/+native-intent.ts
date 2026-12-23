import type { NativeIntent } from "expo-router";
import { openSitePageWhenReady } from "@/links/site-page";
import { landingOf } from "@/links/where";

/** Every link that opens the app comes by here before the router sees it. */
export const redirectSystemPath: NativeIntent["redirectSystemPath"] = ({ path }) => {
  const landing = landingOf(path);
  if (!landing) return path;
  if (landing.site) openSitePageWhenReady(landing.site);
  return landing.page;
};
