"use client";

/**
 * The outcome of a lot, with the screen to itself: "Sold to <team> for
 * <amount>" with the player and the team's crest, or "<name> goes
 * unsold". Quiet on plain packages (a card sliding up), a wipe and caps
 * on broadcast ones. `useSoldCue` decides when it is on air.
 */

import { formatAmount } from "~/lib/auction/format";
import { standingOf } from "~/lib/auction/rules";
import type {
  AuctionDoc,
  AuctionTeam,
  LiveLast,
  LiveTeam,
  PoolDoc,
} from "~/lib/auction/types";
import { useLoadedPhoto } from "~/components/auction/use-photos";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { MOTION } from "../packages/motion";
import { AvatarSlot } from "../packages/shared/slots";
import { TeamCrest, useHeading, useLook, usePresence } from "./kit";
import { readableTextOn } from "../overlay-themes";
import { nameFontPx, rem, soldLine, teamColourOf } from "./view-model";

const PLAIN_MOTION = {
  enter: MOTION.slideUp(450),
  exit: MOTION.fadeOut(250),
};
const BROADCAST_MOTION = {
  enter: MOTION.wipeIn(500),
  exit: MOTION.wipeOut(350),
};

/** The buying team's crest on the team's own colour, beside the sale. */
function BuyerPanel({ team }: { team: AuctionTeam }) {
  const colour = teamColourOf(team);
  return (
    <div
      className={cn(
        "flex w-[22rem] shrink-0 items-center justify-center px-8",
        !colour && OV.panel,
      )}
      style={colour ? { background: colour } : undefined}
    >
      <TeamCrest
        team={team}
        className="h-52 w-52 p-4"
        textClassName="text-[4.5rem]"
      />
    </div>
  );
}

/**
 * "SOLD" or "UNSOLD", stamped above the name: the word the room is
 * waiting for, read from the back. A sale takes the buying team's colour.
 */
function Stamp({ sold, team }: { sold: boolean; team: AuctionTeam | null }) {
  const colour = sold ? teamColourOf(team) : null;
  return (
    <p
      className={cn(
        "inline-block self-start rounded-md px-5 py-1.5 text-[2.75rem] font-bold uppercase leading-none tracking-wider",
        sold
          ? !colour && OV.accent
          : "bg-[color:var(--ov-bar-muted)] text-[color:var(--ov-bar)]",
      )}
      style={
        colour
          ? { background: colour, color: readableTextOn(colour) }
          : undefined
      }
    >
      {sold ? "Sold" : "Unsold"}
    </p>
  );
}

function OutcomeWords({
  last,
  line,
  after,
}: {
  last: LiveLast;
  /** "Sold to <team> for <amount>"; null: the player went unsold. */
  line: string | null;
  /** Where the buying team stands now: "₹2,000 left · 10 of 15 players". */
  after: string | null;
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
      {after && (
        <p
          className={cn(
            "truncate text-[2rem] tabular-nums leading-tight",
            OV.barMuted,
          )}
        >
          {after}
        </p>
      )}
    </>
  );
}

function SoldCard({
  last,
  auction,
  pool,
  teams,
}: {
  last: LiveLast;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  teams: readonly LiveTeam[];
}) {
  const sold = last.outcome === "sold";
  const team = auction.teams.find((t) => t.id === last.team_id);
  const player = pool?.players.find((p) => p.id === last.player_id);
  const photo = useLoadedPhoto(player?.avatar_url);
  // The buying team's purse and squad with this player in it.
  const total = teams.find((t) => t.id === last.team_id);
  const standing = sold && total ? standingOf(auction.rules, total) : null;
  const after =
    standing && team
      ? `${team.name} now: ${formatAmount(standing.left, auction.rules)} left · ${standing.count} of ${auction.rules.max_squad} players`
      : null;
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
        url={photo}
        name={last.name}
        className={cn(
          "m-10 flex h-[20rem] w-[16rem] shrink-0 items-center justify-center overflow-hidden rounded-lg",
          OV.panel,
        )}
        imgClassName="h-full w-full object-cover"
        textClassName="text-[6.5rem] font-semibold leading-none"
      />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-4 py-10 pr-10">
        <Stamp sold={sold} team={team ?? null} />
        <OutcomeWords
          last={last}
          line={sold ? soldLine(last, team?.name ?? null, auction.rules) : null}
          after={after}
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
  teams = [],
}: {
  /** The outcome on air; null takes it off (after its exit has played). */
  cue: LiveLast | null;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  /** Each team's totals, the sale counted (`live.teams`). */
  teams?: readonly LiveTeam[];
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
      <SoldCard last={shown} auction={auction} pool={pool} teams={teams} />
    </div>
  );
}
