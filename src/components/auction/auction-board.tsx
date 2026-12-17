"use client";

import { Gavel, WifiOff } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { figCell, figHead, figTable } from "~/components/ds/fig-table";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { ownedTeamIds } from "~/lib/auction/engine";
import { shortRefusal } from "~/lib/auction/errors";
import { formatAmount } from "~/lib/auction/format";
import {
  bidRefusal,
  nextBidOf,
  rivalsAfter,
  standingAfter,
  standingOf,
  type Standing,
} from "~/lib/auction/rules";
import {
  categoryOf,
  squadMix,
  startingPrice,
  summarise,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type {
  AuctionAction,
  AuctionData,
  AuctionDoc,
  AuctionRules,
  AuctionTeam,
  LiveDoc,
  LiveLot,
  LiveTeam,
} from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { useSignInHref } from "~/lib/sign-in";
import { cn } from "~/lib/utils";
import { asideFigure, wrapLabel } from "./classes";
import { CustomBidDialog } from "./custom-bid-dialog";
import {
  AuctionStatusLine,
  LotCard,
  PlayerFiguresFold,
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

/** "6 of 15": the players a team has, of the most it may have. */
function squadText(count: number, rules: AuctionRules): string {
  return `${count} of ${rules.max_squad}`;
}

/**
 * Where a team stands now and where it would stand with this player, row
 * by row: what is left, the squad, who is still needed and the most it
 * could bid next. A figure table (`/design`): words on the left, the
 * figures right-aligned.
 */
function StandingTable({
  rules,
  now,
  after,
  price,
  category,
}: {
  rules: AuctionRules;
  now: Standing;
  /** Null: the team cannot take this player, so there is no "after". */
  after: Standing | null;
  price: number;
  /** The player's category, when it limits how many a team may hold. */
  category: { name: string; held: number; limit: number } | null;
}) {
  const amount = (value: number) => formatAmount(value, rules);
  const rows: Array<[string, string, string]> = [
    ["Left to spend", amount(now.left), after ? amount(after.left) : ""],
    [
      "Squad",
      squadText(now.count, rules),
      after ? squadText(after.count, rules) : "",
    ],
    [
      "Still needed",
      now.needed === 0 ? "None" : String(now.needed),
      after ? (after.needed === 0 ? "None" : String(after.needed)) : "",
    ],
    [
      "Most you can bid",
      now.slots === 0 ? "Squad full" : amount(now.max_bid),
      after ? (after.slots === 0 ? "Squad full" : amount(after.max_bid)) : "",
    ],
  ];
  if (category) {
    rows.push([
      category.name,
      `${category.held} of ${category.limit}`,
      after ? `${category.held + 1} of ${category.limit}` : "",
    ]);
  }
  return (
    <table className={figTable}>
      {after && (
        <caption className="px-4 pb-2 text-left text-xs text-muted-foreground">
          If you win this player at{" "}
          <span className="whitespace-nowrap font-score tabular-nums text-foreground">
            {amount(price)}
          </span>
        </caption>
      )}
      <thead>
        <tr className="border-y border-border">
          <th scope="col" className={figHead}>
            <span className="sr-only">Your team</span>
          </th>
          <th scope="col" className={figHead}>
            Now
          </th>
          {after && (
            <th scope="col" className={figHead}>
              If you win
            </th>
          )}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map(([label, before, then]) => (
          <tr key={label}>
            <th
              scope="row"
              className={cn(
                figCell,
                "font-sans text-sm font-normal text-muted-foreground",
              )}
            >
              {label}
            </th>
            <td className={cn(figCell, "text-foreground")}>{before}</td>
            {after && (
              <td className={cn(figCell, "font-semibold text-foreground")}>
                {then}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Who could still go past this price, and how far the deepest pocket goes. */
function rivalsText(
  rules: AuctionRules,
  lot: LiveLot,
  totals: readonly LiveTeam[],
  mine: string[],
  teams: readonly AuctionTeam[],
  price: number,
): string {
  const rivals = rivalsAfter(rules, lot, totals, mine, price);
  const [top] = rivals;
  if (!top)
    return "No other team could bid more: at this price they are yours.";
  const name = teams.find((t) => t.id === top.id)?.name ?? "a team";
  const others =
    rivals.length === 1 ? "1 other team" : `${rivals.length} other teams`;
  return `${others} could still bid more. The most any of them may bid is ${formatAmount(top.max_bid, rules)} (${name}).`;
}

/** One of the owner's teams: where it stands, what a win leaves, its Bid. */
function TeamBid({
  team,
  total,
  lot,
  rules,
  live,
  mine,
  teams,
  squad,
  disabled,
  busy,
  onBid,
}: {
  team: AuctionTeam;
  total: LiveTeam;
  lot: LiveLot;
  rules: AuctionRules;
  live: LiveDoc;
  mine: string[];
  teams: readonly AuctionTeam[];
  /** The team's players so far, for the make-up of its squad. */
  squad: AuctionSummary["teams"][number]["players"];
  disabled: boolean;
  busy: boolean;
  onBid: (teamId: string, amount: number) => void;
}) {
  const amount = nextBidOf(rules, lot);
  const refusal = bidRefusal(rules, lot, total, amount);
  const holds = lot.team_id === team.id;
  // Holding the bid, the price that matters is the one standing.
  const price = holds && lot.amount !== null ? lot.amount : amount;
  const canHold = holds || refusal === null;
  const now = standingOf(rules, total);
  const limit = categoryOf(rules, lot.category_id);
  const mix = squadMix(squad);
  return (
    <div className="border-border [&+&]:border-t">
      {/* The figure table's own padding (16 px) on every row of the card,
          so the words and the figures line up. */}
      <div className="flex items-center gap-3 p-4 pb-3">
        <TeamCrest
          name={team.name}
          shortName={team.short_name}
          logoUrl={team.logo_url}
          size="sm"
        />
        <h3 className="min-w-0 flex-1 break-words text-base font-semibold text-foreground">
          {team.name}
        </h3>
      </div>
      <StandingTable
        rules={rules}
        now={now}
        after={canHold ? standingAfter(rules, total, price) : null}
        price={price}
        category={
          limit && limit.max_per_team !== null
            ? {
                name: limit.name,
                held: total.cats[limit.id] ?? 0,
                limit: limit.max_per_team,
              }
            : null
        }
      />
      <div className="space-y-3 p-4">
        <Button
          size="lg"
          className={cn("w-full", wrapLabel.lg)}
          disabled={refusal !== null || disabled}
          loading={busy}
          onClick={() => onBid(team.id, amount)}
        >
          {holds
            ? "You hold the bid"
            : refusal
              ? shortRefusal(refusal)
              : `Bid ${formatAmount(amount, rules)}`}
        </Button>
        {canHold && (
          <p className="text-sm text-muted-foreground">
            {rivalsText(rules, lot, live.teams, mine, teams, price)}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {mix ? `Your squad so far: ${mix}.` : "Nobody in your squad yet."}
        </p>
      </div>
    </div>
  );
}

/**
 * An owner's own bid, for each team they run: where the team stands and
 * where a win at this price would leave it, who else could still bid, one
 * button at the next step, or another amount.
 */
function OwnerBid({
  lot,
  auction,
  live,
  summary,
  mine,
  closed,
  send,
  busy,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  mine: string[];
  /** The clock has run out for this player. */
  closed: boolean;
  send: Send;
  busy: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const { rules } = auction;
  const teams = auction.teams.filter((team) => mine.includes(team.id));
  const paused = live.status !== "live";
  const bid = (team_id: string, value: number) =>
    send({ type: "bid", team_id, amount: value });

  return (
    <section
      aria-label="Your bid"
      className={cn(cardSurface, "overflow-hidden")}
    >
      {teams.map((team) => {
        const total = live.teams.find((t) => t.id === team.id);
        if (!total) return null;
        return (
          <TeamBid
            key={team.id}
            team={team}
            total={total}
            lot={lot}
            rules={rules}
            live={live}
            mine={mine}
            teams={auction.teams}
            squad={
              summary.teams.find((t) => t.team.id === team.id)?.players ?? []
            }
            disabled={closed || paused || busy}
            busy={busy}
            onBid={(teamId, amount) => void bid(teamId, amount)}
          />
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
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
            totals={live.teams}
            seconds={seconds}
            paused={live.status === "paused"}
          />
          {/* What they have done, before anyone bids on them. */}
          <PlayerFiguresFold player={summary.on_block} />
          {mayBid && (
            <OwnerBid
              lot={lot}
              auction={auction}
              live={live}
              summary={summary}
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
