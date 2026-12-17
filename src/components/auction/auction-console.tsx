"use client";

import { Gavel, WifiOff } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { saveAuctionRules } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { ChoiceGroup, SearchField } from "~/components/ds/field";
import { ListCard, SectionHeader } from "~/components/ds/list";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { shortRefusal } from "~/lib/auction/errors";
import { formatAmount } from "~/lib/auction/format";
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
  AuctionRules,
  AuctionTeam,
  AuctionScreen,
  LiveDoc,
  LiveLot,
  PoolDoc,
  PoolPlayer,
} from "~/lib/auction/types";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { cn } from "~/lib/utils";
import { asideFigure, dockBleed, keyCap, wrapLabel } from "./classes";
import { CustomBidDialog } from "./custom-bid-dialog";
import {
  CommandNote,
  AuctionStatusLine,
  LotCard,
  PlayerRow,
  Squads,
  TeamPurses,
  outcomeText,
  teamCode,
} from "./parts";
import { PlaceDialog } from "./place-dialog";
import { ShareSale } from "./share-sale";
import { ORDERS, RulesDialog } from "./rules-dialog";
import { attempt } from "./attempt";
import {
  useAuction,
  useAuctionCommands,
  useAutoClose,
  useCountdown,
  type Send,
  type CommandNotice,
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
        "p-4 text-center text-sm text-muted-foreground sm:p-5",
      )}
    >
      {children}
    </p>
  );
}

/**
 * How the next player is chosen, settled before the start where the
 * auctioneer will need it, not in the rules: one tap saves it. Category by
 * category only once there are categories.
 */
function OrderChoice({
  tournamentId,
  rules,
}: {
  tournamentId: string;
  rules: AuctionRules;
}) {
  const [saving, setSaving] = useState(false);
  // The saved order always shows, even with its categories gone.
  const options = ORDERS.filter(
    (o) =>
      o.value !== "category" ||
      rules.categories.length > 0 ||
      rules.order === "category",
  );
  const choose = async (order: AuctionRules["order"]) => {
    if (saving || order === rules.order) return;
    setSaving(true);
    await attempt(() => saveAuctionRules(tournamentId, { ...rules, order }));
    setSaving(false);
  };
  return (
    <div aria-busy={saving || undefined}>
      <ChoiceGroup
        legend="Who comes up next"
        name="start-order"
        options={options}
        value={rules.order}
        onChange={(order) => void choose(order)}
      />
    </div>
  );
}

/** Before the first player: what is ready, how players come up, and Start. */
function StartCard({
  tournamentId,
  auction,
  summary,
  send,
  busy,
  backHref,
}: {
  tournamentId: string;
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
    <section
      className={cn(cardSurface, "space-y-4 p-4 sm:p-5")}
      aria-label="Start"
    >
      <h2 className="text-base font-semibold text-foreground">
        Ready to start
      </h2>
      <p className="text-sm text-muted-foreground">
        {auction.teams.length} teams with{" "}
        {formatAmount(auction.rules.purse, auction.rules)} each, {players}{" "}
        {players === 1 ? "player" : "players"} to come.{" "}
        {summary.sold > 0 &&
          `${summary.sold} already placed in ${summary.sold === 1 ? "a team" : "teams"}. `}
        Once it has started, teams are fixed; the rules can still change between
        players.
      </p>
      {problem && (
        <p className="text-sm font-medium text-destructive" role="alert">
          {problem}
        </p>
      )}
      <OrderChoice tournamentId={tournamentId} rules={auction.rules} />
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

/** What a key asks for: which of them act depends on what is on screen. */
export type ConsoleKey =
  | { kind: "bid"; team: number }
  | { kind: "sell" }
  | { kind: "unsold" }
  | { kind: "undo" }
  | { kind: "next" };

/**
 * The auctioneer's keys, for running the auction from a laptop beside a
 * projector: 1 to 9 take that team's bid, S sells, X passes, U takes the
 * last thing back and, between players, N brings up the next one. Never
 * while typing or with a dialog open, never with
 * Ctrl, Alt or Cmd held (the browser's own shortcuts), and once for each
 * press: a key held down repeats, and must not undo bid after bid.
 */
export function consoleKeyOf(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
  target: EventTarget | null;
}): ConsoleKey | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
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
  if (key === "n") return { kind: "next" };
  if (key === "u") return { kind: "undo" };
  return null;
}

/** A team's colour when it is one a browser can paint ("#rrggbb"). */
function colourOf(team: Pick<AuctionTeam, "primary_color">): string | null {
  return team.primary_color && /^#[0-9a-f]{6}$/i.test(team.primary_color)
    ? team.primary_color
    : null;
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
      <h2
        id="bid-heading"
        className="text-balance text-base font-semibold text-foreground"
      >
        Tap the team that bids{" "}
        <span className="whitespace-nowrap font-score tabular-nums">
          {formatAmount(amount, rules)}
        </span>
      </h2>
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
              // The team's own colour down its edge: two names that start
              // alike ("Metropolitan …") are told apart at a glance.
              style={
                colourOf(team)
                  ? { boxShadow: `inset 4px 0 0 ${colourOf(team)}` }
                  : undefined
              }
              // The house key (the scoring keypad's): a soft card to tap.
              // The team's name takes two lines before it is cut.
              className={cn(
                "flex min-h-16 cursor-pointer select-none flex-col justify-center gap-0.5 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none",
                lot.team_id === team.id
                  ? "bg-primary-soft text-primary-soft-foreground ring-1 ring-primary/40"
                  : refusal
                    ? "bg-muted text-muted-foreground"
                    : "bg-card text-foreground shadow-soft ring-1 ring-border/50 hover:bg-accent",
                disabled && !refusal && "opacity-50",
              )}
            >
              <span className="flex w-full items-start gap-1.5 text-sm font-semibold">
                <span className="line-clamp-2 min-w-0 flex-1 break-words">
                  {team.name}
                </span>
                {index < 9 && (
                  <kbd
                    aria-hidden="true"
                    className={cn(
                      keyCap,
                      "hidden shrink-0 [@media(pointer:fine)]:inline",
                    )}
                  >
                    {index + 1}
                  </kbd>
                )}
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
  send: sendAny,
  busy,
  notice,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  seconds: number | null;
  send: Send;
  busy: AuctionAction["type"] | null;
  notice: CommandNotice | null;
}) {
  // What the docked buttons send is said beside them (a weak signal, a
  // refusal), where the auctioneer is looking.
  const send = useCallback<Send>(
    (action, options) => sendAny(action, { inline: true, ...options }),
    [sendAny],
  );
  const [custom, setCustom] = useState(false);
  const { rules } = auction;
  const paused = live.status === "paused";
  const leader = auction.teams.find((t) => t.id === lot.team_id) ?? null;
  const idle = busy === null;
  const bid = (team_id: string, amount: number) =>
    send({ type: "bid", team_id, amount });
  // What Undo takes back, said on the button: "Undo LIO 300 pts".
  const last = lot.bids > 0 ? lot.recent[lot.recent.length - 1] : undefined;
  const lastTeam = auction.teams.find((t) => t.id === last?.team_id);
  const undo =
    last && lastTeam
      ? {
          short: `Undo ${teamCode(lastTeam)} ${formatAmount(last.amount, rules, { compact: true })}`,
          full: `Undo the ${formatAmount(last.amount, rules)} bid by ${lastTeam.name}`,
        }
      : lot.bids > 0
        ? { short: "Undo last bid", full: "Undo last bid" }
        : null;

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
    // On a laptop the player and their figures sit beside the controls, so
    // the auctioneer can read them out while taking bids. On a phone the
    // figures fold under the player, the team buttons follow, and Sold,
    // Unsold and Undo stay docked at the bottom of the screen.
    <div
      data-wide
      className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:gap-y-4 lg:space-y-0"
    >
      <div className="space-y-4 lg:row-span-3">
        <LotCard
          lot={lot}
          player={summary.on_block}
          rules={rules}
          teams={auction.teams}
          totals={live.teams}
          seconds={seconds}
          paused={paused}
          narrow
        />
      </div>
      <TeamBidButtons
        lot={lot}
        auction={auction}
        live={live}
        disabled={!idle || paused}
        onBid={(teamId, amount) => void bid(teamId, amount)}
      />
      <div
        className={cn(
          "grid grid-cols-2 gap-2 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:border-t max-lg:border-border max-lg:bg-background/95 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:pt-3 max-lg:backdrop-blur",
          dockBleed,
        )}
      >
        {notice && (
          <div className="col-span-2">
            <CommandNote notice={notice} />
          </div>
        )}
        <Button
          size="lg"
          className={cn("col-span-2", wrapLabel.lg)}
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
          className={wrapLabel.md}
          disabled={lot.bids > 0 || !idle}
          loading={busy === "unsold"}
          onClick={() => void send({ type: "unsold" })}
        >
          Unsold
        </Button>
        <Button
          variant="outline"
          className={wrapLabel.md}
          disabled={!idle}
          loading={busy === "undo"}
          onClick={() => void send({ type: "undo" })}
          aria-label={undo?.full}
        >
          {undo ? undo.short : "Take off the block"}
        </Button>
      </div>
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="ghost"
            className={wrapLabel.md}
            disabled={!idle || paused}
            onClick={() => setCustom(true)}
          >
            Another amount
          </Button>
          <Button
            variant="ghost"
            className={wrapLabel.md}
            disabled={!idle}
            onClick={() => void send({ type: paused ? "resume" : "pause" })}
          >
            {paused ? "Resume" : "Pause"}
          </Button>
        </div>
        <p className="hidden text-xs text-muted-foreground [@media(pointer:fine)]:block">
          Keys: 1 to 9 take a team&apos;s bid, S sells, X passes, U takes the
          last thing back.
        </p>
      </div>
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
    </div>
  );
}

/** Between players: the last outcome, and who comes up next. */
function Between({
  tournamentId,
  pool,
  auction,
  live,
  summary,
  send,
  busy,
  onPlace,
}: {
  tournamentId: string;
  pool: PoolDoc | null;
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
  const mayUndo = live.undo !== null && busy === null;
  const mayDraw = rules.order !== "manual" && idle && anyLeft;

  // Between players the keys go on: U takes the sale back, N brings up
  // the next player, each only where its button would.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = consoleKeyOf(event);
      if (key?.kind === "undo" && mayUndo) void send({ type: "undo" });
      else if (key?.kind === "next" && mayDraw) void send({ type: "next" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mayDraw, mayUndo, send]);

  return (
    <>
      {live.last && (
        <section
          className={cn(cardSurface, "flex items-center gap-3 p-4")}
          aria-label="Last player"
          aria-live="polite"
        >
          <p className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
            {outcomeText(live.last, auction.teams, rules)}
          </p>
          <ShareSale
            tournamentId={tournamentId}
            auction={auction}
            last={live.last}
            player={
              pool?.players.find((p) => p.id === live.last?.player_id) ?? null
            }
          />
          {live.undo !== null && (
            <Button
              variant="outline"
              disabled={busy !== null}
              loading={busy === "undo"}
              onClick={() => void send({ type: "undo" })}
              aria-label={
                live.last.outcome === "sold"
                  ? `Undo the sale of ${live.last.name}`
                  : `Undo: bring ${live.last.name} back`
              }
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
          <SectionHeader
            id="next-heading"
            title="Next player"
            count={summary.waiting.length}
          />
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
                <span className="hidden [@media(pointer:fine)]:inline">
                  {" "}
                  Keys: N brings up the next player, U takes the last thing
                  back.
                </span>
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
            <ListCard role="list" aria-label="Players still to come">
              {waiting.map((player) => (
                <PlayerRow
                  key={player.id}
                  player={player}
                  rules={rules}
                  price={formatAmount(startingPrice(rules, player), rules, {
                    compact: true,
                  })}
                  trailing={
                    <Button
                      variant="soft"
                      size="sm"
                      disabled={!idle}
                      onClick={() => void next(player.id)}
                      aria-label={`Bring up ${player.name}`}
                    >
                      Bring up
                    </Button>
                  }
                />
              ))}
            </ListCard>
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
          aside={<span className={asideFigure}>{summary.unsold.length}</span>}
          defaultOpen={summary.waiting.length === 0}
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
                price={
                  rules.reoffer_unsold
                    ? `Back at ${formatAmount(startingPrice(rules, player, true), rules, { compact: true })}`
                    : undefined
                }
                // One action a row, so the name keeps its room. With
                // unsold players coming back that is bringing them back
                // (placing one is in the tools below); otherwise placing.
                trailing={
                  rules.reoffer_unsold ? (
                    <Button
                      variant="soft"
                      size="sm"
                      disabled={!idle}
                      onClick={() => void next(player.id)}
                      aria-label={`Bring back ${player.name} at ${formatAmount(startingPrice(rules, player, true), rules)}`}
                    >
                      Bring back
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => onPlace(player)}
                      aria-label={`Place ${player.name} in a team`}
                    >
                      Place
                    </Button>
                  )
                }
              />
            ))}
          </div>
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
  const [editingRules, setEditingRules] = useState(false);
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
      <Disclosure
        title="Big screen"
        below={
          <span className="text-xs text-muted-foreground">
            Projector, OBS or a stream
          </span>
        }
      >
        <div className="space-y-3 px-4 pb-4">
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
      {/* Each team's squad is a fold of its own: never one inside another. */}
      <SectionHeader title="Squads" count={summary.sold} className="pt-2" />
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
                  aria-label={`Put back ${player.name} in the pool`}
                >
                  Put back
                </Button>
              )
            : undefined
        }
      />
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
          {/* Rules can change on the day, between players: the bids on a
              player on the block were taken under the ones that stand. */}
          <Button
            variant="outline"
            disabled={open || busy !== null}
            onClick={() => setEditingRules(true)}
          >
            Change the rules
          </Button>
          <Button
            variant="outline"
            disabled={open || busy !== null}
            onClick={onFinish}
          >
            Finish the auction
          </Button>
        </div>
      )}
      {running && open && (
        <p className="text-xs text-muted-foreground">
          Sell or pass the player on the block to change the rules or finish.
        </p>
      )}
      {editingRules && (
        <RulesDialog
          tournamentId={tournamentId}
          rules={auction.rules}
          open
          onOpenChange={setEditingRules}
        />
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
  const { send, busy, notice } = useAuctionCommands(
    tournamentId,
    live,
    snap.refresh,
  );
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
      <EmptyState
        icon={Gavel}
        title="This tournament has no auction yet"
        description="Set one up from the tournament's Auction tab: the rules, the teams and the players to bid for."
        action={
          <Button asChild>
            <Link href={tab}>Set one up</Link>
          </Button>
        }
      />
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
    // On a laptop the player on the block takes the width; the rest keeps
    // the phone's column.
    <div className="space-y-4 lg:[&>*:not([data-wide])]:mx-auto lg:[&>*:not([data-wide])]:max-w-2xl">
      <AuctionStatusLine
        status={live?.status ?? auction.status}
        summary={summary}
      />
      {lost && (
        <Alert role="status" className="rounded-xl">
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            Reconnecting to the auction. What you see may be a moment old.
          </AlertDescription>
        </Alert>
      )}

      {!live || auction.status === "setup" ? (
        <StartCard
          tournamentId={tournamentId}
          auction={auction}
          summary={summary}
          send={send}
          busy={busy === "start"}
          backHref={tab}
        />
      ) : live.status === "finished" ? (
        <section className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
          <h2 className="text-base font-semibold text-foreground">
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
          notice={notice}
        />
      ) : (
        <Between
          tournamentId={tournamentId}
          pool={pool}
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
