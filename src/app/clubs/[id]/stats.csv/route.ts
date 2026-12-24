import {
  clubStatsCsv,
  parseStatsTab,
  tabCsv,
  tabTable,
} from "~/lib/club-stats-export";
import { shortDate } from "~/lib/dates";
import { fileName } from "~/lib/file-name";
import { loadClubStatsExport } from "~/lib/firebase/club-stats-data";
import { noReport, reportRoute, zoneOf } from "~/lib/pdf/response";

export const dynamic = "force-dynamic";

/**
 * The club's statistics as a spreadsheet. Without `?tab=`: one row per
 * player ranked by points, with batting, bowling and fielding figures.
 * With `?tab=batting|bowling|fielding|mvp`: that leaderboard tab's table.
 */
export const GET = reportRoute(async (id, request) => {
  const stats = await loadClubStatsExport(id);
  if (!stats) return noReport("There is no such club, or it is not public.");

  const tab = parseStatsTab(new URL(request.url).searchParams.get("tab"));
  const table = tab ? tabTable(stats.data, tab) : null;
  const body = table ? tabCsv(table) : clubStatsCsv(stats.rows);
  // As the PDF beside it is called.
  const about = table ? table.label.toLowerCase() : "statistics";
  const day = shortDate(new Date(), zoneOf(request));
  const name = fileName(`${stats.club.name} ${about}, ${day}`, "csv");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      // ASCII fallback plus the real name (RFC 5987).
      "Content-Disposition": `attachment; filename="club-statistics.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
});
