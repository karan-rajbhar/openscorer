"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { ChoiceGroup, SearchField } from "~/components/ds/field";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { shortRefusal } from "~/lib/auction/errors";
import { formatAmount, playersText } from "~/lib/auction/format";
import { bidRefusal, nextBidOf } from "~/lib/auction/rules";
import {
  startingPrice,
  summarise,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type {
  AuctionAction,
  AuctionData,
  AuctionDoc,
  AuctionScreen,
  LiveDoc,
  LiveLot,
  PoolPlayer,
} from "~/lib/auction/types";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { cn } from "~/lib/utils";
import { CustomBidDialog } from "./custom-bid-dialog";
import {
  AuctionStatusLine,
  LotCard,
  PlayerRow,
  Squads,
  TeamPurses,
  outcomeText,
} from "./parts";
import { PlaceDialog } from "./place-dialog";
import {
  useAuction,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
  type Send,
} from "./use-auction";

/**
 * The auctioneer's screen: one person runs the auction from here. A player
 * comes up, a tap on a team records its bid at the next step, then Sold or
 * Unsold; Undo takes the last thing back. Everything is sent through
 * `POST /api/auction/command` against the state on screen, so a second
 * organiser's phone, or a tap that arrives late, cannot do something to an
 * auction that has moved on.
 */

const SCREENS: ReadonlyArray<{ value: AuctionScreen; label: string }> = [
  { value: "auto", label: "Follow the auction" },
  { value: "lot", label: "Player" },
  { value: "purses", label: "Purses" },
  { value: "squads", label: "Squads" },
];

const ORDER_HINT: Record<AuctionDoc["rules"]["order"], string> = {
  manual: "",
  random: "Drawn at random from the players still to come",
  category: "Drawn from the next category in the rules",
};

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p
      className={cn(
        cardSurface,
        "p-5 text-center text-sm text-muted-foreground",
      )}
    >
      {children}
    </p>
  );
}

/** Before the first player: what is ready, and Start. */
function StartCard({
  auction,
  summary,
  send,
  busy,
  backHref,
}: {
  auction: AuctionDoc;
  summary: AuctionSummary;
  send: Send;
  busy: boolean;
  backHref: string;
}) {
  const players = summary.waiting.length;
  const problem =
    auction.teams.length < 2
      ? "Add at least two teams first."
      : players === 0
        ? "Add players to the pool first."
        : null;
  return (
    <section className={cn(cardSurface, "space-y-4 p-5")} aria-label="Start">
      <h2 className="text-lg font-semibold text-foreground">Ready to start</h2>
      <p className="text-sm text-muted-foreground">
        {auction.teams.length} teams with{" "}
        {formatAmount(auction.rules.purse, auction.rules)} each, {players}{" "}
        {players === 1 ? "player" : "players"} to come.{" "}
        {summary.sold > 0 &&
          `${summary.sold} already placed in ${summary.sold === 1 ? "a team" : "teams"}. `}
        Once it has started, teams are fixed; the rules can still change while
        it is paused.
      </p>
      {problem && (
        <p className="text-sm font-medium text-destructive" role="alert">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={problem !== null}
          loading={busy}
          onClick={() => void send({ type: "start" })}
        >
          Start the auction
        </Button>
        <Button variant="outline" asChild>
          <Link href={backHref}>Back to the setup</Link>
        </Button>
      </div>
    </section>
  );
}

/** What a key does while a player is on the block. */
export type ConsoleKey =
  | { kind: "bid"; team: number }
  | { kind: "sell" }
  | { kind: "unsold" }
  | { kind: "undo" };

/**
 * The auctioneer's keys, for running the auction from a laptop beside a
 * projector: 1 to 9 take that team's bid, S sells, X passes, U takes the
 * last thing back. Never while typing or with a dialog open, and never
 * with Ctrl, Alt or Cmd held (the browser's own shortcuts).
 */
export function consoleKeyOf(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}): ConsoleKey | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const target = event.target as HTMLElement | null;
  if (
    target?.closest?.(
      "input, textarea, select, [contenteditable], [role=dialog], [role=listbox]",
    )
  ) {
    return null;
  }
  if (/^[1-9]$/.test(event.key))
    return { kind: "bid", team: Number(event.key) - 1 };
  const key = event.key.toLowerCase();
  if (key === "s") return { kind: "sell" };
  if (key === "x") return { kind: "unsold" };
  if (key === "u") return { kind: "undo" };
  return null;
}

/** One button per team: a tap is that team's bid at the next step. */
function TeamBidButtons({
  lot,
  auction,
  live,
  disabled,
  onBid,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  disabled: boolean;
  onBid: (teamId: string, amount: number) => void;
}) {
  const { rules } = auction;
  const amount = nextBidOf(rules, lot);
  return (
    <section aria-labelledby="bid-heading" className="space-y-2">
      <h3 id="bid-heading" className="text-sm font-medium text-foreground">
        Tap the team that bids{" "}
        <span className="font-score tabular-nums">
          {formatAmount(amount, rules)}
        </span>
      </h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {auction.teams.map((team, index) => {
          const total = live.teams.find((t) => t.id === team.id);
          const refusal = total
            ? bidRefusal(rules, lot, total, amount)
            : "unknown_team";
          const left = rules.purse - (total?.spent ?? 0);
          return (
            <button
              key={team.id}
              type="button"
              disabled={disabled || refusal !== null}
              onClick={() => onBid(team.id, amount)}
              className={cn(
                "flex min-h-16 flex-col justify-center rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                lot.team_id === team.id
                  ? "border-primary bg-primary-soft text-primary-soft-foreground"
                  : refusal
                    ? "border-border bg-muted/50 text-muted-foreground"
                    : "border-border bg-card text-foreground hover:bg-accent",
                disabled && !refusal && "opacity-60",
              )}
            >
              <span className="flex w-full items-center gap-1.5 text-sm font-semibold">
                {index < 9 && (
                  <kbd
                    aria-hidden="true"
                    className="hidden rounded border border-border px-1 font-score text-xs font-normal text-muted-foreground [@media(pointer:fine)]:inline"
                  >
                    {index + 1}
                  </kbd>
                )}
                <span className="min-w-0 truncate">{team.name}</span>
              </span>
              <span className="w-full truncate text-xs">
                {refusal
                  ? shortRefusal(refusal)
                  : `${formatAmount(left, rules, { compact: true })} left`}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** A player is on the block: bids, then Sold or Unsold. */
function Block({
  lot,
  auction,
  live,
  summary,
  seconds,
  send,
  busy,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  seconds: number | null;
  send: Send;
  busy: AuctionAction["type"] | null;
}) {
  const [custom, setCustom] = useState(false);
  const { rules } = auction;
  const paused = live.status === "paused";
  const leader = auction.teams.find((t) => t.id === lot.team_id) ?? null;
  const idle = busy === null;
  const bid = (team_id: string, amount: number) =>
    send({ type: "bid", team_id, amount });

  // Keys do what the buttons do, under the same conditions: a key for a
  // greyed-out button does nothing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = consoleKeyOf(event);
      if (!key || !idle) return;
      if (key.kind === "undo") void send({ type: "undo" });
      else if (key.kind === "sell" && leader) void send({ type: "sell" });
      else if (key.kind === "unsold" && lot.bids === 0) {
        void send({ type: "unsold" });
      } else if (key.kind === "bid" && !paused) {
        const team = auction.teams[key.team];
        const total = live.teams.find((t) => t.id === team?.id);
        const amount = nextBidOf(rules, lot);
        if (team && total && bidRefusal(rules, lot, total, amount) === null) {
          void send({ type: "bid", team_id: team.id, amount });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [auction.teams, idle, leader, live.teams, lot, paused, rules, send]);

  return (
    <>
      <LotCard
        lot={lot}
        player={summary.on_block}
        rules={rules}
        teams={auction.teams}
        seconds={seconds}
        paused={paused}
      />
      <TeamBidButtons
        lot={lot}
        auction={auction}
        live={live}
        disabled={!idle || paused}
        onBid={(teamId, amount) => void bid(teamId, amount)}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="lg"
          className="col-span-2 h-auto min-h-12 whitespace-normal py-2"
          disabled={!leader || !idle}
          loading={busy === "sell"}
          onClick={() => void send({ type: "sell" })}
        >
          {leader && lot.amount !== null
            ? `Sold to ${leader.name} for ${formatAmount(lot.amount, rules)}`
            : "Sold"}
        </Button>
        <Button
          variant="outline"
          disabled={lot.bids > 0 || !idle}
          loading={busy === "unsold"}
          onClick={() => void send({ type: "unsold" })}
        >
          Unsold
        </Button>
        <Button
          variant="outline"
          disabled={!idle}
          loading={busy === "undo"}
          onClick={() => void send({ type: "undo" })}
        >
          {lot.bids > 0 ? "Take back the last bid" : "Take off the block"}
        </Button>
        <Button
          variant="ghost"
          disabled={!idle || paused}
          onClick={() => setCustom(true)}
        >
          Another amount
        </Button>
        <Button
          variant="ghost"
          disabled={!idle}
          onClick={() => void send({ type: paused ? "resume" : "pause" })}
        >
          {paused ? "Resume" : "Pause"}
        </Button>
      </div>
      <p className="hidden text-xs text-muted-foreground [@media(pointer:fine)]:block">
        Keys: 1 to 9 take a team&apos;s bid, S sells, X passes, U takes the last
        thing back.
      </p>
      {custom && (
        <CustomBidDialog
          open
          onOpenChange={setCustom}
          lot={lot}
          rules={rules}
          teams={auction.teams}
          totals={live.teams}
          onBid={bid}
        />
      )}
    </>
  );
}

/** Between players: the last outcome, and who comes up next. */
function Between({
  auction,
  live,
  summary,
  send,
  busy,
  onPlace,
}: {
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  send: Send;
  busy: AuctionAction["type"] | null;
  onPlace: (player: PoolPlayer) => void;
}) {
  const [query, setQuery] = useState("");
  const { rules } = auction;
  const paused = live.status === "paused";
  const idle = busy === null && !paused;
  const q = query.trim().toLowerCase();
  const waiting = q
    ? summary.waiting.filter((p) => p.name.toLowerCase().includes(q))
    : summary.waiting;
  const anyLeft =
    summary.waiting.length > 0 ||
    (rules.reoffer_unsold && summary.unsold.length > 0);
  const next = (player_id?: string) => send({ type: "next", player_id });

  return (
    <>
      {live.last && (
        <section
          className={cn(cardSurface, "flex items-center gap-3 p-4")}
          aria-label="Last player"
          aria-live="polite"
        >
          <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
            {outcomeText(live.last, auction.teams, rules)}
          </p>
          {live.undo !== null && (
            <Button
              variant="outline"
              disabled={busy !== null}
              loading={busy === "undo"}
              onClick={() => void send({ type: "undo" })}
            >
              Undo
            </Button>
          )}
        </section>
      )}

      {paused && (
        <section className={cn(cardSurface, "space-y-3 p-4")}>
          <p className="text-sm text-muted-foreground">
            The auction is paused. Nobody can be brought up or bid until it
            resumes.
          </p>
          <Button
            loading={busy === "resume"}
            disabled={busy !== null}
            onClick={() => void send({ type: "resume" })}
          >
            Resume
          </Button>
        </section>
      )}

      {!anyLeft ? (
        <Note>
          Every player has come up. Finish the auction from the tools below.
        </Note>
      ) : (
        <section aria-labelledby="next-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3
              id="next-heading"
              className="text-base font-semibold text-foreground"
            >
              Next player
            </h3>
            <span className="text-sm text-muted-foreground">
              {summary.waiting.length} to come
            </span>
          </div>
          {rules.order !== "manual" && (
            <div className="space-y-1.5">
              <Button
                size="lg"
                className="w-full"
                disabled={!idle}
                loading={busy === "next"}
                onClick={() => void next()}
              >
                Bring up the next player
              </Button>
              <p className="text-xs text-muted-foreground">
                {ORDER_HINT[rules.order]}, or pick one below.
              </p>
            </div>
          )}
          {summary.waiting.length > 8 && (
            <SearchField
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a player"
              aria-label="Find a player still to come"
              autoCorrect="off"
            />
          )}
          {waiting.length > 0 && (
            <ul
              className={cn(cardSurface, "divide-y divide-border")}
              aria-label="Players still to come"
            >
              {waiting.map((player) => (
                <PlayerRow
                  key={player.id}
                  player={player}
                  rules={rules}
                  trailing={
                    <Button
                      variant="soft"
                      disabled={!idle}
                      onClick={() => void next(player.id)}
                      aria-label={`Bring up ${player.name}`}
                    >
                      {formatAmount(startingPrice(rules, player), rules, {
                        compact: true,
                      })}
                    </Button>
                  }
                />
              ))}
            </ul>
          )}
          {q && waiting.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nobody still to come matches “{query.trim()}”.
            </p>
          )}
        </section>
      )}

      {summary.unsold.length > 0 && (
        <Disclosure
          title="Unsold"
          aside={playersText(summary.unsold.length)}
          defaultOpen={summary.waiting.length === 0}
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
                trailing={
                  <span className="flex shrink-0 gap-1.5">
                    {rules.reoffer_unsold && (
                      <Button
                        variant="soft"
                        size="sm"
                        disabled={!idle}
                        onClick={() => void next(player.id)}
                        aria-label={`Bring ${player.name} back at ${formatAmount(startingPrice(rules, player, true), rules)}`}
                      >
                        Back at{" "}
                        {formatAmount(
                          startingPrice(rules, player, true),
                          rules,
                          {
                            compact: true,
                          },
                        )}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => onPlace(player)}
                      aria-label={`Place ${player.name} in a team`}
                    >
                      Place
                    </Button>
                  </span>
                }
              />
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}

/** What the auctioneer needs now and then: the big screen, fixes, the end. */
function Tools({
  tournamentId,
  auction,
  live,
  summary,
  send,
  busy,
  onPlace,
  onRelease,
  onFinish,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  send: Send;
  busy: AuctionAction["type"] | null;
  onPlace: () => void;
  onRelease: (player: { id: string; name: string }) => void;
  onFinish: () => void;
}) {
  const open = live.lot !== null;
  const running = live.status === "live" || live.status === "paused";
  const copyScreenLink = async () => {
    const link = `${window.location.origin}/overlay/auction/${tournamentId}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Big screen link copied");
    } catch {
      toast.error(`Could not copy. The link is ${link}`);
    }
  };
  return (
    <section aria-label="Tools" className="space-y-3">
      <TeamPurses
        summary={summary}
        rules={auction.rules}
        leaderId={live.lot?.team_id ?? null}
      />
      <Disclosure title="Big screen" aside="Projector, OBS or a stream">
        <div className="space-y-3">
          <ChoiceGroup
            legend="What it shows"
            name="auction-screen"
            options={SCREENS}
            value={live.screen}
            onChange={(screen) => {
              if (busy === null) void send({ type: "screen", screen });
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <a
                href={`/overlay/auction/${tournamentId}?bg=night`}
                target="_blank"
                rel="noreferrer"
              >
                Open the big screen
              </a>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copyScreenLink()}
            >
              Copy its link
            </Button>
          </div>
        </div>
      </Disclosure>
      <Disclosure title="Squads" aside={`${summary.sold} placed`}>
        <Squads
          summary={summary}
          rules={auction.rules}
          action={
            running && !open
              ? (player) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => onRelease(player)}
                    aria-label={`Put ${player.name} back in the pool`}
                  >
                    Put back
                  </Button>
                )
              : undefined
          }
        />
      </Disclosure>
      {running && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={open || busy !== null}
            onClick={onPlace}
          >
            Place a player in a team
          </Button>
          {!open && live.status === "live" && (
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() => void send({ type: "pause" })}
            >
              Pause
            </Button>
          )}
          <Button
            variant="outline"
            disabled={open || busy !== null}
            onClick={onFinish}
          >
            Finish the auction
          </Button>
        </div>
      )}
    </section>
  );
}

export function AuctionConsole({
  tournamentId,
  initial,
  serverNow,
}: {
  tournamentId: string;
  initial: AuctionData;
  /** The server's clock when the page was rendered. */
  serverNow: number;
}) {
  const snap = useAuction(tournamentId, initial, {
    keepAwake: true,
    serverNow,
  });
  const { auction, pool, results, live } = snap;
  const { send, busy } = useAuctionCommands(tournamentId, live, snap.refresh);
  const seconds = useCountdown(live?.lot?.deadline, snap.offset);
  useWakeLock(live?.status === "live");
  useAutoClose(auction, live, seconds, send, true);
  const summary = useMemo(
    () => (auction ? summarise(auction, pool, results, live) : null),
    [auction, pool, results, live],
  );
  const [ask, confirmDialog] = useConfirm();
  const [placing, setPlacing] = useState<PoolPlayer | "choose" | null>(null);
  const tab = `/tournaments/${tournamentId}?tab=auction`;

  if (!auction || !summary) {
    return (
      <Note>
        This tournament has no auction yet.{" "}
        <Link href={tab} className="font-medium text-primary underline">
          Set one up
        </Link>
      </Note>
    );
  }

  const release = async (player: { id: string; name: string }) => {
    const ok = await ask({
      title: `Put ${player.name} back in the pool?`,
      description:
        "They leave their team, its purse gets the price back, and they can come up again.",
      confirmLabel: "Put back",
    });
    if (ok) await send({ type: "release", player_id: player.id });
  };
  const finish = async () => {
    const ok = await ask({
      title: "Finish the auction?",
      description:
        summary.waiting.length > 0
          ? `${summary.waiting.length} players have not come up. You can reopen the auction later.`
          : "You can reopen it later to fix something.",
      confirmLabel: "Finish",
    });
    if (ok) await send({ type: "finish" });
  };

  const lost = snap.status === "error";
  return (
    <div className="space-y-4">
      <AuctionStatusLine
        status={live?.status ?? auction.status}
        summary={summary}
      />
      {lost && (
        <p
          role="status"
          className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning"
        >
          Reconnecting to the auction. What you see may be a moment old.
        </p>
      )}

      {!live || auction.status === "setup" ? (
        <StartCard
          auction={auction}
          summary={summary}
          send={send}
          busy={busy === "start"}
          backHref={tab}
        />
      ) : live.status === "finished" ? (
        <section className={cn(cardSurface, "space-y-3 p-5")}>
          <h2 className="text-lg font-semibold text-foreground">
            The auction has finished
          </h2>
          <p className="text-sm text-muted-foreground">
            Copy the squads to the teams, record trades and share the result
            from the tournament&apos;s Auction tab.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={tab}>Go to the Auction tab</Link>
            </Button>
            <Button
              variant="outline"
              loading={busy === "reopen"}
              disabled={busy !== null}
              onClick={() => void send({ type: "reopen" })}
            >
              Reopen the auction
            </Button>
          </div>
        </section>
      ) : live.lot ? (
        <Block
          lot={live.lot}
          auction={auction}
          live={live}
          summary={summary}
          seconds={seconds}
          send={send}
          busy={busy}
        />
      ) : (
        <Between
          auction={auction}
          live={live}
          summary={summary}
          send={send}
          busy={busy}
          onPlace={setPlacing}
        />
      )}

      {live && auction.status !== "setup" && (
        <Tools
          tournamentId={tournamentId}
          auction={auction}
          live={live}
          summary={summary}
          send={send}
          busy={busy}
          onPlace={() => setPlacing("choose")}
          onRelease={(player) => void release(player)}
          onFinish={() => void finish()}
        />
      )}

      {placing && (
        <PlaceDialog
          open
          onOpenChange={(open) => !open && setPlacing(null)}
          player={placing === "choose" ? null : placing}
          players={[...summary.waiting, ...summary.unsold.map((u) => u.player)]}
          summary={summary}
          rules={auction.rules}
          onPlace={(player_id, team_id, price) =>
            send({ type: "assign", player_id, team_id, price })
          }
        />
      )}
      {confirmDialog}
    </div>
  );
}
