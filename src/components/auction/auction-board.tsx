"use client";

import { Gavel } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { SearchField } from "~/components/ds/field";
import { figCell, figHead, figTable } from "~/components/ds/fig-table";
import { AIM_MS, AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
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
  outbidBy,
  squadMix,
  startingPrice,
  summarise,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type {
  AuctionData,
  AuctionDoc,
  AuctionRules,
  AuctionTeam,
  LiveDoc,
  LiveLot,
  LiveTeam,
} from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { triggerHaptic } from "~/lib/haptics";
import { useMediaQuery } from "~/lib/hooks/useMediaQuery";
import { useTaskScreen } from "~/lib/stores/useTaskScreenStore";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { useSignInHref } from "~/lib/sign-in";
import { rowColumns } from "~/components/ds/list";
import { cn } from "~/lib/utils";
import { asideFigure, dockBleed, wrapLabel } from "./classes";
import { CustomBidDialog } from "./custom-bid-dialog";
import { ShareSale } from "./share-sale";
import { ShortlistSection, ShortlistStar } from "./shortlist";
import {
  AuctionStatusLine,
  CommandNote,
  LineNote,
  lineDown,
  LotCard,
  PlayerRow,
  TeamList,
  fingerDown,
  outcomeText,
} from "./parts";
import { useAim, type Aimed } from "./use-aim";
import {
  useAuction,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
  type CommandNotice,
  type Send,
} from "./use-auction";
import { useShortlist, useShortlistBuzz } from "./use-shortlist";

/**
 * The auction as everyone follows it on their phone: the player on the
 * block, the bid, every team's purse and squad, who is still to come. A
 * team's owner, signed in, also gets a Bid button for their team where
 * the rules let owners bid.
 */

/** Nobody marked: for everyone who has no list of their own. */
const NOBODY: ReadonlySet<string> = new Set();
/**
 * Past a screenful of players still to come, a search. One in use stays as
 * the list gets shorter: its filter would be left on with no way to clear it.
 */
const SEARCH_FROM = 8;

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
            <th scope="col" className={cn(figHead, "whitespace-nowrap")}>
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
            <td className={cn(figCell, "whitespace-nowrap text-foreground")}>
              {before}
            </td>
            {after && (
              <td
                className={cn(
                  figCell,
                  "whitespace-nowrap font-semibold text-foreground",
                )}
              >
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

/** One of the owner's teams: where it stands and what a win would leave. */
function TeamStanding({
  team,
  total,
  lot,
  rules,
  live,
  mine,
  teams,
  squad,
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
        <h3 className="min-w-0 flex-1 wrap-break-word text-base font-semibold text-foreground">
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
      <div className="space-y-2 p-4">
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
 * Where each of the owner's teams stands with this player on the block:
 * the details under the bid bar, which holds the button.
 */
function OwnerStanding({
  lot,
  auction,
  live,
  summary,
  mine,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  mine: string[];
}) {
  return (
    <section
      aria-label="Your team"
      className={cn(cardSurface, "overflow-hidden")}
    >
      {auction.teams
        .filter((team) => mine.includes(team.id))
        .map((team) => {
          const total = live.teams.find((t) => t.id === team.id);
          if (!total) return null;
          return (
            <TeamStanding
              key={team.id}
              team={team}
              total={total}
              lot={lot}
              rules={auction.rules}
              live={live}
              mine={mine}
              teams={auction.teams}
              squad={
                summary.teams.find((t) => t.team.id === team.id)?.players ?? []
              }
            />
          );
        })}
    </section>
  );
}

/** "If you win: ₹9.75 Cr left · 4 of 15", or why the team cannot bid. */
function bidLine(
  rules: AuctionRules,
  lot: LiveLot,
  total: LiveTeam,
  refusal: string | null,
): string | null {
  const holds = lot.team_id === total.id;
  if (holds && lot.amount !== null) {
    const after = standingAfter(rules, total, lot.amount);
    return `If sold now: ${formatAmount(after.left, rules)} left · ${after.count} of ${rules.max_squad}`;
  }
  if (refusal) {
    const now = standingOf(rules, total);
    return now.slots === 0
      ? "Your squad is full"
      : `The most you can bid is ${formatAmount(now.max_bid, rules)}`;
  }
  const after = standingAfter(rules, total, nextBidOf(rules, lot));
  return `If you win: ${formatAmount(after.left, rules)} left · ${after.count} of ${rules.max_squad}`;
}

/**
 * The team that has just gone past the owner's bid on this player, with a
 * buzz of the phone each time it happens: an owner looking away (talking
 * in the hall) learns it at once. Gone when they bid again or the next
 * player comes up.
 */
function useOutbid(lot: LiveLot | null, mine: string[]): string | null {
  const [seen, setSeen] = useState<{
    lot: LiveLot | null;
    by: string | null;
    times: number;
  }>({ lot, by: null, times: 0 });
  if (seen.lot !== lot) {
    const by = outbidBy(seen.lot, lot, mine);
    const same = !!lot && !!seen.lot && lot.seq === seen.lot.seq;
    const theirs = !!lot?.team_id && mine.includes(lot.team_id);
    setSeen({
      lot,
      // Once outbid, the banner follows whoever holds the bid now.
      by: by ?? (same && !theirs && seen.by ? (lot.team_id ?? null) : null),
      times: by ? seen.times + 1 : seen.times,
    });
  }
  useEffect(() => {
    if (seen.times > 0) triggerHaptic([80, 50, 80]);
  }, [seen.times]);
  return seen.by;
}

/**
 * The owner's bid, always in reach while a player is on the block: who is
 * up, the price and whose it is, the clock, what the team has left, one
 * large Bid at the next step with another amount beside it, and what a win
 * would leave. All of it here, as the player's card scrolls away while the
 * owner reads down the teams.
 *
 * Where it sits follows how bidding and checkout screens place their one
 * action. On a phone or tablet it is a bar flush with the bottom edge of
 * the screen, in the thumb's reach, the full width, over the safe area,
 * the tab bar stepping aside (`useTaskScreen`) so nothing sits between the
 * two; it comes last in the page, so it stays docked all the way down and
 * covers nothing at the end. From a laptop up it is a panel beside the
 * player, held in view as the page scrolls.
 */
function BidBar({
  lot,
  auction,
  live,
  mine,
  seconds,
  down,
  send,
  busy,
  notice,
  aim,
  placement,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  mine: string[];
  seconds: number | null;
  /** The line is: the note that says so may be far up the page. */
  down: boolean;
  send: Send;
  busy: boolean;
  notice: CommandNotice | null;
  /** On the next bid: what a tap on Bid says it will do. */
  aim: Aimed;
  /** "dock": the bottom of a phone's or tablet's screen; "side": beside the player. */
  placement: "dock" | "side";
}) {
  const outbid = useOutbid(lot, mine);
  const rival = auction.teams.find((team) => team.id === outbid);
  // The team "Another amount" was opened for.
  const [custom, setCustom] = useState<string | null>(null);
  const { rules } = auction;
  const teams = auction.teams.filter((team) => mine.includes(team.id));
  const paused = live.status !== "live";
  const closed = seconds === 0;
  const amount = nextBidOf(rules, lot);
  const price = (value: number) => (
    <span className="whitespace-nowrap font-score font-semibold tabular-nums text-foreground">
      {formatAmount(value, rules)}
    </span>
  );
  const holder =
    lot.team_id && mine.includes(lot.team_id)
      ? "your bid"
      : (auction.teams.find((team) => team.id === lot.team_id)?.name ?? "");
  // The last tap was meant for another price, or for the player before.
  const again =
    aim.missed && !paused && !closed
      ? `Now ${lot.bids === 0 ? `${lot.name}, ` : ""}${formatAmount(amount, rules)}. Tap again`
      : null;
  // It must not push Bid away from under the thumb: the docked bar grows
  // upwards, the panel downwards.
  const note = <CommandNote notice={notice} again={again} />;

  return (
    <div
      className={
        placement === "dock"
          ? // Full-bleed: the page's own padding is undone (as the
            // auctioneer's docked Sold bar does).
            cn(
              "sticky bottom-0 z-20 border-t border-border bg-card/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_28px_-20px_hsl(var(--foreground)/0.45)] backdrop-blur-sm",
              dockBleed,
            )
          : "sticky top-20 z-10"
      }
    >
      <section
        aria-label="Your bid"
        {...fingerDown(aim)}
        className={cn(
          "space-y-2",
          placement === "dock"
            ? "mx-auto max-w-2xl"
            : cn(cardSurface, "p-4 shadow-float sm:p-5"),
        )}
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">
              {lot.name}
            </p>
            {rival && lot.amount !== null ? (
              <p role="status" className="text-sm font-medium text-warning">
                Outbid by {rival.name} at {price(lot.amount)}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {lot.amount === null ? (
                  <>Base price {price(lot.base)} · no bid yet</>
                ) : (
                  <>
                    {price(lot.amount)} · {holder}
                  </>
                )}
              </p>
            )}
          </div>
          {down && (
            <p className="shrink-0 text-sm font-medium text-muted-foreground">
              Reconnecting
            </p>
          )}
          {seconds !== null && !paused && (
            // The clock is read out on the card above; here it is a
            // glance, beside the price.
            <p
              aria-hidden="true"
              className={cn(
                "shrink-0 font-score text-2xl font-semibold tabular-nums",
                seconds <= 5 ? "text-destructive" : "text-foreground",
              )}
            >
              {seconds}s
            </p>
          )}
        </div>
        {placement === "dock" && note}
        {teams.map((team, i) => {
          const total = live.teams.find((t) => t.id === team.id);
          if (!total) return null;
          const refusal = bidRefusal(rules, lot, total, amount);
          const holds = lot.team_id === team.id;
          const line = bidLine(rules, lot, total, refusal);
          return (
            <div key={team.id} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <TeamCrest
                  name={team.name}
                  shortName={team.short_name}
                  logoUrl={team.logo_url}
                  size="xs"
                />
                {/* The name may be cut short; what is left and the most
                    they may bid never are: with no room beside the name
                    they take a line of their own. */}
                <p className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 text-foreground">
                  <span className="min-w-20 flex-1 truncate text-sm font-medium">
                    {team.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-score tabular-nums">
                      {formatAmount(standingOf(rules, total).left, rules)}
                    </span>{" "}
                    left · up to{" "}
                    <span className="font-score tabular-nums">
                      {formatAmount(standingOf(rules, total).max_bid, rules)}
                    </span>
                  </span>
                </p>
              </div>
              {/* The one action, and the other way to bid beside it. */}
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Button
                  size="lg"
                  className={wrapLabel.lg}
                  disabled={refusal !== null || closed || paused || busy}
                  loading={busy}
                  onClick={() => {
                    if (aim.mayGo() !== "go") return;
                    void send({ type: "bid", team_id: team.id, amount });
                  }}
                >
                  {holds
                    ? "You hold the bid"
                    : refusal
                      ? shortRefusal(refusal)
                      : `Bid ${formatAmount(amount, rules)}`}
                </Button>
                {/* Short, so the Bid stays the larger of the two. */}
                <Button
                  variant="outline"
                  size="lg"
                  className="px-5"
                  disabled={closed || paused || busy}
                  onClick={() => setCustom(team.id)}
                >
                  Other{" "}
                  <span className="sr-only">
                    amount{teams.length > 1 ? ` for ${team.name}` : ""}
                  </span>
                </Button>
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                {line && <p>{line}</p>}
                {i === teams.length - 1 && (
                  <p aria-live="polite">
                    {paused
                      ? "The auction is paused."
                      : closed
                        ? "The clock ran out for this player."
                        : "Bids are final."}
                  </p>
                )}
              </div>
            </div>
          );
        })}
        {placement === "side" && note}
      </section>
      {custom && (
        <CustomBidDialog
          open
          onOpenChange={(open) => {
            if (!open) setCustom(null);
          }}
          lot={lot}
          rules={rules}
          teams={teams.filter((team) => team.id === custom)}
          totals={live.teams}
          // Answered in a toast: the bar is behind the window.
          onBid={(team_id, value) =>
            send({ type: "bid", team_id, amount: value }, { inline: false })
          }
        />
      )}
    </div>
  );
}

/**
 * Between players, the owner's team at a glance: what is left, the squad,
 * and the most it can bid for the next player.
 */
function YourTeamBetween({
  auction,
  live,
  mine,
}: {
  auction: AuctionDoc;
  live: LiveDoc;
  mine: string[];
}) {
  const { rules } = auction;
  return (
    <section
      aria-label="Your team"
      className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}
    >
      {auction.teams
        .filter((team) => mine.includes(team.id))
        .map((team) => {
          const total = live.teams.find((t) => t.id === team.id);
          if (!total) return null;
          const now = standingOf(rules, total);
          return (
            <div key={team.id} className="flex items-center gap-3">
              <TeamCrest
                name={team.name}
                shortName={team.short_name}
                logoUrl={team.logo_url}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {team.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {now.count} of {rules.max_squad} players ·{" "}
                  {now.slots === 0
                    ? "squad full"
                    : `up to ${formatAmount(now.max_bid, rules)} for the next player`}
                </p>
              </div>
              <p className="shrink-0 text-right">
                <span className="block font-score text-sm font-semibold tabular-nums text-foreground">
                  {formatAmount(now.left, rules)}
                </span>
                <span className="block text-xs text-muted-foreground">
                  left
                </span>
              </p>
            </div>
          );
        })}
      <p className="text-xs text-muted-foreground">
        Your Bid button shows here when the next player comes up.
      </p>
    </section>
  );
}

/**
 * The board in two columns by its own width; below that, a phone's column.
 * An owner bidding has them from a laptop up, as their Bid has to stand
 * beside the player, not under the page.
 */
const WATCHING = {
  grid: "@4xl/board:grid @4xl/board:grid-cols-[minmax(0,1fr)_20rem] @5xl/board:grid-cols-[minmax(0,1fr)_22rem] @4xl/board:grid-rows-[auto_1fr] @4xl/board:items-start @4xl/board:gap-x-6 @4xl/board:gap-y-4 @4xl/board:space-y-0",
  main: "min-w-0 space-y-4 lg:@max-4xl/board:mx-auto lg:@max-4xl/board:max-w-2xl",
  side: "@4xl/board:col-start-2 @4xl/board:row-span-2 @4xl/board:row-start-1",
};
const BIDDING = {
  grid: "lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-6 lg:gap-y-4 lg:space-y-0 @4xl/board:grid-cols-[minmax(0,1fr)_20rem] @5xl/board:grid-cols-[minmax(0,1fr)_22rem]",
  main: "min-w-0 space-y-4",
  side: "lg:col-start-2 lg:row-span-2 lg:row-start-1",
};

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
  const { user, loading, signOut } = useAuth();
  const signIn = useSignInHref();
  // Only an owner's Bid sends from here: what it needs to say is said in
  // the bar, where their eye and thumb are.
  const { send, busy, own, notice } = useAuctionCommands(
    tournamentId,
    live,
    snap.refresh,
    { inline: true },
  );
  const lot = live?.lot ?? null;
  // A rival's bid or another player under the thumb: that tap is no bid.
  const aim = useAim(
    auction && lot ? `${lot.seq}:${nextBidOf(auction.rules, lot)}` : "",
    {
      rest: lot?.bids === 0 ? AIM_NEW_PLAYER_MS : AIM_MS,
      own: own === "bid",
      busy,
    },
  );
  // With an old price the clock is old too: a bid since may have started it
  // again. Until the server is heard, nobody is told that the time is up.
  const down = lineDown(snap.status);
  const seconds = useCountdown(down ? null : lot?.deadline, snap.offset);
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
  // Whom an owner is after: their own list, on their phone alone. Theirs
  // too where the auctioneer takes the bids.
  const shortlist = useShortlist(tournamentId);
  const shortlists = mine.length > 0 && auction?.status !== "finished";
  const wanted = shortlists ? shortlist.players : NOBODY;
  useShortlistBuzz(lot, wanted);
  const [query, setQuery] = useState("");
  useAutoClose(auction, live, seconds, send, mayBid, closeDelay);
  // An owner's phone stays awake while the bidding runs: a screen that
  // locks mid-player is a bid missed.
  useWakeLock(mayBid && live?.status === "live");
  // While an owner may bid, the board is their task: the phone tab bar
  // steps aside for the Bid docked at the bottom, between players too, so
  // the screen does not jump with every player.
  useTaskScreen(
    mayBid &&
      !!live &&
      auction?.status !== "setup" &&
      live.status !== "finished",
  );
  // From a laptop up the Bid sits beside the player; below, docked.
  const wide = useMediaQuery("(min-width: 1024px)");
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
  const started = !!live && auction.status !== "setup";
  const q = query.trim().toLowerCase();
  const waiting = q
    ? summary.waiting.filter((p) => p.name.toLowerCase().includes(q))
    : summary.waiting;
  const bidding = !!live && !!lot && mayBid && live.status !== "finished";
  const at = bidding ? BIDDING : WATCHING;
  // Beside an owner's Bid the shortlist comes after it in the page, so the
  // keyboard reaches Bid first; it is in the same place on the screen.
  const listLast = mayBid && wide;
  const shortlistSection = shortlists && (
    <ShortlistSection
      summary={summary}
      rules={rules}
      teams={auction.teams}
      marked={wanted}
      mine={mine}
      onToggle={shortlist.toggle}
    />
  );
  const bar = (placement: "dock" | "side") =>
    live &&
    lot && (
      <BidBar
        // Another amount goes with the player it was opened for.
        key={lot.seq}
        lot={lot}
        auction={auction}
        live={live}
        mine={mine}
        seconds={seconds}
        down={down}
        send={send}
        busy={busy !== null}
        notice={notice}
        aim={aim}
        placement={placement}
      />
    );

  return (
    // Given the width, the teams stand beside the player: what each has left
    // is read with every bid; over them, for an owner, their Bid.
    <div className="@container/board">
      <div className={cn("space-y-4", at.grid)}>
        <div className={at.main}>
          <AuctionStatusLine
            status={live?.status ?? auction.status}
            summary={summary}
          />
          <LineNote status={snap.status} />

          {!started && (
            <p
              className={cn(
                cardSurface,
                "p-4 text-sm text-muted-foreground sm:p-5",
              )}
            >
              The auction has not started. {auction.teams.length} teams will
              have {formatAmount(rules.purse, rules)} each for squads of{" "}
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
                wanted={wanted.has(lot.player_id)}
              />
              {mayBid && (
                <OwnerStanding
                  lot={lot}
                  auction={auction}
                  live={live}
                  summary={summary}
                  mine={mine}
                />
              )}
            </>
          )}
          {live && !lot && mayBid && live.status !== "finished" && (
            <YourTeamBetween auction={auction} live={live} mine={mine} />
          )}

          {live && !lot && live.last && (
            <div className={cn(cardSurface, "flex items-center gap-3 p-4")}>
              <p
                className="min-w-0 flex-1 wrap-break-word text-sm font-medium text-foreground"
                aria-live="polite"
              >
                {live.last.outcome === "sold" &&
                live.last.team_id &&
                mine.includes(live.last.team_id) &&
                live.last.price !== null
                  ? `You won ${live.last.name} for ${formatAmount(live.last.price, rules)}`
                  : outcomeText(live.last, auction.teams, rules)}
              </p>
              <ShareSale
                tournamentId={tournamentId}
                auction={auction}
                last={live.last}
                player={
                  pool?.players.find((p) => p.id === live.last?.player_id) ??
                  null
                }
              />
            </div>
          )}

          {started &&
            rules.owner_bidding &&
            !mayBid &&
            !loading &&
            auction.status !== "finished" && (
              <p className="text-sm text-muted-foreground">
                {mine.length > 0 ? null : user ? (
                  // An owner on the wrong Google account learns which one this is.
                  <>
                    Team owner? The organiser has not named{" "}
                    <span className="font-medium text-foreground wrap-anywhere">
                      {user.email ?? "this account"}
                    </span>
                    .{" "}
                    <button
                      type="button"
                      className="font-medium text-link underline"
                      onClick={() =>
                        void signOut().then(() =>
                          window.location.assign(signIn),
                        )
                      }
                    >
                      Use another account
                    </button>
                  </>
                ) : (
                  <>
                    Team owners:{" "}
                    <Link
                      href={signIn}
                      className="font-medium text-link underline"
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

          {!listLast && shortlistSection}
        </div>
        <div className={cn(at.main, at.side)}>
          {bidding && wide && bar("side")}
          <section aria-labelledby="teams-heading" className="space-y-2">
            <h2
              id="teams-heading"
              className="text-base font-semibold text-foreground"
            >
              Teams
            </h2>
            <TeamList
              summary={summary}
              rules={rules}
              leaderId={lot?.team_id ?? null}
              mine={mine}
            />
          </section>
        </div>
        <div className={cn(at.main, "empty:hidden")}>
          {listLast && shortlistSection}
          {summary.waiting.length > 0 && (
            <Disclosure
              title="Still to come"
              aside={
                <span className={asideFigure}>{summary.waiting.length}</span>
              }
              below={
                shortlists && wanted.size === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    Star the players you want: only you see your shortlist.
                  </span>
                ) : undefined
              }
            >
              {(summary.waiting.length > SEARCH_FROM || query !== "") && (
                <div className="border-t border-border p-4">
                  <SearchField
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Find a player"
                    aria-label="Find a player still to come"
                    autoCorrect="off"
                  />
                  {waiting.length === 0 && (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Nobody still to come matches “{query.trim()}”.
                    </p>
                  )}
                </div>
              )}
              <div
                role="list"
                aria-label="Players still to come"
                className={cn(
                  rowColumns,
                  "border-t border-border [contain-intrinsic-size:auto_600px] [content-visibility:auto]",
                )}
              >
                {waiting.map((player) => {
                  const base = formatAmount(
                    startingPrice(rules, player),
                    rules,
                    {
                      compact: true,
                    },
                  );
                  return (
                    <PlayerRow
                      key={player.id}
                      player={player}
                      rules={rules}
                      // The star takes the price's place at the end of the row.
                      price={shortlists ? base : undefined}
                      trailing={
                        shortlists ? (
                          <ShortlistStar
                            name={player.name}
                            on={wanted.has(player.id)}
                            onToggle={() => shortlist.toggle(player.id)}
                          />
                        ) : (
                          <span className="font-score text-sm font-semibold tabular-nums text-foreground">
                            {base}
                          </span>
                        )
                      }
                    />
                  );
                })}
              </div>
            </Disclosure>
          )}

          {summary.unsold.length > 0 && (
            <Disclosure
              title="Unsold"
              aside={
                <span className={asideFigure}>{summary.unsold.length}</span>
              }
            >
              <div
                role="list"
                aria-label="Unsold players"
                className={cn(rowColumns, "border-t border-border")}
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
        {/* Last in the page, so it stays docked at the bottom all the way
          down: the owner's Bid is always in reach. */}
        {bidding && !wide && bar("dock")}
      </div>
    </div>
  );
}
