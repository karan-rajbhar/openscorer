import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { Button } from "~/components/ds/button";
import { ScreenBar } from "~/components/ds/screen";
import { StreamSetup } from "~/components/overlay/stream-setup";
import { getMatch } from "~/app/matches/queries";
import { getMatchSponsors } from "~/app/overlay/sponsor-actions";
import { canProduceOverlay } from "~/lib/firebase/permissions";
import { createServerClient } from "~/lib/firebase/server";
import { NOT_LET_IN } from "~/lib/invited";
import { requestOrigin } from "~/lib/match-share-server";
import type { Match } from "~/lib/match-types";
import { overlayPath } from "~/lib/overlay/channel-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Stream this match",
  robots: { index: false, follow: false },
};

/**
 * What the signed-in user may do. `runs`: change what the stream shows, as
 * this match's admins and streamers (`canProduceOverlay`); null signed out,
 * or when nobody can say. `scores`: also say who else may.
 */
async function rightsOf(
  matchId: string,
): Promise<{ runs: boolean | null; scores: boolean }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { runs: null, scores: false };
    const [runs, scores] = await Promise.all([
      canProduceOverlay(db, matchId, user.id),
      db.rpc<boolean>("is_match_admin", {
        p_match_id: matchId,
        p_user_id: user.id,
      }),
    ]);
    return { runs, scores: scores.data === true };
  } catch {
    return { runs: null, scores: false };
  }
}

/** The logos its club or tournament has, for who can put them on the stream. */
async function forProducers(matchId: string) {
  const rights = await rightsOf(matchId);
  const theirs = rights.runs
    ? await getMatchSponsors(matchId).catch(() => null)
    : null;
  return { ...rights, theirs };
}

/**
 * Putting a match's score on a live stream, in the order in which it is done
 * (`StreamSetup`).
 */
export default async function StreamMatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [matchResult, { runs, scores, theirs }, origin] = await Promise.all([
    getMatch(id),
    forProducers(id),
    requestOrigin(),
  ]);
  const match = (matchResult.data as Match | null) ?? null;
  if (!match) notFound();

  // Always the clean link: what is on air comes from the control room.
  const overlayUrl = `${origin}${overlayPath(id)}`;
  const qrDataUrl = await QRCode.toDataURL(overlayUrl, {
    margin: 4,
    width: 264,
    errorCorrectionLevel: "M",
    color: { dark: "#181745", light: "#ffffff" },
  }).catch(() => null);

  return (
    <div className="space-y-4">
      <ScreenBar
        title="Stream this match"
        backHref={`/matches/${id}`}
        backLabel="Back to the match"
      />
      <p className="mx-auto max-w-3xl text-sm text-muted-foreground text-pretty xl:max-w-none">
        {match.title}
      </p>
      <div className="mx-auto flex max-w-3xl flex-wrap gap-2 xl:max-w-none">
        {runs && (
          <Button asChild variant="soft" size="sm">
            <Link href={`/overlay/${id}/control`}>Open the control room</Link>
          </Button>
        )}
        <Button asChild variant="ghost" size="sm">
          <Link href="/overlay/test/control">Try it on a demo match</Link>
        </Button>
      </div>
      {runs === false && (
        <p className="mx-auto max-w-3xl text-sm text-muted-foreground text-pretty xl:max-w-none">
          The graphics are run by this match&apos;s scorers, organisers and
          streamers. {NOT_LET_IN}
        </p>
      )}
      <StreamSetup
        matchId={id}
        overlayUrl={overlayUrl}
        qrDataUrl={qrDataUrl}
        canProduce={runs === true}
        scores={scores}
        theirs={theirs}
        match={match}
      />
    </div>
  );
}
