import type { Metadata } from "next";
import { Gavel, Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "~/components/ds/button";
import { EmptyState } from "~/components/ds/empty-state";
import { ScreenBar } from "~/components/ds/screen";
import {
  MAX_REGISTRATION_NAME,
  MAX_REGISTRATION_NOTE,
} from "~/lib/auction/types";
import { loadAuctionDoc } from "../../auction-view";
import { isTournamentId, loadTournament } from "../../tournament-view";
import { RegisterForm } from "./register-form";

export const dynamic = "force-dynamic";

// One title for every tournament: a per-tournament one would be read again
// by every prefetch, and this page is opened from a shared link.
export const metadata: Metadata = {
  title: "Register for the auction",
  robots: { index: false, follow: false },
};

/**
 * Where a player puts their name forward for a tournament's auction. Open
 * to everyone, signed in or not: sign-in is by invite, and most players
 * have no account. Nothing sent from here becomes a player until an
 * organiser approves it (`POST /api/auction/register`).
 */
export default async function AuctionRegisterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isTournamentId(id)) notFound();
  // Only the auction's own document says whether registration is open.
  const [{ data: tournament }, auction] = await Promise.all([
    loadTournament(id),
    loadAuctionDoc(id),
  ]);
  if (!tournament || !auction) notFound();
  const over = auction.status === "finished";

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <ScreenBar
        title="Register for the auction"
        backHref={`/tournaments/${id}`}
        backLabel="Back to the tournament"
      />
      <p className="text-balance text-center text-sm font-medium text-foreground">
        {tournament.name}
      </p>
      {over ? (
        <EmptyState
          icon={Gavel}
          title="The auction is over"
          action={
            <Link
              href={`/tournaments/${id}/auction`}
              prefetch={false}
              className={buttonVariants({ variant: "soft" })}
            >
              See the squads
            </Link>
          }
        />
      ) : auction.registration_open ? (
        <RegisterForm
          auctionId={id}
          tournamentName={tournament.name}
          nameMax={MAX_REGISTRATION_NAME}
          noteMax={MAX_REGISTRATION_NOTE}
        />
      ) : (
        <EmptyState
          icon={Lock}
          title="Registration is closed"
          description={`To be in the auction, ask the organiser of ${tournament.name}.`}
          action={
            <Link
              href={`/tournaments/${id}`}
              prefetch={false}
              className={buttonVariants({ variant: "soft" })}
            >
              Go to the tournament
            </Link>
          }
        />
      )}
    </div>
  );
}
