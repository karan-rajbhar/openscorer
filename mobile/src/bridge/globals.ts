/**
 * What a browser gives every page and a phone app has to bring along. First
 * thing the app runs (`index.js`), before the site's code and the screens.
 */

import "expo-sqlite/localStorage/install";
import "./firebase-app";
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from "expo-network";
import { AppState } from "react-native";
import { getFirebaseAuth } from "~/lib/firebase/client";
import { SITE_URL } from "./env";
import { addListener, removeListener, send } from "./signals";

const root = globalThis as unknown as Record<string, unknown>;

// --- events and the connection ---------------------------------------------

root.addEventListener = addListener;
root.removeEventListener = removeListener;

let online = true;
Object.defineProperty(globalThis.navigator, "onLine", {
  configurable: true,
  get: () => online,
});

function setOnline(state: Partial<NetworkState>): void {
  // "Connected" is enough: a ground's network that Android has not proved
  // yet may still carry a ball, and a request that fails says so itself.
  const now = state.isConnected !== false;
  if (now === online) return;
  online = now;
  send(now ? "online" : "offline");
}
addNetworkStateListener(setOnline);
/** Asks the phone: an app it had put to sleep has missed what changed. */
export const lookAtNetwork = (): Promise<void> =>
  getNetworkStateAsync().then(setOnline, () => undefined);
void lookAtNetwork();

AppState.addEventListener("change", (state) => {
  // "inactive" (a call, the app switcher) is still on screen.
  if (state === "background") send("pagehide");
  if (state !== "inactive") send("visibilitychange");
});

// --- the site's address, and requests to it --------------------------------

Object.defineProperty(globalThis, "location", {
  configurable: true,
  value: new URL(`${SITE_URL}/`),
});

const plainFetch = globalThis.fetch;

/** The person's token (renewed when it is about to run out), or none. */
async function authorization(): Promise<Record<string, string>> {
  const user = getFirebaseAuth().currentUser;
  return user ? { Authorization: `Bearer ${await user.getIdToken()}` } : {};
}

/**
 * The site's code asks its own server by path ("/api/..."). Here that is
 * another machine, which knows people by token and not by cookie.
 */
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (typeof input !== "string" || !input.startsWith("/")) {
    return plainFetch(input, init);
  }
  const { credentials: _cookies, keepalive: _keepalive, ...rest } = init ?? {};
  return plainFetch(`${SITE_URL}${input}`, {
    ...rest,
    credentials: "omit",
    headers: {
      ...Object.fromEntries(new Headers(init?.headers).entries()),
      ...(await authorization()),
    },
  });
}) as typeof fetch;
