"use client";

import { Gavel } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { saveAuctionRules } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { ActionsSheet } from "~/components/ds/actions-sheet";
import { ChoiceGroup, SearchField } from "~/components/ds/field";
import { TeamCrest } from "~/components/ds/avatar";
import { ListCard, SectionHeader } from "~/components/ds/list";
import { ScreenBar } from "~/components/ds/screen";
import { useConfirm } from "~/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { AIM_MS, AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
import { drawChoices, nextDraw, type DrawGroup } from "~/lib/auction/draw";
import { shortRefusal } from "~/lib/auction/errors";
import { formatAmount } from "~/lib/auction/format";
import { bidRefusal, nextBidOf } from "~/lib/auction/rules";
import {
  shortSquads,
  startingPrice,
  summarise,
  type AuctionSummary,
} from "~/lib/auction/summary";
import { teamCodeAmong } from "~/lib/auction/team-code";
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
import { useKeepConnectionWarm } from "~/lib/hooks/useKeepConnectionWarm";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { cn } from "~/lib/utils";
import { asideFigure, dockBleed, keyCap, wrapLabel } from "./classes";
import { CustomBidDialog } from "./custom-bid-dialog";
import {
  CommandNote,
  AuctionStatusLine,
  LotCard,
  PlayerRow,
  TeamList,
  fingerDown,
  outcomeText,
} from "./parts";
import { PlaceDialog } from "./place-dialog";
import { ShareSale } from "./share-sale";
import { ordersFor, RulesDialog } from "./rules-dialog";
import { attempt } from "./attempt";
import { useAim, type Aimed } from "./use-aim";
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

/** What a group of players who can come up is called. */
const GROUP_NAME: Record<Exclude<DrawGroup["kind"], "category">, string> = {
  uncategorised: "No category",
  everyone: "All players",
  unsold: "Unsold players",
};

const groupName = (group: DrawGroup): string =>
  group.kind === "category" ? group.name! : GROUP_NAME[group.kind];

/** What the button does, said in full: it names the group it draws from. */
function drawLabel(group: DrawGroup): string {
  if (group.kind === "category") return `Bring up a player from ${group.name}`;
  if (group.kind === "uncategorised")
    return "Bring up a player with no category";
  if (group.kind === "unsold") return "Bring back an unsold player";
  return "Bring up the next player";
}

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
  const choose = async (order: AuctionRules["order"]) => {
    if (saving || order === rules.order) return;
    setSaving(true);
    await attempt(() => saveAuctionRules(tournamentId, { order }));
    setSaving(false);
  };
  return (
    <div aria-busy={saving || undefined}>
      <ChoiceGroup
        legend="Who comes up next"
        name="start-order"
        options={ordersFor(rules)}
        value={rules.order}
        onChange={(order) => void choose(order)}
      />
    </div>
  );
}

/** Players listed before "Show all": a screenful, with the rest one tap away. */
const SHOWN = 8;

/** How long the docked buttons ignore a tap once their meaning changes. */
const SETTLE_MS = 700;

/**
 * Whether `value` changed within the last `ms`. The dock shows only the
 * buttons that can act, so a bid landing puts Sold where Unsold was: a tap
 * already on its way must not do the new thing.
 */
function useJustChanged(value: string, ms: number): boolean {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (settled === value) return;
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, settled, ms]);
  return settled !== value;
}

/** A keyboard's key on the button it presses; not on a touch screen. */
function KeyHint({ children }: { children: string }) {
  return (
    <kbd
      aria-hidden="true"
      className={cn(keyCap, "hidden shrink-0 pointer-fine:inline")}
    >
      {children}
    </kbd>
  );
}

/** The groups to choose from, each with how many are left in it. */
function GroupChoice({
  legend,
  choices,
  value,
  onChoose,
}: {
  legend: React.ReactNode;
  choices: DrawGroup[];
  value: string;
  onChoose: (id: string) => void;
}) {
  return (
    <ChoiceGroup
      legend={legend}
      name="next-from"
      value={value}
      onChange={onChoose}
      options={choices.map((g) => ({
        value: g.id,
        label: (
          <>
            {groupName(g)}{" "}
            <span className="font-score tabular-nums opacity-70">
              {g.players.length}
            </span>
          </>
        ),
      }))}
    />
  );
}

/**
 * Where the next player comes from is the auctioneer's choice, one tap
 * each time or left as it is, and the button names what it will do.
 */
function NextPlayer({
  choices,
  group,
  finished,
  onChoose,
  disabled,
  loading,
  settling,
  onNext,
}: {
  /** From `drawChoices`, as the engine draws. */
  choices: DrawGroup[];
  /** The one chosen (`nextDraw`). */
  group: DrawGroup;
  /** The category chosen before, now that nobody is left in it. */
  finished: string | null;
  onChoose: (id: string) => void;
  disabled: boolean;
  loading: boolean;
  settling: boolean;
  onNext: () => void;
}) {
  const count = group.players.length;
  return (
    <section
      aria-label="Next player"
      className={cn(
        cardSurface,
        "space-y-3 p-4 sm:p-5",
        settling && "pointer-events-none",
      )}
    >
      {finished && (
        <p className="wrap-break-word text-sm text-muted-foreground" role="status">
          Everyone in {finished} has come up.
        </p>
      )}
      {choices.length > 1 && (
        <GroupChoice
          legend="Next player from"
          choices={choices}
          value={group.id}
          onChoose={onChoose}
        />
      )}
      <Button
        size="lg"
        className={cn("w-full", wrapLabel.lg)}
        disabled={disabled}
        loading={loading}
        onClick={onNext}
        aria-describedby="next-odds"
      >
        {drawLabel(group)}
        <KeyHint>N</KeyHint>
      </Button>
      <p
        id="next-odds"
        className="text-center text-xs tabular-nums text-muted-foreground"
      >
        {count === 1 ? "1 player left" : `At random from ${count} players`}
      </p>
    </section>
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
      // A choice just tapped keeps the focus: nothing is typed in it.
      "input:not([type=radio]), textarea, select, [contenteditable], [role=dialog], [role=listbox]",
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
  onOther,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  disabled: boolean;
  onBid: (teamId: string, amount: number) => void;
  /** A bid that is not the next step. */
  onOther: () => void;
}) {
  const { rules } = auction;
  const amount = nextBidOf(rules, lot);
  return (
    <section aria-labelledby="bid-heading" className="@container space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="bid-heading"
          className="min-w-0 text-balance text-base font-semibold text-foreground"
        >
          Tap the team that bids{" "}
          <span className="whitespace-nowrap font-score tabular-nums">
            {formatAmount(amount, rules)}
          </span>
        </h2>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={disabled}
          onClick={onOther}
        >
          Other <span className="sr-only">amount</span>
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 max-lg:sm:grid-cols-3 lg:@md:grid-cols-3">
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
                "flex min-h-16 cursor-pointer select-none flex-col justify-center gap-0.5 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none",
                lot.team_id === team.id
                  ? "bg-primary-soft text-primary-soft-foreground ring-1 ring-primary/40"
                  : refusal
                    ? "bg-muted text-muted-foreground"
                    : "bg-card text-foreground shadow-soft ring-1 ring-border/50 hover:bg-accent",
                disabled && !refusal && "opacity-50",
              )}
            >
              <span className="flex w-full items-start gap-1.5 text-sm font-semibold">
                {/* Its photo, when it has one: letters would only repeat
                    the name beside them. */}
                {team.logo_url && (
                  <TeamCrest
                    name={team.name}
                    shortName={team.short_name}
                    logoUrl={team.logo_url}
                    size="xs"
                    className="-my-0.5"
                  />
                )}
                <span className="line-clamp-2 min-w-0 flex-1 wrap-break-word">
                  {team.name}
                </span>
                {index < 9 && <KeyHint>{String(index + 1)}</KeyHint>}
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

/** Nothing moves until it resumes: said once, with the way on. */
function PausedCard({
  send,
  busy,
}: {
  send: Send;
  busy: AuctionAction["type"] | null;
}) {
  return (
    <section className={cn(cardSurface, "flex items-center gap-3 p-4")}>
      <p className="min-w-0 flex-1 text-sm text-muted-foreground">
        The auction is paused.
      </p>
      <Button
        loading={busy === "resume"}
        disabled={busy !== null}
        onClick={() => void send({ type: "resume" })}
      >
        Resume
      </Button>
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
  aim,
  settling,
  teamList,
}: {
  lot: LiveLot;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  seconds: number | null;
  send: Send;
  busy: AuctionAction["type"] | null;
  notice: CommandNotice | null;
  /** On who holds the player at what: each button here follows from it. */
  aim: Aimed;
  /** The buttons have just changed: a tap now was meant for the old ones. */
  settling: boolean;
  /** Every team and its squad: under the controls. */
  teamList: React.ReactNode;
}) {
  // What the docked buttons send is said beside them (a weak signal, a
  // refusal), where the auctioneer is looking.
  const send = useCallback<Send>(
    (action, options) => sendAny(action, { inline: true, ...options }),
    [sendAny],
  );
  const { onPressIn, mayGo } = aim;
  /** Sends what a button said when the finger came down on it, or nothing. */
  const tap = useCallback(
    (action: AuctionAction) => {
      if (mayGo() === "go") void send(action);
    },
    [mayGo, send],
  );
  const [custom, setCustom] = useState(false);
  const { rules } = auction;
  const paused = live.status === "paused";
  const leader = auction.teams.find((t) => t.id === lot.team_id) ?? null;
  const idle = busy === null;
  // What Undo takes back, said on the button: "Undo LIO 300 pts".
  const last = lot.bids > 0 ? lot.recent[lot.recent.length - 1] : undefined;
  const lastTeam = auction.teams.find((t) => t.id === last?.team_id);
  const undo =
    last && lastTeam
      ? {
          what: `${teamCodeAmong(lastTeam, auction.teams)} ${formatAmount(last.amount, rules, { compact: true })}`,
          full: `Undo the ${formatAmount(last.amount, rules)} bid by ${lastTeam.name}`,
        }
      : lot.bids > 0
        ? { what: "last bid", full: "Undo last bid" }
        : null;
  // The last tap was meant for what stood there before.
  const now =
    leader && lot.amount !== null
      ? `${leader.name} at ${formatAmount(lot.amount, rules)}`
      : lot.name;
  const again = aim.missed ? `Now ${now}. Tap again` : null;

  // Keys do what the buttons do, under the same conditions: a key for a
  // greyed-out button does nothing, nor one for the docked ones at rest.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = consoleKeyOf(event);
      if (!key || !idle || (settling && key.kind !== "bid")) return;
      onPressIn();
      if (key.kind === "undo") tap({ type: "undo" });
      else if (key.kind === "sell" && leader) tap({ type: "sell" });
      else if (key.kind === "unsold" && lot.bids === 0) {
        tap({ type: "unsold" });
      } else if (key.kind === "bid" && !paused) {
        const team = auction.teams[key.team];
        const total = live.teams.find((t) => t.id === team?.id);
        const amount = nextBidOf(rules, lot);
        if (team && total && bidRefusal(rules, lot, total, amount) === null) {
          tap({ type: "bid", team_id: team.id, amount });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    auction.teams,
    idle,
    leader,
    live.teams,
    lot,
    onPressIn,
    paused,
    rules,
    settling,
    tap,
  ]);

  return (
    // On a laptop the player and their figures sit beside the controls, so
    // the auctioneer can read them out while taking bids. On a phone the
    // teams to tap follow the player, and what ends the lot stays docked at
    // the bottom of the screen.
    <div
      data-wide
      className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6"
    >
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
      <div className="max-lg:contents lg:space-y-4" {...fingerDown(aim)}>
        {paused ? (
          <PausedCard send={send} busy={busy} />
        ) : (
          <TeamBidButtons
            lot={lot}
            auction={auction}
            live={live}
            disabled={!idle}
            onBid={(team_id, amount) => tap({ type: "bid", team_id, amount })}
            onOther={() => setCustom(true)}
          />
        )}
        {/* Only what can be done: with a bid standing, sell or take the
            bid back; with none, pass the player or take them off. */}
        <div
          className={cn(
            "flex flex-col gap-2 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:border-t max-lg:border-border max-lg:bg-background/95 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:pt-3 max-lg:backdrop-blur-sm",
            // The bar still takes the tap: let through, it would land on a
            // team's button behind the bar and be a bid.
            settling && "[&_button]:pointer-events-none",
            dockBleed,
            "lg:mx-0 lg:px-0",
          )}
        >
          {/* Undo and Sold stay where they are for it: the docked bar grows
              upwards, on a laptop it comes in under them. */}
          <CommandNote
            notice={notice}
            again={again}
            className="lg:order-last"
          />
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
            <Button
              variant="outline"
              size="lg"
              className={cn(wrapLabel.lg, "h-full px-3")}
              disabled={!idle}
              loading={busy === "undo"}
              onClick={() => tap({ type: "undo" })}
              aria-label={undo?.full ?? "Undo: take them off the block"}
            >
              <span className="leading-tight">
                Undo{" "}
                {undo && (
                  <span className="block text-xs font-medium text-muted-foreground lg:inline lg:text-sm">
                    {undo.what}
                  </span>
                )}
              </span>
              <KeyHint>U</KeyHint>
            </Button>
            {leader && lot.amount !== null ? (
              <Button
                size="lg"
                className={cn(wrapLabel.lg, "h-full")}
                disabled={!idle}
                loading={busy === "sell"}
                onClick={() => tap({ type: "sell" })}
              >
                <span>
                  Sold to {leader.name} for {formatAmount(lot.amount, rules)}
                </span>
                <KeyHint>S</KeyHint>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="lg"
                className={cn(wrapLabel.lg, "h-full")}
                disabled={lot.bids > 0 || !idle}
                loading={busy === "unsold"}
                onClick={() => tap({ type: "unsold" })}
              >
                Unsold
                <KeyHint>X</KeyHint>
              </Button>
            )}
          </div>
        </div>
        {teamList}
      </div>
      {custom && (
        <CustomBidDialog
          open
          onOpenChange={setCustom}
          lot={lot}
          rules={rules}
          teams={auction.teams}
          totals={live.teams}
          // Answered in a toast: the bar is behind the window.
          onBid={(team_id, amount) => sendAny({ type: "bid", team_id, amount })}
        />
      )}
    </div>
  );
}

/** Between players: the last outcome, and who comes up next. */
function Between({
  from,
  onFrom,
  tournamentId,
  pool,
  auction,
  live,
  summary,
  send,
  busy,
  onPlace,
  settling,
}: {
  tournamentId: string;
  pool: PoolDoc | null;
  auction: AuctionDoc;
  live: LiveDoc;
  summary: AuctionSummary;
  send: Send;
  busy: AuctionAction["type"] | null;
  onPlace: (player: PoolPlayer) => void;
  /** The player has just left the block: a second tap must not pick one. */
  settling: boolean;
  /** The group chosen on this screen, kept from one player to the next. */
  from: string | null;
  onFrom: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const { rules } = auction;
  const paused = live.status === "paused";
  const idle = busy === null && !paused;
  const q = query.trim().toLowerCase();
  const anyLeft =
    summary.waiting.length > 0 ||
    (rules.reoffer_unsold && summary.unsold.length > 0);
  const drawn = rules.order !== "manual";
  const choices = useMemo(() => {
    const unsold = summary.unsold.map((u) => u.player);
    const out = new Set(unsold.map((p) => p.id));
    return drawChoices(
      // Picking by hand, the unsold have their own list below.
      drawn ? rules : { ...rules, reoffer_unsold: false },
      [...summary.waiting, ...unsold],
      () => false,
      (id) => out.has(id),
    );
  }, [rules, summary, drawn]);
  // Chosen here, else where the last player was drawn from (after a
  // reload, or on another organiser's phone), else by the rules' order.
  const wanted = from ?? live.draw_from;
  const group = nextDraw(rules.order, choices, wanted);
  const groupId = group?.id ?? null;
  const finished =
    group && group.id !== wanted
      ? (rules.categories.find((c) => c.id === wanted)?.name ?? null)
      : null;
  // The list follows the choice; a search looks through everyone.
  const inGroup = group && group.kind !== "unsold" ? group.players : [];
  const waiting = q
    ? summary.waiting.filter((p) => p.name.toLowerCase().includes(q))
    : inGroup;
  const next = (player_id: string) => send({ type: "next", player_id });
  const listed = q || all ? waiting : waiting.slice(0, SHOWN);
  const mayUndo = live.undo !== null && busy === null;
  // Null: nothing to draw, or not now. It is what the button and N send.
  const drawFrom = drawn && idle ? groupId : null;

  // Between players the keys go on: U takes the sale back, N brings up
  // the next player, each only where its button would.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = consoleKeyOf(event);
      if (key?.kind === "undo" && mayUndo) void send({ type: "undo" });
      else if (key?.kind === "next" && drawFrom !== null) {
        onFrom(drawFrom);
        void send({ type: "next", from: drawFrom });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawFrom, mayUndo, onFrom, send]);

  // Everyone still to come: the whole row brings that player up.
  const pick = (
    <>
      {summary.waiting.length > SHOWN && (
        <SearchField
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find any player"
          aria-label="Find a player still to come"
          autoCorrect="off"
        />
      )}
      {listed.length > 0 && (
        <ListCard
          columns
          role="list"
          aria-label="Players still to come"
          className={cn(settling && "pointer-events-none")}
        >
          {listed.map((player) => (
            <PlayerRow
              key={player.id}
              player={player}
              rules={rules}
              brief
              onClick={() => void next(player.id)}
              label={`Bring up ${player.name}`}
              disabled={!idle}
              trailing={
                <span className="font-score text-sm font-semibold tabular-nums text-foreground">
                  {formatAmount(startingPrice(rules, player), rules, {
                    compact: true,
                  })}
                </span>
              }
            />
          ))}
        </ListCard>
      )}
      {listed.length < waiting.length && (
        <Button variant="ghost" className="w-full" onClick={() => setAll(true)}>
          Show all {waiting.length} players
        </Button>
      )}
      {q && waiting.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nobody still to come matches “{query.trim()}”.
        </p>
      )}
    </>
  );

  return (
    <>
      {live.last && (
        <section
          className={cn(cardSurface, "flex items-center gap-3 p-4")}
          aria-label="Last player"
          aria-live="polite"
        >
          <p className="min-w-0 flex-1 wrap-break-word text-sm font-medium text-foreground">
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

      {paused && <PausedCard send={send} busy={busy} />}

      {!anyLeft ? (
        <Note>
          Every player has come up. Finish the auction from the ⋯ menu.
        </Note>
      ) : drawn ? (
        <>
          {group && (
            <NextPlayer
              choices={choices}
              group={group}
              finished={finished}
              onChoose={onFrom}
              disabled={!idle}
              loading={busy === "next"}
              settling={settling}
              onNext={() => {
                onFrom(group.id);
                void send({ type: "next", from: group.id });
              }}
            />
          )}
          {inGroup.length > 0 && (
            <Disclosure
              title="Or pick a player"
              aside={<span className={asideFigure}>{inGroup.length}</span>}
            >
              <div className="space-y-3 border-t border-border p-3">{pick}</div>
            </Disclosure>
          )}
        </>
      ) : (
        <section aria-labelledby="next-heading" className="space-y-3">
          <SectionHeader
            id="next-heading"
            title="Tap the next player"
            count={summary.waiting.length}
          />
          {group && choices.length > 1 && (
            <GroupChoice
              legend={<span className="sr-only">Show players from</span>}
              choices={choices}
              value={group.id}
              onChoose={onFrom}
            />
          )}
          {pick}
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
            className={cn(
              "divide-y divide-border border-t border-border",
              settling && "pointer-events-none",
            )}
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
                // (placing one is behind the ⋯ button); otherwise placing.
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

/** What the projector shows, and the way to put it there. */
function BigScreenDialog({
  tournamentId,
  screen,
  send,
  busy,
  onClose,
}: {
  tournamentId: string;
  screen: AuctionScreen;
  send: Send;
  busy: AuctionAction["type"] | null;
  onClose: () => void;
}) {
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Big screen</DialogTitle>
          <DialogDescription>
            For a projector, OBS or a stream.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <ChoiceGroup
            legend="What it shows"
            name="auction-screen"
            options={SCREENS}
            value={screen}
            onChange={(next) => {
              if (busy === null) void send({ type: "screen", screen: next });
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a
                href={`/overlay/auction/${tournamentId}?bg=night`}
                target="_blank"
                rel="noreferrer"
              >
                Open the big screen
              </a>
            </Button>
            <Button variant="outline" onClick={() => void copyScreenLink()}>
              Copy its link
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * What the auctioneer needs now and then, behind one button: the pause,
 * the big screen, fixes and the end. While a player is on the block only
 * the first two act, and it says why.
 */
function Tools({
  tournamentId,
  auction,
  live,
  send,
  busy,
  onPlace,
  onFinish,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  live: LiveDoc;
  send: Send;
  busy: AuctionAction["type"] | null;
  onPlace: () => void;
  onFinish: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"screen" | "rules" | null>(null);
  const running = live.status === "live" || live.status === "paused";
  const blocked = live.lot !== null || busy !== null;
  // What was chosen opens a dialog of its own once the menu has closed.
  const chosen = useRef<(() => void) | null>(null);
  const pick = (then: () => void) => {
    chosen.current = then;
    setOpen(false);
  };
  return (
    <>
      <ActionsSheet
        title="Auction tools"
        label="Auction tools"
        open={open}
        onOpenChange={setOpen}
        onClosed={() => {
          const then = chosen.current;
          chosen.current = null;
          then?.();
        }}
      >
        {running && (
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => {
              setOpen(false);
              void send({
                type: live.status === "paused" ? "resume" : "pause",
              });
            }}
          >
            {live.status === "paused" ? "Resume" : "Pause"}
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => pick(() => setDialog("screen"))}
        >
          Big screen
        </Button>
        {running && (
          <>
            <Button
              variant="outline"
              disabled={blocked}
              onClick={() => pick(onPlace)}
            >
              Place a player in a team
            </Button>
            {/* Rules can change on the day, between players: the bids on a
                player on the block were taken under the ones that stand. */}
            <Button
              variant="outline"
              disabled={blocked}
              onClick={() => pick(() => setDialog("rules"))}
            >
              Change the rules
            </Button>
            <Button
              variant="outline"
              disabled={blocked}
              onClick={() => pick(onFinish)}
            >
              Finish the auction
            </Button>
          </>
        )}
        {running && live.lot !== null && (
          <p className="text-xs text-muted-foreground">
            The last three wait until this player is sold or passed.
          </p>
        )}
      </ActionsSheet>
      {dialog === "screen" && (
        <BigScreenDialog
          tournamentId={tournamentId}
          screen={live.screen}
          send={send}
          busy={busy}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "rules" && (
        <RulesDialog
          tournamentId={tournamentId}
          rules={auction.rules}
          categoriesHref={`/tournaments/${tournamentId}?tab=auction&part=categories`}
          open
          onOpenChange={(next) => !next && setDialog(null)}
        />
      )}
    </>
  );
}

export function AuctionConsole({
  tournamentId,
  title,
  initial,
  serverNow,
}: {
  tournamentId: string;
  /** The tournament's name, in the screen's bar. */
  title: string;
  initial: AuctionData;
  /** The server's clock when the page was rendered. */
  serverNow: number;
}) {
  const snap = useAuction(tournamentId, initial, {
    keepAwake: true,
    serverNow,
  });
  const { auction, pool, results, live } = snap;
  const { send, busy, own, notice } = useAuctionCommands(
    tournamentId,
    live,
    snap.refresh,
  );
  const lot = live?.lot ?? null;
  const cameUp = useJustChanged(`${lot?.seq ?? ""}`, SETTLE_MS);
  // An owner's bid from their phone changes what the buttons do: a tap
  // meant for what stood there before is not sent.
  const aim = useAim(lot ? `${lot.seq}:${lot.team_id}:${lot.amount}` : "", {
    rest: lot?.bids === 0 ? AIM_NEW_PLAYER_MS : AIM_MS,
    // A sale undone brings its player back up: other keys lie there now.
    own: own === "bid" || (own === "undo" && !cameUp),
    busy,
  });
  const seconds = useCountdown(lot?.deadline, snap.offset);
  useWakeLock(live?.status === "live");
  // The first tap after a long talk between two players must not wait.
  useKeepConnectionWarm(live?.status === "live");
  useAutoClose(auction, live, seconds, send, true);
  const summary = useMemo(
    () => (auction ? summarise(auction, pool, results, live) : null),
    [auction, pool, results, live],
  );
  const [ask, confirmDialog] = useConfirm();
  const [placing, setPlacing] = useState<PoolPlayer | "choose" | null>(null);
  // The group chosen here, and the order it was chosen under: once the
  // order changes it no longer counts.
  const [chosen, setChosen] = useState<{ id: string; order: string } | null>(
    null,
  );
  const order = auction?.rules.order ?? "manual";
  const chooseFrom = useCallback(
    (id: string) => setChosen({ id, order }),
    [order],
  );
  const tab = `/tournaments/${tournamentId}?tab=auction`;
  // Who is on the block, and whether anyone has bid: when either changes,
  // the buttons under the thumb do something else.
  const settling = useJustChanged(
    `${lot?.seq ?? ""}:${(lot?.bids ?? 0) > 0}`,
    SETTLE_MS,
  );
  // A player picked from far down the list, or sold with the squads open:
  // the next step starts at the top, with the player and the teams to tap.
  const onBlock = lot?.seq ?? null;
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }, [onBlock]);

  const bar = (action?: React.ReactNode) => (
    <ScreenBar
      title={title}
      backHref={tab}
      backLabel="Back to the tournament"
      action={action}
    />
  );

  if (!auction || !summary) {
    return (
      <div className="space-y-4">
        {bar()}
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
      </div>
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
    const left = summary.waiting.length;
    const ok = await ask({
      title: "Finish the auction?",
      description: [
        left > 0 &&
          `${left} ${left === 1 ? "player has" : "players have"} not come up.`,
        shortSquads(summary.teams, auction.rules),
        "You can reopen the auction later.",
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: "Finish",
    });
    if (ok) await send({ type: "finish" });
  };

  // While players come up, the screen takes a laptop's width.
  const bidding =
    !!live && auction.status !== "setup" && live.status !== "finished";
  const teamList = (
    <TeamList
      summary={summary}
      rules={auction.rules}
      leaderId={live?.lot?.team_id ?? null}
      action={
        (live?.status === "live" || live?.status === "paused") && !live.lot
          ? (player) => (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => void release(player)}
                aria-label={`Put back ${player.name} in the pool`}
              >
                Put back
              </Button>
            )
          : undefined
      }
    />
  );
  return (
    // On a laptop the player on the block takes the width; the rest keeps
    // the phone's column.
    <div className="@container/console space-y-4 lg:[&>*:not([data-wide])]:mx-auto lg:[&>*:not([data-wide])]:max-w-2xl">
      <div data-wide={bidding ? "" : undefined} className="space-y-4">
        {bar(
          live && auction.status !== "setup" && (
            <Tools
              tournamentId={tournamentId}
              auction={auction}
              live={live}
              send={send}
              busy={busy}
              onPlace={() => setPlacing("choose")}
              onFinish={() => void finish()}
            />
          ),
        )}
        <AuctionStatusLine
          status={live?.status ?? auction.status}
          summary={summary}
          line={snap.status}
        />
      </div>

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
          // Another amount goes with the player it was opened for.
          key={live.lot.seq}
          lot={live.lot}
          auction={auction}
          live={live}
          summary={summary}
          seconds={seconds}
          send={send}
          busy={busy}
          notice={notice}
          aim={aim}
          settling={settling}
          teamList={teamList}
        />
      ) : (
        // Given the width, the teams stand beside the players to pick from.
        <div
          data-wide
          className="space-y-4 lg:@max-4xl/console:mx-auto lg:@max-4xl/console:max-w-2xl @4xl/console:grid @4xl/console:grid-cols-[minmax(0,1fr)_24rem] @4xl/console:items-start @4xl/console:gap-6 @4xl/console:space-y-0"
        >
          <div className="min-w-0 space-y-4">
            <Between
              tournamentId={tournamentId}
              pool={pool}
              auction={auction}
              live={live}
              summary={summary}
              send={send}
              busy={busy}
              onPlace={setPlacing}
              settling={settling}
              from={chosen?.order === order ? chosen.id : null}
              onFrom={chooseFrom}
            />
          </div>
          {teamList}
        </div>
      )}

      {live?.status === "finished" && teamList}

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
