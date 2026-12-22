"use client";

/**
 * Everything the auction's big screen draws on its 1920x1080 canvas, for
 * a projector, an OBS browser source or a stream: the player on the block
 * with the teams under them, the sold / unsold graphic, the purses, the
 * squads, or a holding card before the auction starts. Nothing here is a
 * control: what is drawn goes on air.
 *
 * It draws what it is given (`data`, already held for `?delay=`; `cue`
 * from `useSoldCue`) in the overlay's palette, so it repaints under every
 * package; plain packages stay quiet, broadcast ones use caps and motion.
 */

import { useMemo } from "react";
import { usePhotosAhead } from "~/components/auction/use-photos";
import { summarise } from "~/lib/auction/summary";
import type {
  AuctionData,
  AuctionDoc,
  LiveDoc,
  LiveLast,
} from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { CornerWatermark } from "../corner-watermark";
import { OV, OverlayFrame } from "../overlay-kit";
import { MOTION } from "../packages/motion";
import { OverlayPackageScope } from "../packages/registry";
import type { MotionSpec } from "../packages/types";
import type { SponsorItem } from "../types";
import { FitStage } from "./fit-stage";
import { Enter, LookContext, useHeading, useLook, type Look } from "./kit";
import { LotCard } from "./lot-card";
import { PurseTable } from "./purse-table";
import { SoldLayer } from "./sold-graphic";
import { SquadsBoard } from "./squads-board";
import { TeamStrip } from "./team-strip";
import {
  lotViewOf,
  progressLine,
  packageKindOf,
  photosToCome,
  STAGE,
  stageViewOf,
  stripColumns,
  teamStripRows,
  type StageView,
} from "./view-model";

export interface AuctionStageProps {
  /** The auction's four documents as they are to be drawn. */
  data: AuctionData;
  /** The documents are in: nothing is drawn before, so nothing flashes. */
  ready: boolean;
  /** The outcome on air (`useSoldCue`); null: none. */
  cue: LiveLast | null;
  /** A package id (`resolveOverlayTheme`). */
  theme?: string;
  /** The tournament's name, for the holding card before the auction's own. */
  title?: string | null;
  /** The tournament's corner sponsors. */
  sponsors?: SponsorItem[];
  /** The server's clock minus this device's (ms), for the lot's clock. */
  clockOffsetMs?: number;
  /** A colour behind the canvas (`?bg=`); null: transparent, for OBS. */
  backdrop?: string | null;
  /** 1920x1080 action / title safe guides (setting up only). */
  showSafeZone?: boolean;
  /** The link names no tournament: a small note instead of a blank page. */
  missing?: boolean;
  /** A QR code of the auction's public board, on the holding card. */
  boardQr?: string | null;
  /** A preview: honours prefers-reduced-motion (the output never does). */
  preview?: boolean;
}

/** Where every view sits: clear of the corner chips, inside title safe. */
const FRAME = {
  top: STAGE.top,
  bottom: STAGE.bottom,
  left: STAGE.side,
  right: STAGE.side,
} as const;

/** A view coming on: a fade on plain packages, a rise on broadcast ones. */
const VIEW_ENTER: Record<Look, MotionSpec> = {
  plain: MOTION.fadeIn(300),
  broadcast: MOTION.slideUp(450, "36px"),
};

function HoldingCard({
  name,
  missing,
  boardQr,
}: {
  name: string;
  missing: boolean;
  boardQr?: string | null;
}) {
  const heading = useHeading();
  const look = useLook();
  if (missing) {
    return (
      <p className="absolute bottom-6 left-6 rounded-md bg-black/80 px-4 py-2 text-base text-white">
        This link does not match a CricScore auction. Copy it again from the
        tournament.
      </p>
    );
  }
  return (
    <Enter
      spec={VIEW_ENTER[look]}
      className="fixed inset-0 flex items-center justify-center p-24"
    >
      <section
        className={cn(
          "w-full max-w-[60rem] rounded-lg px-14 py-12 text-center",
          OV.bar,
          OV.shadow,
        )}
      >
        <h2 className={cn("text-balance text-[4rem] leading-tight", heading)}>
          {name}
        </h2>
        <p className={cn("mt-3 text-[2.25rem] leading-tight", OV.barMuted)}>
          Auction starts soon
        </p>
        {boardQr && (
          // The room's way onto the board: owners scan, sign in and bid.
          <div className="mt-10 flex items-center justify-center gap-8 text-left">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL */}
            <img
              src={boardQr}
              alt="QR code of the auction's page"
              className="h-48 w-48 shrink-0 rounded-md bg-white p-2"
            />
            <p className="max-w-[26rem] text-[1.75rem] leading-snug">
              Follow it on your phone.{" "}
              <span className={OV.barMuted}>
                Team owners: scan, sign in and bid from there.
              </span>
            </p>
          </div>
        )}
      </section>
    </Enter>
  );
}

/** The player on the block (or a line while nobody is) over the teams. */
function LotScreen({
  data,
  auction,
  live,
  clockOffsetMs,
}: {
  data: AuctionData;
  auction: AuctionDoc;
  live: LiveDoc;
  clockOffsetMs?: number;
}) {
  const look = useLook();
  const { pool, results } = data;
  const lot = useMemo(
    () => lotViewOf(auction, pool, live),
    [auction, pool, live],
  );
  const rows = useMemo(
    () => teamStripRows(auction, live, results),
    [auction, live, results],
  );
  const progress = useMemo(
    () => progressLine(summarise(auction, pool, results, live)),
    [auction, pool, results, live],
  );
  return (
    <div className="fixed flex flex-col gap-5" style={FRAME}>
      {lot ? (
        <Enter
          key={lot.seq}
          spec={VIEW_ENTER[look]}
          className="flex min-h-0 flex-1 flex-col"
        >
          <LotCard
            lot={lot}
            title={`${auction.name} · Player auction`}
            progress={progress}
            clockOffsetMs={clockOffsetMs ?? 0}
            dense={rows.length > stripColumns(rows.length)}
          />
        </Enter>
      ) : (
        <section
          className={cn(
            "flex min-h-0 flex-1 items-center justify-center rounded-lg",
            OV.card,
            OV.shadow,
          )}
        >
          <p className="text-[3rem] font-semibold leading-tight">
            {live.status === "finished"
              ? "The auction is over"
              : "Waiting for the next player"}
          </p>
        </section>
      )}
      <TeamStrip rows={rows} />
    </div>
  );
}

/** The purses or the squads, from the one summary of the auction. */
function BoardScreen({
  view,
  data,
  auction,
  live,
}: {
  view: "purses" | "squads";
  data: AuctionData;
  auction: AuctionDoc;
  live: LiveDoc;
}) {
  const look = useLook();
  const { pool, results } = data;
  const summary = useMemo(
    () => summarise(auction, pool, results, live),
    [auction, pool, results, live],
  );
  return (
    <Enter
      spec={VIEW_ENTER[look]}
      className="fixed flex items-center justify-center"
      style={FRAME}
    >
      {view === "purses" ? (
        <PurseTable auction={auction} summary={summary} />
      ) : (
        <SquadsBoard
          auction={auction}
          summary={summary}
          final={live.status === "finished"}
        />
      )}
    </Enter>
  );
}

function ViewOnAir({
  view,
  data,
  title,
  clockOffsetMs,
  missing,
  boardQr,
}: {
  view: StageView;
  data: AuctionData;
  title?: string | null;
  clockOffsetMs?: number;
  missing?: boolean;
  boardQr?: string | null;
}) {
  const { auction, live } = data;
  if (view === "holding" || !auction || !live) {
    return (
      <HoldingCard
        name={auction?.name ?? title ?? "Player auction"}
        missing={!!missing && !auction}
        boardQr={boardQr}
      />
    );
  }
  if (view === "lot") {
    return (
      <LotScreen
        data={data}
        auction={auction}
        live={live}
        clockOffsetMs={clockOffsetMs}
      />
    );
  }
  // While an outcome plays it has the screen to itself.
  if (view === "sold") return null;
  return (
    <BoardScreen
      key={view}
      view={view}
      data={data}
      auction={auction}
      live={live}
    />
  );
}

function SafeZone() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50"
      role="img"
      aria-label="Safe-zone guides: action safe 90 percent, title safe 80 percent"
    >
      <div className="absolute inset-[5%] border border-dashed border-amber-400/60 p-2 text-sm text-amber-300">
        Action safe (90%)
      </div>
      <div className="absolute inset-[10%] border border-dashed border-sky-400/60 p-2 text-sm text-sky-300">
        Title safe (80%)
      </div>
    </div>
  );
}

/** What is drawn once the documents are in. */
function StageLayers({
  view,
  data,
  cue,
  title,
  sponsors,
  clockOffsetMs,
  missing,
  boardQr,
  theme,
}: Pick<
  AuctionStageProps,
  | "data"
  | "cue"
  | "title"
  | "sponsors"
  | "clockOffsetMs"
  | "missing"
  | "boardQr"
> & {
  view: StageView;
  theme: string;
}) {
  const { auction, live, pool } = data;
  return (
    <>
      <CornerWatermark sponsors={sponsors} theme={theme} />
      {view !== "holding" && live?.status === "paused" && (
        <p
          className={cn(
            "fixed left-12 top-10 z-20 rounded-md px-3.5 py-2 text-lg font-medium leading-tight",
            OV.card,
            OV.shadow,
          )}
        >
          Paused
        </p>
      )}
      <ViewOnAir
        view={view}
        data={data}
        title={title}
        clockOffsetMs={clockOffsetMs}
        missing={missing}
        boardQr={boardQr}
      />
      {auction && (
        <SoldLayer
          cue={view === "sold" ? cue : null}
          auction={auction}
          pool={pool}
          teams={data.live?.teams ?? []}
        />
      )}
    </>
  );
}

export function AuctionStage({
  data,
  ready,
  cue,
  theme = "standard",
  title,
  sponsors,
  clockOffsetMs,
  backdrop,
  showSafeZone,
  missing,
  boardQr,
  preview,
}: AuctionStageProps) {
  const view = ready ? stageViewOf(data, cue !== null) : null;
  const { auction, pool, results, live } = data;
  usePhotosAhead(
    useMemo(
      () => photosToCome({ auction, pool, results, live }),
      [auction, pool, results, live],
    ),
  );
  return (
    <FitStage backdrop={backdrop}>
      <OverlayPackageScope
        theme={theme}
        customColors={null}
        state={null}
        respectReducedMotion={preview}
      >
        <LookContext.Provider value={packageKindOf(theme)}>
          <OverlayFrame
            state={null}
            theme={theme}
            data-auction-view={view ?? "none"}
            className="pointer-events-none fixed inset-0 overflow-hidden"
          >
            {view && (
              <StageLayers
                view={view}
                data={data}
                cue={cue}
                title={title}
                sponsors={sponsors}
                clockOffsetMs={clockOffsetMs}
                missing={missing}
                boardQr={boardQr}
                theme={theme}
              />
            )}
            {showSafeZone && <SafeZone />}
          </OverlayFrame>
        </LookContext.Provider>
      </OverlayPackageScope>
    </FitStage>
  );
}
