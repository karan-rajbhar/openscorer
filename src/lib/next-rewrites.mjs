/**
 * The app's URL rewrites and redirects (`next.config.mjs`). Kept out of the
 * config file so tests can import them: Firebase App Hosting replaces
 * `next.config.mjs` at build time with a wrapper that exports only the
 * default config, and a test importing anything else from it fails the
 * build's type check.
 */

/**
 * Serves Firebase Auth's helper pages from our own origin so Google sign-in
 * works on browsers that partition third-party storage (Safari/iOS). With
 * `authDomain` set to the app's domain, the SDK loads `/__/auth/*` (handler,
 * iframe) and `/__/firebase/init.json` from here; we proxy them to the
 * project's firebaseapp.com host. Skipped with the emulators, which serve
 * these pages themselves.
 * https://firebase.google.com/docs/auth/web/redirect-best-practices
 *
 * @returns {{ source: string; destination: string }[]}
 */
export function firebaseAuthProxyRewrites() {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "true" || !projectId) {
    return [];
  }
  const origin = `https://${projectId}.firebaseapp.com`;
  return [
    { source: "/__/auth/:path*", destination: `${origin}/__/auth/:path*` },
    {
      source: "/__/firebase/:path*",
      destination: `${origin}/__/firebase/:path*`,
    },
  ];
}

/**
 * Source of the anti-framing headers (`X-Frame-Options`, CSP
 * `frame-ancestors`): every path except Firebase Auth's proxied helper
 * pages (`/__/`) and the overlays themselves (`/overlay/{matchId}`, the
 * stream channel links `/overlay/channel/{id}` and an auction's big screen
 * `/overlay/auction/{id}`), which web-based streaming tools may embed in a
 * frame. Their control rooms (`/overlay/{id}/control`) stay unframeable:
 * they act for a signed-in producer. So does any path deeper than those
 * three shapes.
 */
export const FRAME_HEADERS_SOURCE =
  "/:path((?!__/|overlay/(?:(?:channel|auction)/)?[^/]+/?$).*)";

/**
 * The pages the reports were before they became files. Links people have
 * sent, and apps installed then, still ask for them; what an address asks
 * for (`?tab=`) goes along by itself. Not `permanent`: a browser would keep
 * that for good, mistakes too.
 *
 * @returns {{ source: string; destination: string; permanent: boolean }[]}
 */
export function appRedirects() {
  return ["/matches/:id/report", "/clubs/:id/stats-report", "/tournaments/:id/auction/report"].map(
    (source) => ({ source, destination: `${source}.pdf`, permanent: false }),
  );
}

/**
 * Every rewrite, by phase.
 *
 * @returns {{
 *   beforeFiles: { source: string; destination: string }[];
 *   afterFiles: { source: string; destination: string }[];
 *   fallback: { source: string; destination: string }[];
 * }}
 */
export function appRewrites() {
  return {
    // Checked before app routes, so nothing in the app can shadow `/__/`.
    beforeFiles: firebaseAuthProxyRewrites(),
    afterFiles: [
      {
        source: "/:handle(@[a-zA-Z0-9_]{3,30})",
        destination: "/players/:handle",
      },
    ],
    fallback: [],
  };
}
