/**
 * Server-side session handling (server only).
 *
 * The browser signs in with Firebase Auth and exchanges its ID token for an
 * HTTP-only session cookie via `/api/auth/session`. Server components,
 * actions and middleware read that cookie; the Admin SDK verifies it.
 */

import "server-only";
import type { DecodedIdToken } from "firebase-admin/auth";
import { accountFace, isSessionOver } from "./account-status";
import { cleanName } from "~/lib/person-name";
import { getAdminAuth, getAdminFirestore } from "./admin";
import type { AppUser } from "./auth-types";
import { canSignIn } from "./can-sign-in";
import { isUploadedHere } from "./storage";

export {
  LEGACY_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  sessionCookieValue,
} from "./session-cookie";

/** Non-HTTP-only twin of the session cookie, readable by the browser. */
export const SESSION_HINT_COOKIE_NAME = "cric_session_hint";

/** Firebase caps session cookies at 14 days. */
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

/** As long as a name may be in the edit profile dialog. */
const NAME_MAX = 60;
/** Far longer than Google's or our own photo addresses. */
const PHOTO_URL_MAX = 1000;
/** Where Google serves profile photos; its other hosts are anyone's to rent. */
const GOOGLE_PHOTOS = /^lh\d+\.googleusercontent\.com$/;

/**
 * The account's name as a profile may have it. It is Google's at first, but
 * the web key is public: a person can set any text on their own account
 * without the app and its checks.
 */
function nameOf(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  return [...cleanName(name)].slice(0, NAME_MAX).join("").trim() || undefined;
}

/**
 * The account's photo when it is Google's or one uploaded here. Any other
 * address (see `nameOf`) would be opened by everyone who sees the player.
 */
function photoOf(picture: unknown): string | undefined {
  if (typeof picture !== "string" || picture.length > PHOTO_URL_MAX) {
    return undefined;
  }
  if (isUploadedHere(picture)) return picture;
  try {
    const { protocol, host, username } = new URL(picture);
    // `host` has the port when it is not the usual one.
    const googles =
      protocol === "https:" && !username && GOOGLE_PHOTOS.test(host);
    return googles ? picture : undefined;
  } catch {
    return undefined;
  }
}

export function decodedTokenToUser(token: DecodedIdToken): AppUser {
  const name = nameOf(token.name);
  const picture = photoOf(token.picture);
  const provider =
    typeof token.firebase?.sign_in_provider === "string"
      ? token.firebase.sign_in_provider
      : null;
  return {
    id: token.uid,
    // An unverified address is nobody's: profiles and invites are matched by
    // email, so it must never reach them.
    email:
      token.email && token.email_verified !== false
        ? token.email.toLowerCase()
        : null,
    phone: token.phone_number ?? null,
    user_metadata: {
      ...(name ? { full_name: name, name } : {}),
      ...(picture ? { avatar_url: picture } : {}),
    },
    provider,
  };
}

export async function createSessionCookie(idToken: string): Promise<string> {
  return getAdminAuth().createSessionCookie(idToken, {
    expiresIn: SESSION_TTL_MS,
  });
}

export async function verifyIdToken(idToken: string): Promise<DecodedIdToken> {
  return getAdminAuth().verifyIdToken(idToken);
}

/** Returns the decoded session, or null when the cookie is missing/invalid. */
export async function verifySessionCookie(
  value: string | undefined,
): Promise<DecodedIdToken | null> {
  if (!value) return null;
  try {
    return await getAdminAuth().verifySessionCookie(value, false);
  } catch {
    return null;
  }
}

/** The signed-in user; nobody when blocked or signed out everywhere since. */
export async function getUserFromSessionCookie(
  value: string | undefined,
): Promise<AppUser | null> {
  const decoded = await verifySessionCookie(value);
  if (!decoded || (await isSessionOver(decoded))) return null;
  return decodedTokenToUser(await asNow(decoded));
}

/** A token with the account's name and photo of now, not of its own day. */
async function asNow(token: DecodedIdToken): Promise<DecodedIdToken> {
  return { ...token, ...(await accountFace(token.uid)) };
}

/**
 * The user a phone app's ID token names (`~/lib/bearer-token`), by the same
 * rules as the cookie: nobody when it is not valid, the account is blocked,
 * or they signed out on all devices since. A cookie is only given to who may
 * sign in, but anyone can get a token (the web key is public): asked here.
 */
export async function getUserFromIdToken(
  idToken: string,
): Promise<AppUser | null> {
  let decoded: DecodedIdToken;
  try {
    decoded = await verifyIdToken(idToken);
  } catch {
    return null;
  }
  if (await isSessionOver(decoded)) return null;
  const user = decodedTokenToUser(await asNow(decoded));
  const verified = decoded.email_verified === true;
  // Nearly everyone passes without a read: only another way in needs one.
  if (canSignIn(user, verified, false)) return user;
  const profile = await getAdminFirestore()
    .collection("users")
    .doc(user.id)
    .get();
  return canSignIn(user, verified, profile.exists) ? user : null;
}
