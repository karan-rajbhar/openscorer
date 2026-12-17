/** /matches/<id>/report: the printable match report (bare, always light). */
export function isMatchReportPath(
  pathname: string | null | undefined,
): boolean {
  return /^\/matches\/[^/]+\/report\/?$/.test(pathname ?? "");
}

/** /clubs/<id>/stats-report: the club's printable statistics (same shell). */
export function isClubStatsReportPath(
  pathname: string | null | undefined,
): boolean {
  return /^\/clubs\/[^/]+\/stats-report\/?$/.test(pathname ?? "");
}

/** /tournaments/<id>/auction/report: the auction's printable results. */
export function isAuctionReportPath(
  pathname: string | null | undefined,
): boolean {
  return /^\/tournaments\/[^/]+\/auction\/report\/?$/.test(pathname ?? "");
}

/**
 * A printable report page: no app shell, it brings its own toolbar, and it
 * is always light. `THEME_BEFORE_PAINT` in `app/layout.tsx` repeats these
 * paths as one expression (it runs before any module loads):
 * `report-route.test.ts` keeps the two in step.
 */
export function isReportPath(pathname: string | null | undefined): boolean {
  return (
    isMatchReportPath(pathname) ||
    isClubStatsReportPath(pathname) ||
    isAuctionReportPath(pathname)
  );
}
