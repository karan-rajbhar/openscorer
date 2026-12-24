import { getCustomTabsSupportingBrowsersAsync, openBrowserAsync } from "expo-web-browser";
import { AppState, Platform } from "react-native";
import { toast } from "@/bridge/toast";

/** The one that can show a page over an app, or else any. */
async function browserOnAndroid(): Promise<string> {
  const { preferredBrowserPackage, browserPackages } = await getCustomTabsSupportingBrowsersAsync();
  const name = preferredBrowserPackage || browserPackages[0];
  if (!name) throw new Error("No browser on this phone");
  return name;
}

const nextInFront = () =>
  new Promise<void>((there) => {
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      app.remove();
      there();
    });
  });

/**
 * Opens a page of the site over the app; closing it is back in the app.
 * Android is told which browser: the site's links are ours, so without a
 * name the phone may hand the page straight back to us, round and round.
 *
 * Done once the browser is up, on an iPhone only once it is closed again.
 * `back` is when they are back, on both: an iPhone's app was in front all the
 * while, and is told nothing.
 */
export async function openSitePage(url: string): Promise<{ back: Promise<void> }> {
  const android = Platform.OS === "android";
  try {
    const browser = android ? { browserPackage: await browserOnAndroid() } : {};
    const back = android ? nextInFront() : Promise.resolve();
    await openBrowserAsync(url, browser);
    return { back };
  } catch {
    toast.error("The page could not be opened in a browser.");
    return { back: Promise.resolve() };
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
