import { NextResponse, type NextRequest } from "next/server";
import { bearerToken } from "~/lib/bearer-token";
import { admitAccount } from "~/lib/firebase/admit-account";
import { verifyIdToken } from "~/lib/firebase/session";

/**
 * POST /api/app/session: a phone app has signed someone in with Firebase.
 * Makes sure they may use the app and have a profile, as the browser's
 * `/api/auth/session` does. No cookie: the app sends its ID token with every
 * request.
 */

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) {
    return NextResponse.json(
      { error: "not_authenticated" },
      { status: 401, headers: NO_STORE },
    );
  }
  let decoded: Awaited<ReturnType<typeof verifyIdToken>>;
  try {
    decoded = await verifyIdToken(token);
  } catch {
    return NextResponse.json(
      { error: "not_authenticated" },
      { status: 401, headers: NO_STORE },
    );
  }
  try {
    const admitted = await admitAccount(decoded);
    return "refused" in admitted
      ? NextResponse.json(
          { error: admitted.refused },
          { status: 403, headers: NO_STORE },
        )
      : NextResponse.json({ user: admitted.user }, { headers: NO_STORE });
  } catch (err) {
    console.error("App sign-in failed:", err);
    return NextResponse.json(
      { error: "try_again" },
      { status: 503, headers: NO_STORE },
    );
  }
}
