import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuctionBoard } from "~/components/auction/auction-board";
import { ScreenBar } from "~/components/ds/screen";
import { cachedForMetadata } from "~/lib/metadata-cache";
import { loadAuctionData } from "../auction-view";
import { isTournamentId, loadTournament } from "../tournament-view";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isTournamentId(id)) return { title: "Auction" };
  const name = await cachedForMetadata(
    `tournament:${id}`,
    async () => (await loadTournament(id)).data?.name,
  );
  return { title: name ? `${name} auction` : "Auction" };
}

/**
 * The auction's public board: anyone with the link follows the bidding,
 * and a signed-in owner bids for their team here. The auction's documents
 * are read once for the first paint (4 reads); the page then follows them
 * itself, one read per change.
 */
export default async function AuctionBoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isTournamentId(id)) notFound();
  const [{ data: tournament }, initial] = await Promise.all([
    loadTournament(id),
    loadAuctionData(id),
  ]);
  if (!tournament || !initial.auction) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <ScreenBar
        title="Auction"
        backHref={`/tournaments/${id}?tab=auction`}
        backLabel="Back to the tournament"
      />
      <p className="text-balance text-center text-sm font-medium text-foreground">
        {tournament.name}
      </p>
      <AuctionBoard
        tournamentId={id}
        initial={initial}
        serverNow={Date.now()}
      />
    </div>
  );
}
