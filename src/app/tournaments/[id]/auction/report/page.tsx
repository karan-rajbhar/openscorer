import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { LocalDate } from "~/components/ds/local-date";
import { AuctionReportView } from "~/components/report/auction-report-view";
import {
  auctionBoardPath,
  auctionReportFileName,
  buildAuctionReport,
} from "~/lib/auction/report";
import { originFromHeaders } from "~/lib/request-origin";
import { loadAuctionData } from "../../auction-view";
import { isTournamentId, loadTournament } from "../../tournament-view";

export const dynamic = "force-dynamic";

// Static: the report is opened by `window.open` or a plain link, never
// prefetched, and a title needs no read of its own.
export const metadata: Metadata = {
  title: "Auction report",
  robots: { index: false, follow: false },
};

/**
 * The auction's printable results (the Auction tab's "Auction report"):
 * the totals, every team and the biggest buys, then each squad, the unsold
 * players and the trades. Public, as the auction's documents are; it
 * shares or prints as an A4 PDF, like the match report. Nothing to show
 * until someone has been placed in a team.
 */
export default async function AuctionReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isTournamentId(id)) notFound();
  const [{ data: tournament }, data] = await Promise.all([
    loadTournament(id),
    loadAuctionData(id),
  ]);
  const report = tournament ? buildAuctionReport(data, tournament.name) : null;
  if (!report) notFound();

  const boardUrl = `${originFromHeaders(await headers())}${auctionBoardPath(id)}`;
  const qrDataUrl = await QRCode.toDataURL(boardUrl, {
    margin: 4,
    width: 260,
    errorCorrectionLevel: "M",
    color: { dark: "#181745", light: "#ffffff" },
  });
  const now = new Date();
  const club = (tournament?.club as { name?: string | null } | null)?.name;

  return (
    <AuctionReportView
      report={report}
      club={club ?? null}
      boardUrl={boardUrl}
      // The viewer's day, not the server's (UTC).
      generated={<LocalDate value={now.toISOString()} format="short" />}
      fileName={auctionReportFileName(report.name, now)}
      qrDataUrl={qrDataUrl}
    />
  );
}
