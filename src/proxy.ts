import { NextResponse, type NextRequest } from "next/server";
import { afterSignIn } from "~/lib/after-sign-in";
import { sessionCookieValue } from "~/lib/firebase/session-cookie";
import { invitedEmail } from "~/lib/invited";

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
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/invitations") ||
    pathname.startsWith("/blocked");
  if (guarded && !hasSession) {
    const login = new URL("/auth/login", request.url);
    login.searchParams.set("redirect", pathname);
    return NextResponse.redirect(login);
  }

  // Invited to this page: they sign in first, with that email, and come back
  // to it (the sign-in page has an `invite` of its own).
  const email = invitedEmail(searchParams.get("invite"));
  if (email && !hasSession && !pathname.startsWith("/auth/login")) {
    const page = request.nextUrl.clone();
    page.searchParams.delete("invite");
    const login = new URL("/auth/login", request.url);
    login.searchParams.set("invite", email);
    login.searchParams.set("next", page.pathname + page.search);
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

// All written out: Next.js reads this as text and passes over a variable.
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/invitations/:path*",
    "/blocked",
    "/auth/login",
    // The pages somebody is invited to (`~/lib/invited`).
    { source: "/matches/:id/score", has: [{ type: "query", key: "invite" }] },
    { source: "/clubs/:id", has: [{ type: "query", key: "invite" }] },
    { source: "/teams/:id", has: [{ type: "query", key: "invite" }] },
    { source: "/tournaments/:id", has: [{ type: "query", key: "invite" }] },
    {
      source: "/tournaments/:id/auction",
      has: [{ type: "query", key: "invite" }],
    },
    { source: "/matches/:id/stream", has: [{ type: "query", key: "invite" }] },
    { source: "/overlay/:id/control", has: [{ type: "query", key: "invite" }] },
  ],
};
