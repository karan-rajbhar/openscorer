import { ChevronDown, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { cardSurface } from "~/components/ds/card";
import { Chip, LiveChip } from "~/components/ds/chip";
import { Disclosure } from "~/components/ds/disclosure";
import { ListCard, ListRow } from "~/components/ds/list";
import { StatTile } from "~/components/ds/stat-tile";
import { FigureGrid } from "~/components/players/player-profile";
import { formatAmount, playersText } from "~/lib/auction/format";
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
import { cn, deriveShortName } from "~/lib/utils";
import type { CommandNotice } from "./use-auction";

/**
 * The pieces the auctioneer's screen and the public board share, so both
 * show the player on the block, the purses and the squads the same way.
 * Presentational: plain props, no data of their own. Built from the house
 * list (`ListCard`, `ListRow`): a name is the last thing to be cut, chips
 * sit on the line under it, and an amount is a figure (`font-score`).
 */

/**
 * A team in a chip: its own short name when that is short, else a code
 * made from its name. Never the whole name, which no chip can hold.
 */
export function teamCode(team: Pick<AuctionTeam, "name" | "short_name">) {
  const short = team.short_name?.trim();
  if (short && short.length <= 10) return short;
  return deriveShortName(short || team.name) || "Team";
}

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

/** Where the auction stands and its counts, the same on every screen. */
export function AuctionStatusLine({
  status,
  summary,
}: {
  status: AuctionStatus;
  summary: Pick<AuctionSummary, "sold" | "unsold" | "waiting">;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "live" && <LiveChip label="Auction live" />}
      {status === "paused" && <Chip tone="warning">Paused</Chip>}
      {status === "finished" && <Chip>Finished</Chip>}
      {status === "setup" && <Chip tone="primary">Not started</Chip>}
      <span className="text-sm text-muted-foreground">
        {summary.sold} placed · {summary.unsold.length} unsold ·{" "}
        {summary.waiting.length}{" "}
        {status === "finished" ? "not auctioned" : "to come"}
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
 * The four figures a player is picked for, as the profile's tiles: two to
 * a row on the smallest phones, where four would squeeze the figures.
 */
function KeyFigures({
  player,
  narrow,
}: {
  player: PoolPlayer | null;
  /** Two to a row from laptops up too: the card is half the screen. */
  narrow: boolean;
}) {
  const figures = player ? playerFigures(player) : null;
  if (!figures) {
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        {player ? statsLine(player) : "No figures for this player"}
      </p>
    );
  }
  return (
    <div
      role="group"
      aria-label="Career figures"
      className={cn(
        "mt-4 grid grid-cols-2 gap-2 min-[400px]:grid-cols-4",
        narrow && "lg:grid-cols-2",
      )}
    >
      {figures.key.map(([label, value]) => (
        <StatTile key={label} compact label={label} value={value} />
      ))}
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
}: {
  lot: LiveLot;
  player: PoolPlayer | null;
  rules: AuctionRules;
  teams: AuctionTeam[];
  /** Each team's totals (`live.teams`): what a sale now would leave. */
  totals?: readonly LiveTeam[];
  /** Half the screen from laptops up (beside the auctioneer's controls). */
  narrow?: boolean;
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
  // Where their whole record is: none for a player the pool no longer has.
  const profile =
    player && player.id === lot.player_id ? playerPath(player) : null;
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
          </p>
          <h2 className="mt-1 text-balance break-words text-2xl font-semibold leading-tight tracking-tight text-foreground">
            {profile ? (
              // Their whole record, in a tab of its own: the board stays
              // open behind it, and so does the bidding.
              <Link
                href={profile}
                target="_blank"
                rel="noopener"
                className="rounded-sm decoration-2 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          {role && (
            <p className="mt-2 text-sm font-medium text-foreground">{role}</p>
          )}
          {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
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
            <Avatar
              name={lot.name}
              src={player?.avatar_url}
              size="xl"
              className="ring-4 ring-muted sm:h-24 sm:w-24 sm:text-2xl"
            />
          </Link>
        ) : (
          <Avatar
            name={lot.name}
            src={player?.avatar_url}
            size="xl"
            className="ring-4 ring-muted sm:h-24 sm:w-24 sm:text-2xl"
          />
        )}
      </div>

      <KeyFigures player={player} narrow={narrow} />
      <MoreFigures player={player} />

      {/* The bid, who holds it and the clock share a line where there is
          room; on a narrow phone, or with a large amount, they wrap. */}
      <div
        className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-border pt-4"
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
                    {team ? teamCode(team) : "Team"}{" "}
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
    <details className="group mt-3 rounded-xl bg-muted/50">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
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
            <FigureGrid
              figures={group.figures}
              className="grid-cols-2 sm:grid-cols-3 [&>div]:bg-card"
            />
          </section>
        ))}
        <p className="text-xs text-muted-foreground">
          As they stood when {player.name} was added to the pool, or the
          organiser last updated them. Their name above opens their profile.
        </p>
      </div>
    </details>
  );
}

/**
 * A tap slow to get through, or why it was refused, said beside the docked
 * buttons that sent it (`useAuctionCommands`' notice).
 */
export function CommandNote({ notice }: { notice: CommandNotice | null }) {
  if (!notice) return null;
  return (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-lg px-3 py-2 text-sm font-medium",
        notice.tone === "error"
          ? "bg-destructive/10 text-destructive"
          : "bg-warning/10 text-warning",
      )}
    >
      {notice.text}
    </p>
  );
}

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

/** Every team with what it has left and the most it may bid. */
export function TeamPurses({
  summary,
  rules,
  leaderId = null,
  mine = [],
}: {
  summary: AuctionSummary;
  rules: AuctionRules;
  /** The team holding the bid. */
  leaderId?: string | null;
  /** Teams the viewer bids for. */
  mine?: string[];
}) {
  return (
    <ListCard role="list" aria-label="Teams and purses">
      {summary.teams.map(({ team, standing }) => (
        <Item key={team.id}>
          <ListRow
            selected={mine.includes(team.id)}
            leading={
              <TeamCrest
                name={team.name}
                shortName={team.short_name}
                logoUrl={team.logo_url}
                size="sm"
              />
            }
            title={team.name}
            // Under the name, and free to take a second line: what a team
            // may still bid is never cut short.
            subtitle={
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal">
                {leaderId === team.id && (
                  <Chip size="sm" tone="primary">
                    Holds the bid
                  </Chip>
                )}
                {mine.includes(team.id) && <Chip size="sm">Yours</Chip>}
                <span>
                  {standing.count} of {rules.max_squad} players ·{" "}
                  {standing.slots > 0
                    ? `may bid up to ${formatAmount(standing.max_bid, rules)}`
                    : "squad full"}
                </span>
              </span>
            }
            trailing={
              <Figure unit="left">{formatAmount(standing.left, rules)}</Figure>
            }
          />
        </Item>
      ))}
    </ListCard>
  );
}

/** Each team's squad with what every player cost. */
export function Squads({
  summary,
  rules,
  action,
}: {
  summary: AuctionSummary;
  rules: AuctionRules;
  /** A control beside a player (the auctioneer's "Put back"). */
  action?: (player: { id: string; name: string }) => React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      {summary.teams.map(({ team, players, standing }) => (
        <Disclosure
          key={team.id}
          title={team.name}
          aside={
            <span className="font-score text-sm tabular-nums text-muted-foreground">
              {players.length}
            </span>
          }
          below={
            <span className="text-xs text-muted-foreground">
              {playersText(players.length)} ·{" "}
              {formatAmount(standing.spent, rules)} spent ·{" "}
              {formatAmount(standing.left, rules)} left
            </span>
          }
        >
          {players.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">
              No players yet
            </p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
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
          )}
        </Disclosure>
      ))}
    </div>
  );
}

/** A pool player's row: who they are, their figures, where bidding starts. */
export function PlayerRow({
  player,
  rules,
  note,
  price,
  trailing,
}: {
  player: PoolPlayer;
  rules: AuctionRules;
  /** Replaces the career line (e.g. "Came up twice"). */
  note?: string;
  /** Where the bidding starts for them, said first on the line. */
  price?: string;
  trailing?: React.ReactNode;
}) {
  const details = describePlayer(rules, player);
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
      />
    </Item>
  );
}
