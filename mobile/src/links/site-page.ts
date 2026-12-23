import { getCustomTabsSupportingBrowsersAsync, openBrowserAsync } from "expo-web-browser";
import { Platform } from "react-native";
import { toast } from "@/bridge/toast";

/** The one that can show a page over an app, or else any. */
async function browserOnAndroid(): Promise<string> {
  const { preferredBrowserPackage, browserPackages } = await getCustomTabsSupportingBrowsersAsync();
  const name = preferredBrowserPackage || browserPackages[0];
  if (!name) throw new Error("No browser on this phone");
  return name;
}

/**
 * Opens a page of the site over the app; closing it is back in the app.
 * Android is told which browser: the site's links are ours, so without a
 * name the phone may hand the page straight back to us, round and round.
 */
export async function openSitePage(url: string): Promise<void> {
  try {
    await openBrowserAsync(url, Platform.OS === "android" ? { browserPackage: await browserOnAndroid() } : {});
  } catch {
    toast.error("The page could not be opened in a browser.");
  }
}

let started = false;
let waiting: string | null = null;

/** For a link from outside: one that starts the app waits for the page behind it. */
export function openSitePageWhenReady(url: string): void {
  if (started) void openSitePage(url);
  else waiting = url;
}

/** Called once the app's first page is there. */
export function startSitePages(): () => void {
  started = true;
  if (waiting) void openSitePage(waiting);
  waiting = null;
  return () => { started = false; };
}
