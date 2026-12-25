import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { Button } from "~/components/ds/button";
import { ScreenBar } from "~/components/ds/screen";
import { StreamSetup } from "~/components/overlay/stream-setup";
import type { LiveMatchState } from "~/components/overlay/types";
import { getLiveMatchState, getMatch } from "~/app/matches/queries";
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
 * Whether the signed-in user may run this match's graphics: its admins and
 * streamers (`canProduceOverlay`). null signed out, or when nobody can say.
 */
async function canProduce(matchId: string): Promise<boolean | null> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return null;
    return await canProduceOverlay(db, matchId, user.id);
  } catch {
    return null;
  }
}

async function loadStreamPage(id: string) {
  const [matchResult, liveResult, producer, origin] = await Promise.all([
    getMatch(id),
    getLiveMatchState(id),
    canProduce(id),
    requestOrigin(),
  ]);
  return { matchResult, liveResult, producer, origin, serverNow: Date.now() };
}

/**
 * Putting a match's score on a live stream, step by step: the streaming
 * tool, the look, the overlay link (with a QR code for phones), a test,
 * and who runs the graphics.
 */
export default async function StreamMatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { matchResult, liveResult, producer, origin, serverNow } =
    await loadStreamPage(id);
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
        {match.title}: add the live score to your stream. It updates by itself
        after every ball.
      </p>
      <div className="mx-auto flex max-w-3xl flex-wrap gap-2 xl:max-w-none">
        {producer && (
          <Button asChild variant="soft" size="sm">
            <Link href={`/overlay/${id}/control`}>Open the control room</Link>
          </Button>
        )}
        <Button asChild variant="ghost" size="sm">
          <Link href="/overlay/test/control">Try it on a demo match</Link>
        </Button>
      </div>
      {producer === false && (
        <p className="mx-auto max-w-3xl text-sm text-muted-foreground text-pretty xl:max-w-none">
          The graphics are run by this match&apos;s scorers, organisers and
          streamers. {NOT_LET_IN}
        </p>
      )}
      <StreamSetup
        matchId={id}
        overlayUrl={overlayUrl}
        qrDataUrl={qrDataUrl}
        canProduce={producer === true}
        state={(liveResult.data as LiveMatchState | null) ?? null}
        match={match}
        serverNow={serverNow}
      />
    </div>
  );
}
