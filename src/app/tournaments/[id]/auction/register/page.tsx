import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { ScreenBar } from "~/components/ds/screen";
import {
  MAX_REGISTRATION_NAME,
  MAX_REGISTRATION_NOTE,
} from "~/lib/auction/store";
import { cn } from "~/lib/utils";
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
  const open = auction.registration_open && auction.status !== "finished";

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
      {open ? (
        <RegisterForm
          auctionId={id}
          tournamentName={tournament.name}
          nameMax={MAX_REGISTRATION_NAME}
          noteMax={MAX_REGISTRATION_NOTE}
        />
      ) : (
        <div className={cn(cardSurface, "space-y-4 p-5 text-center sm:p-6")}>
          <div className="space-y-1">
            <h2 className="text-balance text-base font-semibold text-foreground">
              Registration is closed
            </h2>
            <p className="text-pretty text-sm text-muted-foreground">
              To be in the auction, ask the organiser of {tournament.name}.
            </p>
          </div>
          <Link
            href={`/tournaments/${id}`}
            prefetch={false}
            className={buttonVariants({ variant: "soft" })}
          >
            Go to the tournament
          </Link>
        </div>
      )}
    </div>
  );
}
