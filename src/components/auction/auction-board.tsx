"use client";

import { Gavel, WifiOff } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { Alert, AlertDescription } from "~/components/ui/alert";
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
import { asideFigure, wrapLabel } from "./classes";
import { CustomBidDialog } from "./custom-bid-dialog";
import {
  AuctionStatusLine,
  LotCard,
  PlayerRow,
  Squads,
  TeamPurses,
  outcomeText,
} from "./parts";
import {
  useAuction,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
  type Send,
} from "./use-auction";

/**
 * The auction as everyone follows it on their phone: the player on the
 * block, the bid, every team's purse and squad, who is still to come. A
 * team's owner, signed in, also gets a Bid button for their team where
 * the rules let owners bid.
 */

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
    <section
      aria-label="Your bid"
      className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}
    >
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
              className={cn("w-full", wrapLabel.lg)}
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
  const snap = useAuction(tournamentId, initial, { serverNow });
  const { auction, pool, results, live } = snap;
  const { user, loading } = useAuth();
  const signIn = useSignInHref();
  const { send, busy } = useAuctionCommands(tournamentId, live, snap.refresh);
  const seconds = useCountdown(live?.lot?.deadline, snap.offset);
  // An owner's phone closes the lot only when the auctioneer's has not:
  // a few seconds later, each at a slightly different moment.
  const [closeDelay] = useState(
    () => 2_500 + Math.round(Math.random() * 1_500),
  );
  const mine = useMemo(
    () => (auction ? ownedTeamIds(auction, user?.id) : []),
    [auction, user?.id],
  );
  const mayBid = mine.length > 0 && auction?.rules.owner_bidding === true;
  useAutoClose(auction, live, seconds, send, mayBid, closeDelay);
  const summary = useMemo(
    () => (auction ? summarise(auction, pool, results, live) : null),
    [auction, pool, results, live],
  );

  if (!auction || !summary) {
    return (
      <EmptyState
        icon={Gavel}
        title="This tournament has no auction"
        description="When its organisers set one up, the bidding, the purses and the squads show here."
      />
    );
  }
  const { rules } = auction;
  const lot = live?.lot ?? null;
  const started = !!live && auction.status !== "setup";

  return (
    <div className="space-y-4">
      <AuctionStatusLine
        status={live?.status ?? auction.status}
        summary={summary}
      />
      {snap.status === "error" && (
        <Alert role="status" className="rounded-xl">
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            Reconnecting to the auction. What you see may be a moment old.
          </AlertDescription>
        </Alert>
      )}

      {!started && (
        <p
          className={cn(
            cardSurface,
            "p-4 text-sm text-muted-foreground sm:p-5",
          )}
        >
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
          className={cn(
            cardSurface,
            "break-words p-4 text-sm font-medium text-foreground",
          )}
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
          aside={<span className={asideFigure}>{summary.waiting.length}</span>}
        >
          <div
            role="list"
            aria-label="Players still to come"
            className="divide-y divide-border border-t border-border [contain-intrinsic-size:auto_600px] [content-visibility:auto]"
          >
            {summary.waiting.map((player) => (
              <PlayerRow
                key={player.id}
                player={player}
                rules={rules}
                trailing={
                  <span className="font-score text-sm font-semibold tabular-nums text-foreground">
                    {formatAmount(startingPrice(rules, player), rules, {
                      compact: true,
                    })}
                  </span>
                }
              />
            ))}
          </div>
        </Disclosure>
      )}

      {summary.unsold.length > 0 && (
        <Disclosure
          title="Unsold"
          aside={<span className={asideFigure}>{summary.unsold.length}</span>}
        >
          <div
            role="list"
            aria-label="Unsold players"
            className="divide-y divide-border border-t border-border"
          >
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
          </div>
        </Disclosure>
      )}
    </div>
  );
}
