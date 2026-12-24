import { getFullMatchForExport } from "~/app/matches/queries";
import { sidesInBattingOrder } from "~/lib/cricket";
import { logoPng } from "~/lib/pdf/logo";
import { matchReportPdf } from "~/lib/pdf/match-report";
import { noReport, pdfResponse, reportRoute, zoneOf } from "~/lib/pdf/response";
import { originFromHeaders } from "~/lib/request-origin";

export const dynamic = "force-dynamic";

/** The match's report as a PDF. `?tz=`: the zone it says its times in ("Asia/Kolkata"). */
export const GET = reportRoute(async (id, request) => {
  const { data: match, error } = await getFullMatchForExport(id);
  if (!match) {
    // The last is how the database says that there is none (`query-builder.ts`).
    if (/not found|invalid match id|\(or no\) rows/i.test(error ?? "")) return noReport("There is no such match.");
    throw new Error(error ?? "The match could not be read");
  }
  const logos = await Promise.all(sidesInBattingOrder(match).map(({ team }) => logoPng(team.logo_url)));
  // The public address: behind the proxy the request's own is one no phone can open.
  const url = `${originFromHeaders(request.headers)}/matches/${id}`;
  const { bytes, name } = await matchReportPdf(match, { url, zone: zoneOf(request), logos });
  return pdfResponse(bytes, name, "match-report.pdf");
});
