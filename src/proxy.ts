import { NextResponse, type NextRequest } from "next/server";
import { afterSignIn } from "~/lib/after-sign-in";
import { sessionCookieValue } from "~/lib/firebase/session-cookie";

/**
 * Route guard (Next.js 16 `proxy`). The session cookie is verified by the
 * Admin SDK inside server components and actions; here we only check for its
 * presence so the redirect happens before anything renders.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams, origin } = request.nextUrl;
  const hasSession = Boolean(
    sessionCookieValue((name) => request.cookies.get(name)?.value),
  );

  const guarded =
    pathname.startsWith("/dashboard") || pathname.startsWith("/invitations");
  if (guarded && !hasSession) {
    const login = new URL("/auth/login", request.url);
    login.searchParams.set("redirect", pathname);
    return NextResponse.redirect(login);
  }

  // `again`: sent here by a page that found the session over, so the cookie
  // says nothing. Going on would lead back to that page, round and round.
  if (
    pathname.startsWith("/auth/login") &&
    hasSession &&
    !searchParams.has("again")
  ) {
    return NextResponse.redirect(
      new URL(afterSignIn(searchParams, origin), request.url),
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/invitations/:path*", "/auth/login"],
};
