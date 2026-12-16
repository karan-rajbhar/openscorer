"use client";

/**
 * The player on the block: who they are on the left (photo or initials,
 * role, career line, base price), the bidding on the right (the standing
 * bid and who holds it, the clock, the last few bids).
 */

import { useCountdown } from "~/components/auction/use-auction";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { AnimatedNumber } from "../packages/motion";
import { AvatarSlot } from "../packages/shared/slots";
import { TeamCrest, useHeading, useLook } from "./kit";
import {
  clockText,
  fitFontPx,
  nameFontPx,
  rem,
  type LotView,
} from "./view-model";

/** Width of the bid figure's line inside the bidding panel (px). */
const BID_LINE_PX = 576;

function PlayerSide({ lot, dense }: { lot: LotView; dense: boolean }) {
  const heading = useHeading();
  return (
    <div
      className={cn("flex min-w-0 flex-1 items-center gap-10 px-10", OV.card)}
    >
      <AvatarSlot
        url={lot.player?.avatar_url}
        name={lot.name}
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden rounded-lg",
          OV.panel,
          dense ? "h-[21rem] w-[17rem]" : "h-[27rem] w-[21rem]",
        )}
        imgClassName="h-full w-full object-cover"
        textClassName="text-[8rem] font-semibold leading-none"
      />
      <div className="min-w-0 flex-1">
        {lot.category && (
          <p
            className={cn(
              "mb-4 inline-block max-w-full truncate rounded-md px-3.5 py-1 text-[1.5rem] font-medium leading-tight",
              OV.accent,
            )}
          >
            {lot.category}
          </p>
        )}
        <h2
          className={cn(
            "line-clamp-2 text-balance break-words leading-[1.04]",
            heading,
          )}
          style={{ fontSize: rem(nameFontPx(lot.name)) }}
        >
          {lot.name}
        </h2>
        {lot.role && (
          <p className="mt-4 truncate text-[2.25rem] font-medium leading-tight">
            {lot.role}
          </p>
        )}
        {lot.detail && (
          <p
            className={cn(
              "mt-1 truncate text-[1.75rem] leading-tight",
              OV.cardMuted,
            )}
          >
            {lot.detail}
          </p>
        )}
        <p
          className={cn(
            "mt-1 truncate text-[1.75rem] tabular-nums leading-tight",
            OV.cardMuted,
          )}
        >
          {lot.stats}
        </p>
        <p className="mt-8 flex items-baseline gap-4">
          <span className={cn("text-[1.75rem] leading-none", OV.cardMuted)}>
            Base price
          </span>
          <span className="text-[2.75rem] font-semibold tabular-nums leading-none">
            {lot.base}
          </span>
        </p>
        {lot.reoffer && (
          <p className={cn("mt-2 text-[1.5rem] leading-tight", OV.cardMuted)}>
            Back after going unsold
          </p>
        )}
      </div>
    </div>
  );
}

/** The lot's clock, in plain figures; nothing when no clock is running. */
function Clock({
  deadline,
  offsetMs,
}: {
  deadline: string | null;
  offsetMs: number;
}) {
  const seconds = useCountdown(deadline, offsetMs);
  if (seconds === null) return null;
  return (
    <p className="shrink-0 text-right">
      <span
        className={cn(
          "block text-[1.375rem] font-medium leading-tight",
          OV.panelMuted,
        )}
      >
        Time left
      </span>
      <span
        role="timer"
        className="block text-[3.5rem] font-bold tabular-nums leading-none"
      >
        {clockText(seconds)}
      </span>
    </p>
  );
}

function StandingBid({ lot, dense }: { lot: LotView; dense: boolean }) {
  const look = useLook();
  if (lot.bid === null) {
    return (
      <>
        <p className="mt-3 text-[4.5rem] font-semibold leading-none">
          No bid yet
        </p>
        <p
          className={cn(
            "mt-4 text-[2rem] tabular-nums leading-tight",
            OV.panelMuted,
          )}
        >
          Bidding starts at {lot.base}
        </p>
      </>
    );
  }
  return (
    <>
      <p
        className="mt-2 overflow-hidden whitespace-nowrap font-bold leading-none"
        style={{
          fontSize: rem(fitFontPx(lot.bid, BID_LINE_PX, dense ? 112 : 136)),
        }}
      >
        <AnimatedNumber
          value={lot.bid}
          variant={look === "broadcast" ? "flip" : "roll"}
        />
      </p>
      {lot.leader && (
        <div className="mt-6 flex items-center gap-5">
          <TeamCrest
            team={lot.leader}
            className="h-20 w-20 p-2"
            textClassName="text-[2rem]"
          />
          <p className="min-w-0 truncate text-[2.5rem] font-semibold leading-tight">
            {lot.leader.name}
          </p>
        </div>
      )}
      {!dense && (
        <p
          className={cn(
            "mt-3 text-[1.75rem] tabular-nums leading-tight",
            OV.panelMuted,
          )}
        >
          Next bid {lot.next}
        </p>
      )}
    </>
  );
}

function RecentBids({ lot, dense }: { lot: LotView; dense: boolean }) {
  const bids = lot.recent.slice(0, dense ? 2 : lot.recent.length);
  if (bids.length === 0) return null;
  return (
    <div className="mt-auto min-h-0 overflow-hidden pt-5">
      <p
        className={cn(
          "text-[1.375rem] font-medium leading-tight",
          OV.panelMuted,
        )}
      >
        Last bids
      </p>
      <ol className="mt-1">
        {bids.map((bid) => (
          <li
            key={bid.key}
            className={cn(
              "flex items-baseline justify-between gap-6 border-t py-1.5 text-[1.75rem] leading-tight",
              OV.line,
            )}
          >
            <span className="min-w-0 truncate font-semibold">{bid.code}</span>
            <span className="shrink-0 tabular-nums">{bid.amount}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function LotCard({
  lot,
  title,
  clockOffsetMs,
  dense = false,
}: {
  lot: LotView;
  /** The auction's name, in the card's header. */
  title: string;
  /** The server's clock minus this device's (ms). */
  clockOffsetMs: number;
  /** Less room (two rows of teams under it): fewer lines. */
  dense?: boolean;
}) {
  return (
    <section
      aria-label="On the block"
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg",
        OV.shadow,
      )}
    >
      <header
        className={cn(
          "flex h-[4.5rem] shrink-0 items-center justify-between gap-8 border-b px-10",
          OV.bar,
          OV.cardLine,
        )}
      >
        <p className="min-w-0 truncate text-[1.75rem] font-medium leading-tight">
          {title}
        </p>
        <p
          className={cn(
            "shrink-0 text-[1.75rem] font-medium tabular-nums leading-tight",
            OV.barMuted,
          )}
        >
          Lot {lot.seq}
        </p>
      </header>
      <div className="flex min-h-0 flex-1">
        <PlayerSide lot={lot} dense={dense} />
        <div
          className={cn(
            "flex w-[41rem] shrink-0 flex-col overflow-hidden px-10 py-8",
            OV.panel,
          )}
        >
          <div className="flex items-start justify-between gap-6">
            <p
              className={cn(
                "text-[1.75rem] font-medium leading-tight",
                OV.panelMuted,
              )}
            >
              Current bid
            </p>
            <Clock deadline={lot.deadline} offsetMs={clockOffsetMs} />
          </div>
          <StandingBid lot={lot} dense={dense} />
          <RecentBids lot={lot} dense={dense} />
        </div>
      </div>
    </section>
  );
}
