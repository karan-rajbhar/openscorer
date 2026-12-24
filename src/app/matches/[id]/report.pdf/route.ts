import { getFullMatchForExport } from "~/app/matches/queries";
import { sidesInBattingOrder } from "~/lib/cricket";
import { logoPng } from "~/lib/pdf/logo";
import { matchReportPdf } from "~/lib/pdf/match-report";
import { noReport, pdfResponse, TRY_AGAIN, zoneOf } from "~/lib/pdf/response";
import { originFromHeaders } from "~/lib/request-origin";

export const dynamic = "force-dynamic";

/** The match's report as a PDF. `?tz=`: the zone it says its times in ("Asia/Kolkata"). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { data: match, error } = await getFullMatchForExport(id);
  if (!match) {
    // The last is how the database says that there is none (`query-builder.ts`).
    const isMissing = /not found|invalid match id|\(or no\) rows/i.test(error ?? "");
    return isMissing ? noReport("There is no such match.", 404) : noReport(TRY_AGAIN, 503);
  }
  const logos = await Promise.all(sidesInBattingOrder(match).map(({ team }) => logoPng(team.logo_url)));
  // The public address: behind the proxy the request's own is one no phone can open.
  const url = `${originFromHeaders(request.headers)}/matches/${id}`;
  const { bytes, name } = await matchReportPdf(match, { url, zone: zoneOf(request), logos });
  return pdfResponse(bytes, name, "match-report.pdf");
}
