import { parseStatsTab } from "~/lib/club-stats-export";
import { loadClubStatsExport } from "~/lib/firebase/club-stats-data";
import { clubReportPdf } from "~/lib/pdf/club-report";
import { logoPng } from "~/lib/pdf/logo";
import { noReport, pdfResponse, reportRoute, zoneOf } from "~/lib/pdf/response";
import { originFromHeaders } from "~/lib/request-origin";

export const dynamic = "force-dynamic";

/** The club's statistics as a PDF. `?tab=`: one leaderboard alone; `?tz=`: the zone its day is said in. */
export const GET = reportRoute(async (id, request) => {
  const stats = await loadClubStatsExport(id);
  // One line for both: that a club is there is told to nobody it is hidden from.
  if (!stats) return noReport("There is no such club, or it is not public.");
  const { bytes, name } = await clubReportPdf(stats, {
    url: `${originFromHeaders(request.headers)}/clubs/${id}`,
    zone: zoneOf(request),
    tab: parseStatsTab(new URL(request.url).searchParams.get("tab")),
    logo: await logoPng(stats.club.logo_url),
  });
  return pdfResponse(bytes, name, "club-statistics.pdf");
});
