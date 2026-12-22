import { NextResponse, type NextRequest } from "next/server";
import { isJsonRequest, isSameOrigin, readCapped } from "~/lib/api-request";
import {
  isAccountBlocked,
  isSessionOver,
  signOutEverywhere,
} from "~/lib/firebase/account-status";
import { getAdminAuth, getAdminFirestore } from "~/lib/firebase/admin";
import { AdminDataSource } from "~/lib/firebase/datasource-admin";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { acceptInvitations, canSignIn } from "~/lib/firebase/rpc/access";
import { ensureOwnProfile } from "~/lib/firebase/rpc/profiles";
import type { UsersRow } from "~/lib/firebase/types";
import {
  LEGACY_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_HINT_COOKIE_NAME,
  createSessionCookie,
  decodedTokenToUser,
  sessionCookieOptions,
  sessionCookieValue,
  verifyIdToken,
  verifySessionCookie,
} from "~/lib/firebase/session";
import { removeAllSubscriptions } from "~/lib/push/subscriptions";

/** `{ idToken }`: an ID token is a few KB at most. */
const MAX_BODY_BYTES = 16 * 1024;

/**
 * The posted ID token, or the response refusing the request. A cross-site
 * form could otherwise sign this browser in as another account (login
 * CSRF), so only a same-origin JSON body is read, and no further than
 * {@link MAX_BODY_BYTES}.
 */
async function postedIdToken(
  request: NextRequest,
): Promise<string | NextResponse> {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  }
  if (!isJsonRequest(request)) {
    return NextResponse.json(
      { error: "unsupported_media_type" },
      { status: 415 },
    );
  }
  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }
  let idToken: unknown;
  try {
    idToken = (JSON.parse(raw) as { idToken?: unknown } | null)?.idToken;
  } catch {
    idToken = undefined;
  }
  return typeof idToken === "string" && idToken
    ? idToken
    : NextResponse.json({ error: "Missing idToken" }, { status: 400 });
}

/**
 * Exchanges a Firebase ID token for an HTTP-only session cookie and makes
 * sure the signed-in account has a `users` profile. A readable hint cookie
 * is set alongside so the browser can detect a stale server session.
 *
 * Anyone may sign in with a Google account whose email is verified; any
 * other gets a 403, and the Firebase Auth account it just made is deleted.
 * A blocked account gets a 403 too.
 */
export async function POST(request: NextRequest) {
  const idToken = await postedIdToken(request);
  if (typeof idToken !== "string") return idToken;

  try {
    const decoded = await verifyIdToken(idToken);
    const user = decodedTokenToUser(decoded);
    // An ID token outlives a block by up to an hour.
    if (await isAccountBlocked(user.id)) {
      return NextResponse.json({ error: "account_blocked" }, { status: 403 });
    }
    if (await isSessionOver(decoded)) {
      return NextResponse.json(
        { error: "signed_out_everywhere" },
        { status: 403 },
      );
    }
    // Derived copies (team rosters, membership snapshots, search keys)
    // follow the profile sync: re-mapping a claimed squad player's profile
    // onto this account rewrites the rosters that name it.
    const ds = derivedFieldsDataSource(
      new AdminDataSource(getAdminFirestore()),
    );
    // Read once for both checks below (this runs on every full page load).
    const profile = await ds.getById("users", user.id);

    if (!canSignIn(user, decoded.email_verified === true, profile !== null)) {
      await getAdminAuth()
        .deleteUser(user.id)
        .catch(() => undefined);
      return NextResponse.json({ error: "email_not_verified" }, { status: 403 });
    }

    try {
      await ensureOwnProfile(ds, user, profile as unknown as UsersRow | null);
      await acceptInvitations(ds, user.email, user.id);
    } catch (err) {
      console.error("ensureOwnProfile failed during session creation:", err);
    }

    const cookie = await createSessionCookie(idToken);
    const response = NextResponse.json({ ok: true, user });
    const options = sessionCookieOptions();
    response.cookies.set(SESSION_COOKIE_NAME, cookie, options);
    clearLegacySessionCookie(response);
    response.cookies.set(SESSION_HINT_COOKIE_NAME, "1", {
      ...options,
      httpOnly: false,
    });
    return response;
  } catch (err) {
    console.error("Session creation failed:", err);
    return NextResponse.json(
      { error: "Invalid or expired token" },
      { status: 401 },
    );
  }
}

/** The pre-`__Host-` session cookie, replaced by the current one. */
function clearLegacySessionCookie(response: NextResponse) {
  if (LEGACY_SESSION_COOKIE_NAME === SESSION_COOKIE_NAME) return;
  response.cookies.set(LEGACY_SESSION_COOKIE_NAME, "", {
    ...sessionCookieOptions(),
    maxAge: 0,
  });
}

/**
 * Ends the account's sessions on all devices, for `?everywhere=1`. The
 * response refusing it, or null when done.
 */
async function endedEverywhere(
  request: NextRequest,
): Promise<NextResponse | null> {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  }
  const session = await verifySessionCookie(
    sessionCookieValue((name) => request.cookies.get(name)?.value),
  );
  if (!session || (await isSessionOver(session))) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }
  try {
    await signOutEverywhere(session.uid);
  } catch (err) {
    console.error("Signing out on all devices failed:", err);
    return NextResponse.json({ error: "try_again" }, { status: 502 });
  }
  // A lost phone is not to show this account's notifications either. The
  // sessions are over by now, so this failing is no reason to say they are not.
  await removeAllSubscriptions(
    new AdminDataSource(getAdminFirestore()),
    session.uid,
  ).catch((err: unknown) =>
    console.error("Stopping notifications on all devices failed:", err),
  );
  return null;
}

/** Signs this browser out; with `?everywhere=1`, every device. */
export async function DELETE(request: NextRequest) {
  if (request.nextUrl.searchParams.get("everywhere") === "1") {
    const refused = await endedEverywhere(request);
    if (refused) return refused;
  }
  // The browser's HTTP cache may hold this user's pages. Not "storage": it
  // would also delete scoring actions queued offline and not yet sent.
  const response = NextResponse.json(
    { ok: true },
    { headers: { "Clear-Site-Data": '"cache"' } },
  );
  const options = { ...sessionCookieOptions(), maxAge: 0 };
  response.cookies.set(SESSION_COOKIE_NAME, "", options);
  clearLegacySessionCookie(response);
  response.cookies.set(SESSION_HINT_COOKIE_NAME, "", {
    ...options,
    httpOnly: false,
  });
  return response;
}
