"use client";

/**
 * The player on the block: who they are on the left (photo or initials,
 * role, base price) over their batting, bowling and fielding figures, a
 * line each, the bidding on the right (the standing bid and who holds it,
 * the next bid, what a sale now would leave that team, the clock, the last
 * few bids). Read from the back of a hall: figures large, each thing once.
 */

import { useCountdown } from "~/components/auction/use-auction";
import { useLoadedPhoto } from "~/components/auction/use-photos";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { AnimatedNumber } from "../packages/motion";
import { AvatarSlot } from "../packages/shared/slots";
import { TeamCrest, useHeading, useLook } from "./kit";
import {
  clockText,
  fitFontPx,
  nameFontPx,
  RECENT_BIDS_SHOWN,
  rem,
  SHEET_ROWS,
  sheetFontPx,
  teamColourOf,
  type LotView,
  type StatGroup,
} from "./view-model";

/** Width of the bid figure's line inside the bidding panel (px). */
const BID_LINE_PX = 576;

/**
 * One discipline of the player's figures on a line: its name, then each
 * figure large over its label. The columns line up from one discipline to
 * the next.
 */
function StatLine({ group, dense }: { group: StatGroup; dense: boolean }) {
  const px = sheetFontPx(group, dense);
  return (
    <section
      aria-label={group.title}
      className={cn(
        "flex min-h-0 flex-1 items-center gap-4 border-t",
        OV.cardLine,
      )}
    >
      <h3 className="w-[7.5rem] shrink-0 text-[1.75rem] font-semibold leading-tight">
        {group.title}
      </h3>
      {group.rows.length > 0 ? (
        <dl
          className="grid min-w-0 flex-1 gap-x-2"
          style={{
            gridTemplateColumns: `repeat(${SHEET_ROWS}, minmax(0, 1fr))`,
          }}
        >
          {group.rows.map(([label, value]) => (
            // The label comes first for whoever listens; the eye gets the
            // figure on top.
            <div key={label} className="flex min-w-0 flex-col-reverse">
              <dt
                className={cn(
                  "truncate leading-tight",
                  dense ? "text-[1.125rem]" : "text-[1.375rem]",
                  OV.cardMuted,
                )}
              >
                {label}
              </dt>
              <dd
                className="whitespace-nowrap font-semibold tabular-nums leading-[1.1]"
                style={{ fontSize: rem(px) }}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={cn("text-[1.625rem] leading-tight", OV.cardMuted)}>
          {group.empty}
        </p>
      )}
    </section>
  );
}

function PlayerSide({ lot, dense }: { lot: LotView; dense: boolean }) {
  const heading = useHeading();
  const photo = useLoadedPhoto(lot.player?.avatar_url);
  const about = [lot.role, lot.detail].filter(Boolean).join(" · ");
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-6 overflow-hidden px-10 pb-4 pt-8",
        OV.card,
      )}
    >
      {/* Who they are: the photo, the name, how they play, the price. */}
      <div className="flex shrink-0 items-center gap-8">
        <AvatarSlot
          url={photo}
          name={lot.name}
          className={cn(
            "flex shrink-0 items-center justify-center overflow-hidden rounded-lg",
            OV.panel,
            dense ? "h-[11rem] w-[9rem]" : "h-[17rem] w-[14rem]",
          )}
          imgClassName="h-full w-full object-cover"
          textClassName={cn(
            "font-semibold leading-none",
            dense ? "text-[4rem]" : "text-[5.5rem]",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-4">
            {lot.category && (
              <p
                className={cn(
                  "min-w-0 truncate rounded-md px-3.5 py-1 text-[1.5rem] font-medium leading-tight",
                  OV.accent,
                )}
              >
                {lot.category}
              </p>
            )}
            {lot.matches !== null && lot.matches > 0 && (
              <p
                className={cn(
                  "shrink-0 text-[1.5rem] tabular-nums leading-tight",
                  OV.cardMuted,
                )}
              >
                {lot.matches} {lot.matches === 1 ? "match" : "matches"}
              </p>
            )}
          </div>
          <h2
            className={cn(
              // Room under the last line: a clamped "g" or "y" loses its
              // tail without it.
              "mt-2 line-clamp-2 text-balance break-words pb-[0.12em] leading-[1.06]",
              heading,
            )}
            style={{ fontSize: rem(Math.min(84, nameFontPx(lot.name))) }}
          >
            {lot.name}
          </h2>
          {about && (
            <p className="mt-2 truncate text-[2rem] font-medium leading-tight">
              {about}
            </p>
          )}
          <p className="mt-4 flex items-baseline gap-4">
            {/* Before the first bid it is the large figure on the right. */}
            {lot.bid !== null && (
              <>
                <span
                  className={cn("text-[1.5rem] leading-none", OV.cardMuted)}
                >
                  Base price
                </span>
                <span className="text-[2.25rem] font-semibold tabular-nums leading-none">
                  {lot.base}
                </span>
              </>
            )}
            {lot.reoffer && (
              <span
                className={cn("text-[1.375rem] leading-none", OV.cardMuted)}
              >
                Back after going unsold
              </span>
            )}
          </p>
        </div>
      </div>

      {/* What they have done: batting, bowling and fielding, a line each. */}
      {lot.sheet.length > 0 ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {lot.sheet.map((group) => (
            <StatLine key={group.title} group={group} dense={dense} />
          ))}
        </div>
      ) : (
        <p className={cn("text-[1.75rem] leading-tight", OV.cardMuted)}>
          {lot.stats}
        </p>
      )}
    </div>
  );
}

/** The lot's clock, in plain figures; nothing when no clock is running. */
function Clock({
  deadline,
  timer,
  offsetMs,
}: {
  deadline: string | null;
  /** The clock's whole, for the bar that runs down under it. */
  timer: number | null;
  offsetMs: number;
}) {
  const seconds = useCountdown(deadline, offsetMs);
  if (seconds === null) return null;
  const share = timer ? Math.max(0, Math.min(1, seconds / timer)) : null;
  return (
    <div className="w-[9rem] shrink-0 text-right">
      <p
        className={cn(
          "text-[1.375rem] font-medium leading-tight",
          OV.panelMuted,
        )}
      >
        Time left
      </p>
      <p
        role="timer"
        className="text-[3.5rem] font-bold tabular-nums leading-none"
      >
        {clockText(seconds)}
      </p>
      {share !== null && (
        // What is left of the clock, as a bar that runs down to nothing.
        <div
          aria-hidden="true"
          className="mt-3 h-2 overflow-hidden rounded-full bg-[color:var(--ov-line)]"
        >
          <div
            className="ml-auto h-full rounded-full bg-[color:var(--ov-accent)] transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

function StandingBid({ lot, dense }: { lot: LotView; dense: boolean }) {
  const look = useLook();
  if (lot.bid === null) {
    return (
      <>
        <p
          className="mt-2 shrink-0 whitespace-nowrap font-bold tabular-nums leading-none"
          style={{
            fontSize: rem(fitFontPx(lot.base, BID_LINE_PX, dense ? 112 : 136)),
          }}
        >
          {lot.base}
        </p>
        <p className="mt-6 text-[2.75rem] font-semibold leading-tight">
          No bid yet
        </p>
      </>
    );
  }
  return (
    <>
      <p
        className="mt-2 shrink-0 overflow-hidden whitespace-nowrap font-bold leading-none"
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
        <div className="mt-5 flex shrink-0 items-center gap-5">
          <TeamCrest
            team={lot.leader}
            className="h-16 w-16 p-1.5"
            textClassName="text-[1.625rem]"
          />
          <p className="min-w-0 truncate text-[2.5rem] font-semibold leading-tight">
            {lot.leader.name}
          </p>
        </div>
      )}
      {/* What an owner in the room needs next. */}
      <p className="mt-5 flex shrink-0 items-baseline justify-between gap-6 leading-tight">
        <span className={cn("text-[1.75rem]", OV.panelMuted)}>Next bid</span>
        <span className="whitespace-nowrap text-[2.5rem] font-semibold tabular-nums">
          {lot.next}
        </span>
      </p>
      {lot.ifSold && (
        // What the team would have if the hammer fell now.
        <p className="mt-2 shrink-0 truncate text-[1.625rem] tabular-nums leading-tight">
          <span className={OV.panelMuted}>If sold now: </span>
          <span className="font-semibold">{lot.ifSold}</span>
        </p>
      )}
    </>
  );
}

function RecentBids({ lot }: { lot: LotView }) {
  // The clock takes the height of a line.
  const bids = lot.recent.slice(0, RECENT_BIDS_SHOWN - (lot.deadline ? 1 : 0));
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
              "flex items-baseline justify-between gap-6 border-t py-1 text-[1.75rem] leading-tight",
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
  progress,
  clockOffsetMs,
  dense = false,
}: {
  lot: LotView;
  /** The auction's name, in the card's header. */
  title: string;
  /** "34 sold · 12 to come", beside the lot's number. */
  progress?: string;
  /** The server's clock minus this device's (ms). */
  clockOffsetMs: number;
  /** Less room (two rows of teams under it): fewer lines. */
  dense?: boolean;
}) {
  // The bidding panel takes the colour of the team holding the bid.
  const colour = teamColourOf(lot.leader);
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
          {progress ? `${progress} · ` : ""}Lot {lot.seq}
        </p>
      </header>
      <div className="flex min-h-0 flex-1">
        <PlayerSide lot={lot} dense={dense} />
        <div
          className={cn(
            "flex w-[41rem] shrink-0 flex-col overflow-hidden px-10 py-8 transition-shadow duration-500 motion-reduce:transition-none",
            OV.panel,
          )}
          style={
            colour ? { boxShadow: `inset 0 0.75rem 0 ${colour}` } : undefined
          }
        >
          <div className="flex shrink-0 items-start justify-between gap-6">
            <p
              className={cn(
                "text-[1.75rem] font-medium leading-tight",
                OV.panelMuted,
              )}
            >
              {lot.bid === null ? "Base price" : "Current bid"}
            </p>
            <Clock
              deadline={lot.deadline}
              timer={lot.timer}
              offsetMs={clockOffsetMs}
            />
          </div>
          <StandingBid lot={lot} dense={dense} />
          {/* Two rows of teams leave no room for it. */}
          {!dense && <RecentBids lot={lot} />}
        </div>
      </div>
    </section>
  );
}
