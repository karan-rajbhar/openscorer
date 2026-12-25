import type { Metadata } from "next";
import QRCode from "qrcode";
import {
  backdropOf,
  delayMsOf,
  safeZoneOf,
} from "~/components/overlay/auction/view-model";
import { resolveAuctionTheme } from "~/components/overlay/overlay-themes";
import { TransparentPage } from "~/components/overlay/transparent-page";
import type { SponsorItem } from "~/components/overlay/types";
import { serverDataSource } from "~/lib/firebase/server-ds";
import { requestOrigin } from "~/lib/match-share-server";
import type { Sponsor } from "~/lib/firebase/types";
import { overlaySponsorItems } from "~/lib/overlay/sponsor-items";
import { AuctionOverlayClient } from "./auction-overlay-client";
import {
  DEMO_AUCTION_ID,
  DEMO_SPONSORS,
  demoAuction,
  demoStateOf,
  demoUnitOf,
} from "./demo-data";

/**
 * The auction's big screen (`/overlay/auction/{tournamentId}`): a
 * projector, an OBS browser source or a stream. The browser follows the
 * auction itself; this page reads only the tournament (1 read) for its
 * name and corner sponsors. `/overlay/auction/demo?state=` draws sample
 * data and reads nothing.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Auction screen",
  robots: { index: false, follow: false },
};

/** A tournament's id: part of a document path. */
const ID = /^[\w-]{1,128}$/;

/** What the link may set. */
const QUERY = ["theme", "bg", "delay", "safe", "state", "unit"] as const;

interface Tournament {
  name: string | null;
  sponsors: SponsorItem[];
  /** No such tournament (a read that failed is not this). */
  missing: boolean;
}

async function readTournament(id: string): Promise<Tournament> {
  try {
    const doc = (await serverDataSource().getById("tournaments", id)) as {
      name?: unknown;
      sponsors?: Sponsor[] | null;
    } | null;
    if (!doc) return { name: null, sponsors: [], missing: true };
    return {
      name: typeof doc.name === "string" && doc.name ? doc.name : null,
      sponsors: overlaySponsorItems(
        Array.isArray(doc.sponsors) ? doc.sponsors : [],
        "corner",
      ),
      missing: false,
    };
  } catch (err) {
    console.error(
      "Auction screen: could not read the tournament:",
      err instanceof Error ? err.name : "error",
    );
    return { name: null, sponsors: [], missing: false };
  }
}

/**
 * The tournament's name and corner sponsors (1 read, never fatal), and
 * the server's clock once it is read: the screen's clock starts there.
 */
async function loadScreen(
  id: string,
): Promise<Tournament & { serverNow: number }> {
  const tournament = await readTournament(id);
  return { ...tournament, serverNow: Date.now() };
}

/** The demo's documents for `?state=` and `?unit=`, timed from now. */
function loadDemo(query: { state?: string; unit?: string }) {
  const serverNow = Date.now();
  return {
    serverNow,
    demo: demoAuction(
      demoStateOf(query.state),
      serverNow,
      demoUnitOf(query.unit),
    ),
  };
}

/**
 * A QR code of the auction's public board, for the holding card: the room
 * follows on its phones, and owners scan, sign in and bid. Null when it
 * cannot be made: the card is shown without it.
 */
async function boardQrOf(auctionId: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(
      `${await requestOrigin()}/tournaments/${auctionId}/auction`,
      {
        margin: 2,
        width: 384,
        errorCorrectionLevel: "M",
        color: { dark: "#181745", light: "#ffffff" },
      },
    );
  } catch {
    return null;
  }
}

export default async function AuctionOverlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { auctionId } = await params;
  const given = await searchParams;
  // A parameter given twice counts once.
  const query = Object.fromEntries(
    QUERY.map((key) => [key, [given[key]].flat()[0]]),
  ) as Partial<Record<(typeof QUERY)[number], string>>;
  // Anything else is never an auction: nothing is read for it.
  if (!ID.test(auctionId)) return <TransparentPage />;

  const look = {
    theme: resolveAuctionTheme(query.theme),
    backdrop: backdropOf(query.bg),
    showSafeZone: safeZoneOf(query.safe),
  };

  if (auctionId === DEMO_AUCTION_ID) {
    return (
      <>
        <TransparentPage />
        <AuctionOverlayClient
          auctionId={auctionId}
          sponsors={DEMO_SPONSORS}
          {...loadDemo(query)}
          {...look}
        />
      </>
    );
  }

  const { name, sponsors, missing, serverNow } = await loadScreen(auctionId);
  const boardQr = missing ? null : await boardQrOf(auctionId);
  return (
    <>
      <TransparentPage />
      <AuctionOverlayClient
        auctionId={auctionId}
        title={name}
        sponsors={sponsors}
        missing={missing}
        boardQr={boardQr}
        serverNow={serverNow}
        delayMs={delayMsOf(query.delay)}
        {...look}
      />
    </>
  );
}
