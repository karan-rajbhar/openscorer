import { notFound } from "next/navigation";
import { isTournamentOver } from "~/app/tournaments/rules";
import { AuctionHub } from "~/components/auction/auction-hub";
import type { AuctionData } from "~/lib/auction/types";
import { teamsRunBy } from "~/lib/firebase/permissions";
import { loadAuctionData } from "../auction-view";
import { loadTournamentViewer } from "../tournament-view";

/**
 * The Auction tab: who is looking (a tab renders without the layout, so it
 * works that out for itself; only organisers are shown its controls, and
 * every change is checked again on the server) and the auction's documents
 * for the first paint (4 reads); the tab then follows them itself.
 */
export async function AuctionTab({ id }: { id: string }) {
  const { db, user, tournament, isOrganiser } = await loadTournamentViewer(id);
  if (!tournament) notFound();
  // The tournament says whether it has an auction (`auction_status`, kept
  // by the auction's own writes): without one there is nothing to read,
  // whoever asks and however they got here.
  const initial: AuctionData = tournament.auction_status
    ? await loadAuctionData(id)
    : { auction: null, pool: null, results: null, live: null };
  // Whoever runs a team copies its auction squad there themselves.
  const runs =
    user && !isOrganiser && initial.auction ? await teamsRunBy(db, user.id) : [];
  return (
    <AuctionHub
      tournamentId={id}
      tournamentName={tournament.name}
      clubId={tournament.club_id ?? null}
      isOrganiser={isOrganiser}
      runs={runs.map((team) => team.id)}
      over={isTournamentOver(tournament.status)}
      initial={initial}
    />
  );
}
