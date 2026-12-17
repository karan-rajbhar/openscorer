"use client";

/**
 * The outcome of a lot, with the screen to itself: "Sold to <team> for
 * <amount>" with the player and the team's crest, or "<name> goes
 * unsold". Quiet on plain packages (a card sliding up), a wipe and caps
 * on broadcast ones. `useSoldCue` decides when it is on air.
 */

import type {
  AuctionDoc,
  AuctionTeam,
  LiveLast,
  PoolDoc,
} from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { MOTION } from "../packages/motion";
import { AvatarSlot } from "../packages/shared/slots";
import { TeamCrest, useHeading, useLook, usePresence } from "./kit";
import { nameFontPx, rem, soldLine } from "./view-model";

const PLAIN_MOTION = {
  enter: MOTION.slideUp(450),
  exit: MOTION.fadeOut(250),
};
const BROADCAST_MOTION = {
  enter: MOTION.wipeIn(500),
  exit: MOTION.wipeOut(350),
};

/** The buying team's crest, beside the sale that names it. */
function BuyerPanel({ team }: { team: AuctionTeam }) {
  return (
    <div
      className={cn(
        "flex w-[22rem] shrink-0 items-center justify-center px-8",
        OV.panel,
      )}
    >
      <TeamCrest
        team={team}
        className="h-52 w-52 p-4"
        textClassName="text-[4.5rem]"
      />
    </div>
  );
}

function OutcomeWords({
  last,
  line,
}: {
  last: LiveLast;
  /** "Sold to <team> for <amount>"; null: the player went unsold. */
  line: string | null;
}) {
  const heading = useHeading();
  if (line === null) {
    return (
      // Sized by the name and held to three lines, as the sold name is.
      <h2
        className={cn(
          "line-clamp-3 text-balance break-words leading-tight",
          heading,
        )}
        style={{ fontSize: rem(Math.min(72, nameFontPx(last.name))) }}
      >
        {last.name} goes unsold
      </h2>
    );
  }
  return (
    <>
      <h2
        className={cn(
          "line-clamp-2 text-balance break-words leading-[1.04]",
          heading,
        )}
        style={{ fontSize: rem(nameFontPx(last.name)) }}
      >
        {last.name}
      </h2>
      <p className="text-balance text-[3.25rem] font-semibold tabular-nums leading-tight">
        {line}
      </p>
    </>
  );
}

function SoldCard({
  last,
  auction,
  pool,
}: {
  last: LiveLast;
  auction: AuctionDoc;
  pool: PoolDoc | null;
}) {
  const sold = last.outcome === "sold";
  const team = auction.teams.find((t) => t.id === last.team_id);
  const player = pool?.players.find((p) => p.id === last.player_id);
  return (
    <section
      role="status"
      aria-live="polite"
      data-outcome={last.outcome}
      className={cn(
        "flex w-full max-w-[96rem] overflow-hidden rounded-lg",
        OV.bar,
        OV.shadow,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "w-4 shrink-0",
          sold
            ? "bg-[color:var(--ov-accent)]"
            : "bg-[color:var(--ov-bar-muted)]",
        )}
      />
      <AvatarSlot
        url={player?.avatar_url}
        name={last.name}
        className={cn(
          "m-10 flex h-[20rem] w-[16rem] shrink-0 items-center justify-center overflow-hidden rounded-lg",
          OV.panel,
        )}
        imgClassName="h-full w-full object-cover"
        textClassName="text-[6.5rem] font-semibold leading-none"
      />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-4 py-10 pr-10">
        <OutcomeWords
          last={last}
          line={sold ? soldLine(last, team?.name ?? null, auction.rules) : null}
        />
      </div>
      {sold && team && <BuyerPanel team={team} />}
    </section>
  );
}

export function SoldLayer({
  cue,
  auction,
  pool,
}: {
  /** The outcome on air; null takes it off (after its exit has played). */
  cue: LiveLast | null;
  auction: AuctionDoc;
  pool: PoolDoc | null;
}) {
  const look = useLook();
  const { ref, shown } = usePresence(
    cue,
    look === "broadcast" ? BROADCAST_MOTION : PLAIN_MOTION,
  );
  if (!shown) return null;
  return (
    <div
      ref={ref}
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center px-24"
    >
      <SoldCard last={shown} auction={auction} pool={pool} />
    </div>
  );
}
