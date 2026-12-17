"use client";

import { useEffect, useState } from "react";
import { useAuction } from "~/components/auction/use-auction";
import { AuctionStage } from "~/components/overlay/auction/auction-stage";
import { useSoldCue } from "~/components/overlay/auction/use-sold-cue";
import { isFreshCue } from "~/components/overlay/auction/view-model";
import { useDelayed } from "~/components/overlay/overlay-data";
import type { SponsorItem } from "~/components/overlay/types";
import type { AuctionData, LiveLast } from "~/lib/auction/types";

/** Longest wait for every document before drawing from those that are in. */
const STATE_WAIT_MS = 3000;
/** With no answer at all after this long, the holding card is drawn. */
const LONG_WAIT_MS = 10_000;

/** Nothing rendered on the server: the listeners bring the documents. */
const NOTHING: AuctionData = {
  auction: null,
  pool: null,
  results: null,
  live: null,
};

interface ScreenSettings {
  /** A package id (`?theme=`, resolved by the page). */
  theme?: string;
  /** The tournament's name, for the holding card. */
  title?: string | null;
  /** The tournament's corner sponsors. */
  sponsors?: SponsorItem[];
  /** Server clock when the page was rendered (ms). */
  serverNow?: number;
  /** Milliseconds each change is held (`?delay=`), when the video lags. */
  delayMs?: number;
  /** A colour behind the canvas (`?bg=`); null: transparent. */
  backdrop?: string | null;
  /** Safe-zone guides (`?safe=1`). */
  showSafeZone?: boolean;
  /** The link names no tournament. */
  missing?: boolean;
  /** A QR code of the auction's public board (a data URL), for the room. */
  boardQr?: string | null;
}

interface AuctionOverlayClientProps extends ScreenSettings {
  auctionId: string;
  /** The demo's documents (`/overlay/auction/demo`): nothing is followed. */
  demo?: AuctionData | null;
}

/**
 * The server's clock minus this device's, estimated once when the screen
 * mounts (a later estimate would include the time since rendering).
 */
function useClockOffset(serverNow: number | undefined): number {
  const [offset] = useState(() =>
    serverNow === undefined ? 0 : serverNow - Date.now(),
  );
  return offset;
}

/** The stage with what the link asked for. */
function Stage({
  data,
  ready,
  cue,
  clockOffsetMs,
  settings,
}: {
  data: AuctionData;
  ready: boolean;
  cue: LiveLast | null;
  clockOffsetMs: number;
  settings: ScreenSettings;
}) {
  return (
    <AuctionStage
      data={data}
      ready={ready}
      cue={cue}
      theme={settings.theme}
      title={settings.title}
      sponsors={settings.sponsors}
      clockOffsetMs={clockOffsetMs}
      backdrop={settings.backdrop}
      showSafeZone={settings.showSafeZone}
      missing={settings.missing}
      boardQr={settings.boardQr}
    />
  );
}

/** Follows the auction's four documents and draws them. */
function LiveScreen({
  auctionId,
  offsetMs,
  settings,
}: {
  auctionId: string;
  offsetMs: number;
  settings: ScreenSettings;
}) {
  // Never paused: OBS may report a source on air as hidden.
  const snap = useAuction(auctionId, NOTHING, {
    keepAwake: true,
    serverNow: settings.serverNow,
  });
  const delayMs = settings.delayMs ?? 0;
  // The clock as each live change corrects it, where the page was told
  // the server's time.
  const clock = settings.serverNow === undefined ? offsetMs : snap.offset;

  // Draw once every document has answered (no flash of a half-read
  // auction), or after a short wait from the two a view cannot do without.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), STATE_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  // A hall whose network never answers must not leave the projector
  // black: after a longer wait the holding card is drawn with what there
  // is, and the auction takes over when it arrives.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGaveUp(true), LONG_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  const ready =
    snap.loaded || (waited && !!snap.auction && !!snap.live) || gaveUp;
  // Each change is held for `?delay=`; the first shows at once.
  const shown = useDelayed(ready ? snap : null, delayMs);

  const data = shown ?? NOTHING;
  const cue = useSoldCue(data.live?.last ?? null, {
    loaded: shown !== null,
    offsetMs: clock,
  });

  return (
    <Stage
      data={data}
      ready={shown !== null}
      cue={cue}
      // What is drawn is `delayMs` old: so is its clock.
      clockOffsetMs={clock - delayMs}
      settings={settings}
    />
  );
}

/**
 * The demo: its documents drawn as they are. An outcome timed at the
 * page's own clock is on air and stays up, for a screenshot.
 */
function DemoScreen({
  data,
  offsetMs,
  settings,
}: {
  data: AuctionData;
  offsetMs: number;
  settings: ScreenSettings;
}) {
  const last = data.live?.last ?? null;
  const fresh = last !== null && isFreshCue(last, settings.serverNow ?? 0);
  return (
    <Stage
      data={data}
      ready
      cue={fresh ? last : null}
      clockOffsetMs={offsetMs}
      settings={settings}
    />
  );
}

/**
 * The auction's big screen (`/overlay/auction/{tournamentId}`): a
 * 1920x1080 page for a projector, an OBS browser source or a stream,
 * scaled to its window. It follows the auction's four public documents,
 * one listener each (a read when it attaches and one per change): no
 * polling, no collection listener, no server action (a source left open
 * outlives deploys). Nothing on it is a control.
 */
export function AuctionOverlayClient({
  auctionId,
  demo = null,
  ...settings
}: AuctionOverlayClientProps) {
  const offsetMs = useClockOffset(settings.serverNow);
  if (demo) {
    return <DemoScreen data={demo} offsetMs={offsetMs} settings={settings} />;
  }
  return (
    <LiveScreen auctionId={auctionId} offsetMs={offsetMs} settings={settings} />
  );
}
