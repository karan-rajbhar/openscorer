import { auctionBoardPath, buildAuctionReport } from "~/lib/auction/report";
import { auctionReportPdf } from "~/lib/pdf/auction-report";
import { logoPng } from "~/lib/pdf/logo";
import { noReport, pdfResponse, reportRoute, zoneOf } from "~/lib/pdf/response";
import { originFromHeaders } from "~/lib/request-origin";
import { loadAuctionData } from "../../auction-view";
import { isTournamentId, loadTournament } from "../../tournament-view";

export const dynamic = "force-dynamic";

/** The auction's results as a PDF, for everyone, as its board is. `?tz=`: the zone it says its times in. */
export const GET = reportRoute(async (id, request) => {
  if (!isTournamentId(id)) return noReport("There is no such tournament.");
  const [{ data: tournament, error }, data] = await Promise.all([loadTournament(id), loadAuctionData(id)]);
  if (!tournament) {
    // How the database says that there is none (`query-builder.ts`).
    if (error?.code === "PGRST116") return noReport("There is no such tournament.");
    throw new Error(error?.message ?? "The tournament could not be read");
  }
  const report = buildAuctionReport(data, tournament.name);
  if (!report) return noReport("This tournament has no auction results yet.");
  const { bytes, name } = await auctionReportPdf(report, {
    url: `${originFromHeaders(request.headers)}${auctionBoardPath(id)}`,
    zone: zoneOf(request),
    club: (tournament.club as { name?: string | null } | null)?.name,
    logos: await Promise.all(report.teams.map(({ team }) => logoPng(team.logo_url, 64))),
  });
  return pdfResponse(bytes, name, "auction-results.pdf");
});
