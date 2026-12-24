/**
 * Server-side Firebase client (server components, server actions, route
 * handlers).
 *
 * `createServerClient()` reads the session cookie for the current request
 * and returns a client exposing `auth.getUser()`, `from()`, `rpc()` and
 * `storage` with the same shapes the server actions already consume.
 */

import "server-only";
import { cookies, headers } from "next/headers";
import { bearerToken } from "~/lib/bearer-token";
import { isAccountBlocked } from "./account-status";
import { getAdminAuth, getAdminFirestore } from "./admin";
import { AdminDataSource } from "./datasource-admin";
import { serverClientFor, type ServerClient } from "./server-client";
import {
  getUserFromIdToken,
  getUserFromSessionCookie,
  sessionCookieValue,
  verifyIdToken,
  verifySessionCookie,
} from "./session";
import { storage } from "./storage";
import type { AppUser } from "./auth-types";

export type { ServerClient };

function buildServerClient(
  whoIsIt: () => Promise<AppUser | null>,
): ServerClient {
  const db = getAdminFirestore();
  let userPromise: Promise<AppUser | null> | null = null;
  return serverClientFor({
    ds: new AdminDataSource(db),
    db,
    getUser: () => (userPromise ??= whoIsIt()),
    setDisplayName: async (uid, name) => {
      await getAdminAuth().updateUser(uid, { displayName: name });
    },
    setPhotoUrl: async (uid, url) => {
      await getAdminAuth().updateUser(uid, { photoURL: url });
    },
    // Asked again before anything is created: spam stops at once.
    isBlocked: (uid) => isAccountBlocked(uid, 0),
    storage,
  });
}

/**
 * Client bound to the signed-in user of the current request (if any): a
 * phone app's token, or else the browser's session cookie. Never both, so a
 * request with a token cannot act for the cookie's user.
 */
export async function createServerClient(): Promise<ServerClient> {
  const token = bearerToken((await headers()).get("authorization"));
  if (token) return buildServerClient(() => getUserFromIdToken(token));
  const store = await cookies();
  const cookie = sessionCookieValue((name) => store.get(name)?.value);
  return buildServerClient(() => getUserFromSessionCookie(cookie));
}

/**
 * Whose sign-in the request carries, also when it does not count any more
 * (blocked, signed out everywhere, deleted). It allows nothing: only to tell
 * somebody what has become of their own account.
 */
export async function whoseSignIn(): Promise<string | null> {
  const token = bearerToken((await headers()).get("authorization"));
  if (token) return (await verifyIdToken(token).catch(() => null))?.uid ?? null;
  const store = await cookies();
  const cookie = sessionCookieValue((name) => store.get(name)?.value);
  return (await verifySessionCookie(cookie))?.uid ?? null;
}
