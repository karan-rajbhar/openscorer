import { ChevronDown, ExternalLink, Star, WifiOff } from "lucide-react";
import Link from "next/link";
import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { cardSurface } from "~/components/ds/card";
import { Chip, LiveChip } from "~/components/ds/chip";
import { ListCard, ListRow } from "~/components/ds/list";
import { StatTile } from "~/components/ds/stat-tile";
import { FigureGrid } from "~/components/players/player-profile";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { formatAmount } from "~/lib/auction/format";
import { teamCodeAmong } from "~/lib/auction/team-code";
import {
  categoryOf,
  describePlayer,
  playerFigures,
  statsLine,
  type AuctionSummary,
} from "~/lib/auction/summary";
import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import { playerPath } from "~/lib/player-ref";
import { standingAfter } from "~/lib/auction/rules";
import type {
  AuctionRules,
  AuctionStatus,
  AuctionTeam,
  LiveLast,
  LiveLot,
  LiveTeam,
  PoolPlayer,
} from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import type { Aimed } from "./use-aim";
import type { AuctionSnapshot, CommandNotice } from "./use-auction";
import { useLoadedPhoto } from "./use-photos";

/**
 * The pieces the auctioneer's screen and the public board share, so both
 * show the player on the block, the purses and the squads the same way.
 * Presentational: plain props, no data of their own. Built from the house
 * list (`ListCard`, `ListRow`): a name is the last thing to be cut, chips
 * sit on the line under it, and an amount is a figure (`font-score`).
 */

/** An amount at the end of a row, with a word under it when it needs one. */
function Figure({
  children,
  unit,
}: {
  children: React.ReactNode;
  unit?: string;
}) {
  return (
    <>
      <span className="block font-score text-sm font-semibold tabular-nums text-foreground">
        {children}
      </span>
      {unit && (
        <span className="block text-xs text-muted-foreground">{unit}</span>
      )}
    </>
  );
}

/** One row of a list card that is a real list (`role="list"` on the card). */
function Item({ children }: { children: React.ReactNode }) {
  return <div role="listitem">{children}</div>;
}

/** The server does not answer: an old price must not look live. */
export const lineDown = (status: AuctionSnapshot["status"]) =>
  status === "connecting" || status === "error";

/**
 * Where the auction stands and its counts, the same on every screen. `line`,
 * for the auctioneer: that it is down is said in the place of "Auction live",
 * as a note that comes and goes would move the keys below it under a finger.
 */
export function AuctionStatusLine({
  status,
  summary,
  line = "connected",
}: {
  status: AuctionStatus;
  summary: Pick<AuctionSummary, "sold" | "unsold" | "waiting">;
  line?: AuctionSnapshot["status"];
}) {
  // What has finished does not get old.
  const said = lineDown(line) && status !== "finished" ? "down" : status;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {said === "down" && <Chip role="status">Reconnecting</Chip>}
      {said === "live" && <LiveChip label="Auction live" />}
      {said === "paused" && <Chip tone="warning">Paused</Chip>}
      {said === "finished" && <Chip>Finished</Chip>}
      {said === "setup" && <Chip tone="primary">Not started</Chip>}
      <span className="text-sm text-muted-foreground">
        {status === "setup"
          ? [
              `${summary.waiting.length} ${summary.waiting.length === 1 ? "player" : "players"}`,
              summary.sold > 0 && `${summary.sold} placed`,
            ]
              .filter(Boolean)
              .join(" · ")
          : `${summary.sold} placed · ${summary.unsold.length} unsold · ${summary.waiting.length} ${status === "finished" ? "not auctioned" : "to come"}`}
      </span>
    </div>
  );
}

/** The seconds left on the lot's clock: a plain figure, never a pulse. */
function Clock({ seconds }: { seconds: number }) {
  return (
    <p
      className="ml-auto shrink-0 text-right"
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <span className="font-score text-2xl font-semibold tabular-nums text-foreground">
        {seconds}
      </span>
      <span className="block text-xs text-muted-foreground">seconds</span>
    </p>
  );
}

/**
 * The four figures a player is picked for, as the profile's tiles, in one
 * row: two to a row on the smallest phones and in a laptop's column too
 * narrow for the larger tiles, where four would squeeze them.
 */
function KeyFigures({ player }: { player: PoolPlayer | null }) {
  const figures = player ? playerFigures(player) : null;
  if (!figures) {
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        {player ? statsLine(player) : "No figures for this player"}
      </p>
    );
  }
  return (
    <div className="@container mt-3">
      <div
        role="group"
        aria-label="Career figures"
        className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-4 min-[360px]:gap-1.5 sm:gap-2 lg:@max-lg:grid-cols-2"
      >
        {figures.key.map(([label, value]) => (
          <StatTile key={label} compact label={label} value={value} />
        ))}
      </div>
    </div>
  );
}

export function LotCard({
  lot,
  player,
  rules,
  teams,
  totals = [],
  seconds,
  paused = false,
  narrow = false,
  wanted = false,
}: {
  lot: LiveLot;
  player: PoolPlayer | null;
  rules: AuctionRules;
  teams: AuctionTeam[];
  /** Each team's totals (`live.teams`): what a sale now would leave. */
  totals?: readonly LiveTeam[];
  /**
   * The auctioneer's: half the screen from laptops up, beside the
   * controls, and short on a phone, above them.
   */
  narrow?: boolean;
  /** On the viewer's own shortlist: said beside the player's number. */
  wanted?: boolean;
  /** Seconds left on the clock; null when none runs. */
  seconds: number | null;
  paused?: boolean;
}) {
  const leader = teams.find((team) => team.id === lot.team_id) ?? null;
  const held = totals.find((team) => team.id === lot.team_id);
  const after =
    held && lot.amount !== null ? standingAfter(rules, held, lot.amount) : null;
  const role = playingRoleLabel(player?.role);
  const detail = player
    ? playerDetailLine({
        batting_hand: player.batting_hand as never,
        bowling_style: player.bowling_style as never,
      })
    : "";
  const category = categoryOf(rules, lot.category_id)?.name;
  const avatar = useLoadedPhoto(player?.avatar_url);
  // Where their whole record is: none for a player the pool no longer has.
  const profile =
    player && player.id === lot.player_id ? playerPath(player) : null;
  // The auctioneer's phone keeps the room for the teams to tap.
  const photo = cn(
    "ring-4 ring-muted",
    narrow
      ? "max-lg:h-14 max-lg:w-14 max-lg:text-lg lg:h-24 lg:w-24 lg:text-2xl"
      : "sm:h-24 sm:w-24 sm:text-2xl",
  );
  return (
    <section
      aria-label="On the block"
      className={cn(cardSurface, "p-4 sm:p-5")}
    >
      {/* After the profile's header: who they are on the left, their
          photo large on the right. */}
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">
            Player {lot.seq}
            {category ? ` · ${category}` : ""}
            {lot.reoffer ? " · back from the unsold list" : ""}
            {wanted && (
              <>
                {" · "}
                <span className="whitespace-nowrap font-medium text-link">
                  <Star
                    className="mr-1 inline h-3 w-3 fill-current align-[-0.1em]"
                    aria-hidden="true"
                  />
                  On your shortlist
                </span>
              </>
            )}
          </p>
          <h2
            className={cn(
              "mt-0.5 text-balance wrap-break-word text-2xl font-semibold leading-tight tracking-tight text-foreground",
              narrow && "max-lg:text-xl",
            )}
          >
            {profile ? (
              // Their whole record, in a tab of its own: the board stays
              // open behind it, and so does the bidding.
              <Link
                href={profile}
                target="_blank"
                rel="noopener"
                className="rounded-sm decoration-2 underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                {lot.name}
                <ExternalLink
                  className="ml-1.5 inline h-4 w-4 align-baseline text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="sr-only"> (their profile, in a new tab)</span>
              </Link>
            ) : (
              lot.name
            )}
          </h2>
          {(role || detail) && (
            <p className="mt-1 text-sm text-muted-foreground">
              {role && (
                <span className="font-medium text-foreground">{role}</span>
              )}
              {role && detail ? " · " : ""}
              {detail}
            </p>
          )}
        </div>
        {profile ? (
          // The photo opens the profile too; the name is the link read out.
          <Link
            href={profile}
            target="_blank"
            rel="noopener"
            tabIndex={-1}
            aria-hidden="true"
            className="shrink-0 rounded-full"
          >
            <Avatar name={lot.name} src={avatar} size="xl" className={photo} />
          </Link>
        ) : (
          <Avatar name={lot.name} src={avatar} size="xl" className={photo} />
        )}
      </div>

      <KeyFigures player={player} />
      <MoreFigures player={player} />

      {/* The bid, who holds it and the clock share a line where there is
          room; on a narrow phone, or with a large amount, they wrap. */}
      <div
        className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-border pt-3"
        aria-live="polite"
      >
        <div className="shrink-0">
          <p className="text-xs text-muted-foreground">
            {lot.amount === null ? "Base price" : "Current bid"}
          </p>
          <p className="font-score text-3xl font-semibold tabular-nums text-foreground sm:text-4xl">
            {formatAmount(lot.amount ?? lot.base, rules)}
          </p>
        </div>
        {leader ? (
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Held by</p>
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <TeamCrest
                name={leader.name}
                shortName={leader.short_name}
                logoUrl={leader.logo_url}
                size="xs"
              />
              <span className="truncate">{leader.name}</span>
            </p>
            {after && (
              <p className="text-xs text-muted-foreground">
                <span className="font-score font-medium tabular-nums text-foreground">
                  {formatAmount(after.left, rules)}
                </span>{" "}
                left if sold now
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No bid yet</p>
        )}
        {paused ? (
          <Chip tone="warning" className="ml-auto">
            Paused
          </Chip>
        ) : (
          seconds !== null && <Clock seconds={seconds} />
        )}
      </div>

      {lot.recent.length > 1 && (
        <ol aria-label="Latest bids" className="mt-3 flex flex-wrap gap-1.5">
          {lot.recent.map((bid, i) => {
            const team = teams.find((t) => t.id === bid.team_id);
            return (
              <li key={`${i}-${bid.amount}`}>
                <Chip
                  tone={i === lot.recent.length - 1 ? "primary" : "neutral"}
                >
                  <span>
                    {team ? teamCodeAmong(team, teams) : "Team"}{" "}
                    <span className="font-score tabular-nums">
                      {formatAmount(bid.amount, rules, { compact: true })}
                    </span>
                  </span>
                </Chip>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/**
 * The rest of the player's figures, inside their card: one tap under the
 * key figures opens batting, bowling and fielding in place, with the way to
 * their profile. One place for everything a player has done, kept compact
 * until asked for. Nothing for a player with no matches (the card says so).
 */
function MoreFigures({ player }: { player: PoolPlayer | null }) {
  const figures = player ? playerFigures(player) : null;
  if (!player || !figures || figures.groups.length === 0) return null;
  return (
    <details className="group mt-2 rounded-xl bg-muted/50">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          All figures{" "}
          <span className="font-normal text-muted-foreground">
            · {figures.groups.map((g) => g.title).join(", ")}
          </span>
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-4 px-3 pb-3 pt-1">
        {figures.groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {group.title}
            </h3>
            <FigureGrid figures={group.figures} className="max-sm:grid-cols-2! [&>div]:bg-card" />
          </section>
        ))}
      </div>
    </details>
  );
}

/** While the line to the server is down, over what may be old by then. */
export function LineNote({ status }: { status: AuctionSnapshot["status"] }) {
  if (!lineDown(status)) return null;
  return (
    <Alert role="status" className="rounded-xl">
      <WifiOff className="h-4 w-4" aria-hidden="true" />
      <AlertDescription>
        Reconnecting to the auction. What you see may be a moment old.
      </AlertDescription>
    </Alert>
  );
}

/**
 * A tap slow to get through, or why it was refused, said beside the docked
 * buttons that sent it (`useAuctionCommands`' notice). `again` goes before
 * it: the last tap was not sent, as the button changed under it (`useAim`).
 */
export function CommandNote({
  notice,
  again = null,
  className,
}: {
  notice: CommandNotice | null;
  again?: string | null;
  className?: string;
}) {
  const text = again ?? notice?.text;
  if (!text) return null;
  const refused = again === null && notice?.tone === "error";
  return (
    <p
      role={refused || again !== null ? "alert" : "status"}
      className={cn(
        "rounded-lg px-3 py-2 text-sm font-medium",
        refused
          ? "bg-destructive/10 text-destructive"
          : "bg-warning/10 text-warning",
        className,
      )}
    >
      {text}
    </p>
  );
}

/**
 * For the part around the buttons that `useAim` guards, as a greyed-out one
 * is told of no finger. A key held down repeats, but it came down once; any
 * other key than these two presses no button.
 */
export const fingerDown = ({ onPressIn }: Pick<Aimed, "onPressIn">) => ({
  onPointerDown: onPressIn,
  onKeyDown: ({ key, repeat }: React.KeyboardEvent) => {
    if (!repeat && (key === "Enter" || key === " ")) onPressIn();
  },
});

/** "Asha sold to Lions for 1,200 pts", or that nobody bid. */
export function outcomeText(
  last: LiveLast,
  teams: AuctionTeam[],
  rules: AuctionRules,
): string {
  if (last.outcome === "unsold") return `${last.name} went unsold`;
  const team = teams.find((t) => t.id === last.team_id);
  return `${last.name} sold to ${team?.name ?? "a team"} for ${formatAmount(last.price ?? 0, rules)}`;
}

/**
 * Every team, one row each: what it has left, how many players it has and
 * the most it may bid. A tap opens its squad in place, with what each
 * player cost, so a team is on the screen once.
 */
export function TeamList({
  summary,
  rules,
  leaderId = null,
  mine = [],
  columns = false,
  narrow = false,
  action,
}: {
  summary: AuctionSummary;
  rules: AuctionRules;
  /** The team holding the bid. */
  leaderId?: string | null;
  /** Teams the viewer bids for. */
  mine?: string[];
  /** On a page of its own width: two teams beside each other. */
  columns?: boolean;
  /**
   * In a dialog, for what each team has: its purse goes under its name, which
   * needs the width, and what it may still bid is left out.
   */
  narrow?: boolean;
  /** A control beside a player (the auctioneer's "Put back"). */
  action?: (player: { id: string; name: string }) => React.ReactNode;
}) {
  return (
    <ListCard columns={columns ? "wide" : false} role="list" aria-label="Teams">
      {summary.teams.map(({ team, players, standing }) => {
        const left = formatAmount(standing.left, rules);
        const count = `${standing.count} of ${rules.max_squad} players`;
        const row = (
          <ListRow
            selected={mine.includes(team.id)}
            leading={
              <TeamCrest
                name={team.name}
                shortName={team.short_name}
                logoUrl={team.logo_url}
                size="sm"
                // Its tint can be the highlighted row's own.
                className={cn(mine.includes(team.id) && "ring-2 ring-card")}
              />
            }
            title={
              narrow ? (
                <span className="whitespace-normal wrap-break-word">
                  {team.name}
                </span>
              ) : (
                team.name
              )
            }
            // Free to take a second line: what a team may still bid is
            // never cut short.
            subtitle={
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal">
                {leaderId === team.id && (
                  <Chip size="sm" tone="primary">
                    Holds the bid
                  </Chip>
                )}
                {mine.includes(team.id) && <Chip size="sm">Yours</Chip>}
                {narrow ? (
                  <span>
                    {left} left · {count}
                  </span>
                ) : (
                  <span>
                    {count} ·{" "}
                    {standing.slots > 0
                      ? `up to ${formatAmount(standing.max_bid, rules)}`
                      : "squad full"}
                  </span>
                )}
              </span>
            }
            trailing={
              <span className="flex items-center gap-3">
                {!narrow && (
                  <span>
                    <Figure unit="left">{left}</Figure>
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none",
                    // Nobody to show yet: the figures stay in line.
                    players.length === 0 && "invisible",
                  )}
                  aria-hidden="true"
                />
              </span>
            }
          />
        );
        if (players.length === 0) return <Item key={team.id}>{row}</Item>;
        return (
          <Item key={team.id}>
            <details className="group">
              <summary className="block cursor-pointer list-none transition-colors hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                {row}
              </summary>
              <ul
                aria-label={`${team.name}'s squad`}
                className="divide-y divide-border border-t border-border bg-muted/40"
              >
                {players.map((p) => (
                  <li key={p.id}>
                    <ListRow
                      title={p.name}
                      subtitle={
                        describePlayer(rules, p.player) ||
                        (p.kind === "bid" ? "Won at auction" : "Placed")
                      }
                      trailing={
                        <span className="flex items-center gap-2">
                          <Figure>{formatAmount(p.price, rules)}</Figure>
                          {action?.(p)}
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
            </details>
          </Item>
        );
      })}
    </ListCard>
  );
}

/** A pool player's row: who they are, their figures, where bidding starts. */
export function PlayerRow({
  player,
  rules,
  note,
  brief = false,
  price,
  trailing,
  onClick,
  label,
  disabled,
}: {
  player: PoolPlayer;
  rules: AuctionRules;
  /** Replaces the career line (e.g. "Came up twice"). */
  note?: string;
  /** Role and category alone, without how they bat and bowl. */
  brief?: boolean;
  /** Where the bidding starts for them, said first on the line. */
  price?: string;
  trailing?: React.ReactNode;
  /** The whole row is the button; `label` says what it does. */
  onClick?: () => void;
  label?: string;
  disabled?: boolean;
}) {
  const details = describePlayer(
    rules,
    brief ? { ...player, batting_hand: null, bowling_style: null } : player,
  );
  const rest = [details, note ?? statsLine(player)].filter(Boolean).join(" · ");
  return (
    <Item>
      <ListRow
        leading={
          <Avatar name={player.name} src={player.avatar_url} size="sm" />
        }
        title={player.name}
        subtitle={
          <>
            {price && (
              <span className="font-score font-medium tabular-nums text-foreground">
                {price}
              </span>
            )}
            {price && rest ? " · " : ""}
            {rest}
          </>
        }
        trailing={trailing}
        onClick={onClick}
        label={label}
        disabled={disabled}
      />
    </Item>
  );
}
