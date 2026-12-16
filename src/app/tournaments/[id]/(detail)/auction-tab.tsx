import { notFound } from "next/navigation";
import { isTournamentOver } from "~/app/tournaments/rules";
import { AuctionHub } from "~/components/auction/auction-hub";
import { loadAuctionData } from "../auction-view";
import { loadTournamentViewer } from "../tournament-view";

/**
 * The Auction tab: who is looking (a tab renders without the layout, so it
 * checks for itself) and the auction's documents for the first paint (4
 * reads); the tab then follows them itself.
 */
export async function AuctionTab({ id }: { id: string }) {
  const { tournament, isOrganiser } = await loadTournamentViewer(id);
  if (!tournament) notFound();
  const initial = await loadAuctionData(id);
  return (
    <AuctionHub
      tournamentId={id}
      tournamentName={tournament.name}
      clubId={tournament.club_id ?? null}
      isOrganiser={isOrganiser}
      over={isTournamentOver(tournament.status)}
      initial={initial}
    />
  );
}
