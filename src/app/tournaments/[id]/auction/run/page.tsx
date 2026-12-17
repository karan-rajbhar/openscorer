import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AuctionConsole } from "~/components/auction/auction-console";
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
  // page cannot import.
  if (!user) {
    redirect(
      `/auth/login?redirect=${encodeURIComponent(`/tournaments/${id}/auction/run`)}`,
    );
  }
  const loaded = isOrganiser ? await loadAuctionPage(id) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <ScreenBar
        title="Run the auction"
        backHref={`/tournaments/${id}?tab=auction`}
        backLabel="Back to the tournament"
      />
      <p className="text-balance text-center text-sm font-medium text-foreground">
        {tournament.name}
      </p>
      {loaded ? (
        <AuctionConsole
          tournamentId={id}
          initial={loaded.data}
          serverNow={loaded.serverNow}
        />
      ) : (
        <p className="rounded-xl bg-card p-5 text-center text-sm text-muted-foreground shadow-soft">
          Only the tournament&apos;s organisers can run its auction.{" "}
          <Link
            href={`/tournaments/${id}/auction`}
            className="font-medium text-primary underline"
          >
            Watch the auction
          </Link>
        </p>
      )}
    </div>
  );
}
