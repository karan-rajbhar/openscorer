"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Chip, LiveChip } from "~/components/ds/chip";
import { Disclosure } from "~/components/ds/disclosure";
import { ownedTeamIds } from "~/lib/auction/engine";
import { shortRefusal } from "~/lib/auction/errors";
import { formatAmount } from "~/lib/auction/format";
import { bidRefusal, nextBidOf, standingOf } from "~/lib/auction/rules";
import { startingPrice, summarise } from "~/lib/auction/summary";
import type {
  AuctionAction,
  AuctionData,
  AuctionDoc,
  LiveDoc,
  LiveLot,
} from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { useSignInHref } from "~/lib/sign-in";
import { cn } from "~/lib/utils";
import { CustomBidDialog } from "./custom-bid-dialog";
import { LotCard, outcomeText, PlayerRow, Squads, TeamPurses } from "./parts";
import {
  useAuction,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
} from "./use-auction";

/**
 * The auction as everyone follows it on their phone: the player on the
 * block, the bid, every team's purse and squad, who is still to come. A
 * team's owner, signed in, also gets a Bid button for their team where
 * the rules let owners bid.
 */

type Send = (action: AuctionAction) => Promise<boolean>;

/** An owner's own bid: one button at the next step, or another amount. */
function OwnerBid({
  lot,
  auction,
  live,
  mine,
  closed,
  send,
  busy,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  mine: string[];
  /** The clock has run out for this player. */
  closed: boolean;
  send: Send;
  busy: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const { rules } = auction;
  const amount = nextBidOf(rules, lot);
  const teams = auction.teams.filter((team) => mine.includes(team.id));
  const paused = live.status !== "live";
  const bid = (team_id: string, value: number) =>
    send({ type: "bid", team_id, amount: value });

  return (
    <section aria-label="Your bid" className={cn(cardSurface, "space-y-3 p-4")}>
      {teams.map((team) => {
        const total = live.teams.find((t) => t.id === team.id);
        if (!total) return null;
        const standing = standingOf(rules, total);
        const refusal = bidRefusal(rules, lot, total, amount);
        const holds = lot.team_id === team.id;
        return (
          <div key={team.id} className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {team.name}: {formatAmount(standing.left, rules)} left, may bid up
              to {formatAmount(standing.max_bid, rules)}
            </p>
            <Button
              size="lg"
              className="w-full"
              disabled={refusal !== null || closed || paused || busy}
              loading={busy}
              onClick={() => void bid(team.id, amount)}
            >
              {holds
                ? "You hold the bid"
                : refusal
                  ? shortRefusal(refusal)
                  : `Bid ${formatAmount(amount, rules)}`}
            </Button>
          </div>
        );
      })}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {paused
            ? "The auction is paused."
            : closed
              ? "The clock ran out for this player."
              : "A bid cannot be taken back once it is in."}
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={closed || paused || busy}
          onClick={() => setCustom(true)}
        >
          Another amount
        </Button>
      </div>
      {custom && (
        <CustomBidDialog
          open
          onOpenChange={setCustom}
          lot={lot}
          rules={rules}
          teams={teams}
          totals={live.teams}
          onBid={bid}
        />
      )}
    </section>
  );
}

function StatusLine({
  auction,
  live,
  counts,
}: {
  auction: AuctionDoc;
  live: LiveDoc | null;
  counts: string;
}) {
  const status = live?.status ?? auction.status;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "live" && <LiveChip label="Auction live" />}
      {status === "paused" && <Chip tone="warning">Paused</Chip>}
      {status === "finished" && <Chip>Finished</Chip>}
      {status === "setup" && <Chip tone="primary">Not started</Chip>}
      <span className="text-sm text-muted-foreground">{counts}</span>
    </div>
  );
}

export function AuctionBoard({
  tournamentId,
  initial,
  serverNow,
}: {
  tournamentId: string;
  initial: AuctionData;
  /** The server's clock when the page was rendered. */
  serverNow: number;
}) {
  const snap = useAuction(tournamentId, initial);
  const { auction, pool, results, live } = snap;
  const { user, loading } = useAuth();
  const signIn = useSignInHref();
  const { send, busy } = useAuctionCommands(tournamentId, live);
  const [offset] = useState(() => serverNow - Date.now());
  const seconds = useCountdown(live?.lot?.deadline, offset);
  const mine = useMemo(
    () => (auction ? ownedTeamIds(auction, user?.id) : []),
    [auction, user?.id],
  );
  const mayBid = mine.length > 0 && auction?.rules.owner_bidding === true;
  useAutoClose(auction, live, seconds, send, mayBid);
  const summary = useMemo(
    () => (auction ? summarise(auction, pool, results, live) : null),
    [auction, pool, results, live],
  );

  if (!auction || !summary) {
    return (
      <p
        className={cn(
          cardSurface,
          "p-5 text-center text-sm text-muted-foreground",
        )}
      >
        This tournament has no auction.
      </p>
    );
  }
  const { rules } = auction;
  const lot = live?.lot ?? null;
  const started = !!live && auction.status !== "setup";

  return (
    <div className="space-y-4">
      <StatusLine
        auction={auction}
        live={live}
        counts={`${summary.sold} placed · ${summary.unsold.length} unsold · ${summary.waiting.length} to come`}
      />
      {snap.status === "error" && (
        <p
          role="status"
          className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning"
        >
          Reconnecting to the auction. What you see may be a moment old.
        </p>
      )}

      {!started && (
        <p className={cn(cardSurface, "p-5 text-sm text-muted-foreground")}>
          The auction has not started. {auction.teams.length} teams will have{" "}
          {formatAmount(rules.purse, rules)} each for squads of{" "}
          {rules.min_squad} to {rules.max_squad} players.
        </p>
      )}

      {live && lot && (
        <>
          <LotCard
            lot={lot}
            player={summary.on_block}
            rules={rules}
            teams={auction.teams}
            seconds={seconds}
            paused={live.status === "paused"}
          />
          {mayBid && (
            <OwnerBid
              lot={lot}
              auction={auction}
              live={live}
              mine={mine}
              closed={seconds === 0}
              send={send}
              busy={busy !== null}
            />
          )}
        </>
      )}

      {live && !lot && live.last && (
        <p
          className={cn(cardSurface, "p-4 text-sm font-medium text-foreground")}
          aria-live="polite"
        >
          {outcomeText(live.last, auction.teams, rules)}
        </p>
      )}

      {started && rules.owner_bidding && !mayBid && !loading && (
        <p className="text-sm text-muted-foreground">
          {mine.length > 0 ? null : user ? (
            "Team owners named by the organiser can bid from this page."
          ) : (
            <>
              Team owners:{" "}
              <Link
                href={signIn}
                className="font-medium text-primary underline"
              >
                sign in
              </Link>{" "}
              to bid for your team.
            </>
          )}
        </p>
      )}
      {started && !rules.owner_bidding && mine.length > 0 && (
        <p className="text-sm text-muted-foreground">
          The auctioneer takes the bids in this auction: call yours out.
        </p>
      )}

      <section aria-labelledby="teams-heading" className="space-y-2">
        <h2
          id="teams-heading"
          className="text-base font-semibold text-foreground"
        >
          Teams
        </h2>
        <TeamPurses
          summary={summary}
          rules={rules}
          leaderId={lot?.team_id ?? null}
          mine={mine}
        />
      </section>

      {summary.sold > 0 && (
        <section aria-labelledby="squads-heading" className="space-y-2">
          <h2
            id="squads-heading"
            className="text-base font-semibold text-foreground"
          >
            Squads
          </h2>
          <Squads summary={summary} rules={rules} />
        </section>
      )}

      {summary.waiting.length > 0 && (
        <Disclosure
          title="Still to come"
          aside={`${summary.waiting.length} ${summary.waiting.length === 1 ? "player" : "players"}`}
        >
          <ul className="divide-y divide-border [contain-intrinsic-size:auto_600px] [content-visibility:auto]">
            {summary.waiting.map((player) => (
              <PlayerRow
                key={player.id}
                player={player}
                rules={rules}
                trailing={
                  <span className="shrink-0 font-score text-sm tabular-nums text-muted-foreground">
                    {formatAmount(startingPrice(rules, player), rules, {
                      compact: true,
                    })}
                  </span>
                }
              />
            ))}
          </ul>
        </Disclosure>
      )}

      {summary.unsold.length > 0 && (
        <Disclosure
          title="Unsold"
          aside={`${summary.unsold.length} ${summary.unsold.length === 1 ? "player" : "players"}`}
        >
          <ul className="divide-y divide-border">
            {summary.unsold.map(({ player, entry }) => (
              <PlayerRow
                key={player.id}
                player={player}
                rules={rules}
                note={
                  entry.rounds === 1
                    ? "Came up once"
                    : `Came up ${entry.rounds} times`
                }
              />
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}
