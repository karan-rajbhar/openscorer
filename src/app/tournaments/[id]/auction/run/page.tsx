import type { Metadata } from "next";
import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AuctionConsole } from "~/components/auction/auction-console";
import { buttonVariants } from "~/components/ds/button";
import { EmptyState } from "~/components/ds/empty-state";
import { ScreenBar } from "~/components/ds/screen";
import { loadAuctionPage } from "../../auction-view";
import { isTournamentId, loadTournamentViewer } from "../../tournament-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Run the auction",
  robots: { index: false, follow: false },
};

/**
 * The auctioneer's screen, for the tournament's organisers. Everyone else
 * is pointed at the board. The auction's documents are read once for the
 * first paint (4 reads); the screen then follows them itself.
 */
export default async function RunAuctionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isTournamentId(id)) notFound();
  const { user, tournament, isOrganiser } = await loadTournamentViewer(id);
  if (!tournament) notFound();
  // Spelled out: `signInHref` lives beside client hooks, which a server
  // page cannot import. `again`: see `proxy.ts`.
  if (!user) {
    redirect(
      `/auth/login?redirect=${encodeURIComponent(`/tournaments/${id}/auction/run`)}&again=1`,
    );
  }
  const loaded = isOrganiser ? await loadAuctionPage(id) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 lg:max-w-7xl">
      {loaded ? (
        <AuctionConsole
          tournamentId={id}
          title={tournament.name}
          initial={loaded.data}
          serverNow={loaded.serverNow}
        />
      ) : (
        <>
          <ScreenBar
            title={tournament.name}
            backHref={`/tournaments/${id}?tab=auction`}
            backLabel="Back to the tournament"
          />
          <EmptyState
            icon={Lock}
            title="Only the tournament's organisers can run its auction"
            description="Everyone can follow it on the board: the player on the block, the bids and every team's purse."
            action={
              <Link
                href={`/tournaments/${id}/auction`}
                className={buttonVariants()}
              >
                Watch the auction
              </Link>
            }
          />
        </>
      )}
    </div>
  );
}
