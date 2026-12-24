/**
 * Where a sign-in address leads once signed in: its `redirect` or `next`
 * when that is a page of this site (`origin`), else the dashboard. Shared by
 * the sign-in page and the route guard.
 *
 * Resolved the way the router will resolve it, so `/\host` or a path with a
 * tab in it cannot lead to another site. The path is resolved once more on
 * its own, as the router gets it: `/.//host` is on this site, its path
 * `//host` is not.
 */
export function afterSignIn(
  params: Pick<URLSearchParams, "get">,
  origin: string,
): string {
  const target = params.get("redirect") ?? params.get("next");
  if (!target) return "/dashboard";
  try {
    const url = new URL(target, origin);
    const path = url.pathname + url.search + url.hash;
    if (url.origin === origin && new URL(path, origin).origin === origin) {
      return path;
    }
  } catch {
    // Not a URL: fall through.
  }
  return "/dashboard";
}
