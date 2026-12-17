import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { cardSurface } from "~/components/ds/card";
import { Chip, LiveChip } from "~/components/ds/chip";
import { Disclosure } from "~/components/ds/disclosure";
import { formatAmount, playersText } from "~/lib/auction/format";
import {
  describePlayer,
  statsLine,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type {
  AuctionRules,
  AuctionStatus,
  AuctionTeam,
  LiveLast,
  LiveLot,
  PoolPlayer,
} from "~/lib/auction/types";
import { cn } from "~/lib/utils";

/**
 * The pieces the auctioneer's screen and the public board share, so both
 * show the player on the block, the purses and the squads the same way.
 * Presentational: plain props, no data of their own.
 */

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
        {summary.waiting.length} to come
      </span>
    </div>
  );
}

/** The seconds left on the lot's clock: a plain figure, never a pulse. */
function Clock({ seconds }: { seconds: number }) {
  return (
    <p
      className="shrink-0 text-right"
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <span className="font-score text-2xl font-bold tabular-nums text-foreground">
        {seconds}
      </span>
      <span className="block text-xs text-muted-foreground">seconds</span>
    </p>
  );
}

export function LotCard({
  lot,
  player,
  rules,
  teams,
  seconds,
  paused = false,
}: {
  lot: LiveLot;
  player: PoolPlayer | null;
  rules: AuctionRules;
  teams: AuctionTeam[];
  /** Seconds left on the clock; null when none runs. */
  seconds: number | null;
  paused?: boolean;
}) {
  const leader = teams.find((team) => team.id === lot.team_id) ?? null;
  const details = describePlayer(rules, player);
  return (
    <section
      aria-label="On the block"
      className={cn(cardSurface, "p-4 sm:p-5")}
    >
      <div className="flex items-start gap-3">
        <Avatar name={lot.name} src={player?.avatar_url} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">
            Player {lot.seq}
            {lot.reoffer ? " · back from the unsold list" : ""}
          </p>
          <h2 className="text-balance text-lg font-semibold text-foreground">
            {lot.name}
          </h2>
          {details && (
            <p className="text-sm text-muted-foreground">{details}</p>
          )}
          {player && (
            <p className="text-xs text-muted-foreground">{statsLine(player)}</p>
          )}
        </div>
        {paused ? (
          <Chip tone="warning">Paused</Chip>
        ) : (
          seconds !== null && <Clock seconds={seconds} />
        )}
      </div>

      <div
        className="mt-4 flex items-end justify-between gap-3 border-t border-border pt-4"
        aria-live="polite"
      >
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {lot.amount === null ? "Base price" : "Current bid"}
          </p>
          <p className="font-score text-4xl font-bold tabular-nums text-foreground">
            {formatAmount(lot.amount ?? lot.base, rules)}
          </p>
        </div>
        {leader ? (
          <div className="min-w-0 text-right">
            <p className="text-sm text-muted-foreground">Held by</p>
            <p className="flex items-center justify-end gap-2 font-semibold text-foreground">
              <TeamCrest
                name={leader.name}
                shortName={leader.short_name}
                logoUrl={leader.logo_url}
                size="xs"
              />
              <span className="truncate">{leader.name}</span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No bid yet</p>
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
                  {team?.short_name ?? team?.name ?? "Team"}{" "}
                  <span className="font-score tabular-nums">
                    {formatAmount(bid.amount, rules, { compact: true })}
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
    <ul
      aria-label="Teams and purses"
      className={cn(cardSurface, "divide-y divide-border")}
    >
      {summary.teams.map(({ team, standing }) => (
        <li key={team.id} className="flex items-center gap-3 px-4 py-3">
          <TeamCrest
            name={team.name}
            shortName={team.short_name}
            logoUrl={team.logo_url}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-medium text-foreground">
              <span className="truncate">{team.name}</span>
              {mine.includes(team.id) && <Chip size="sm">Yours</Chip>}
              {leaderId === team.id && (
                <Chip size="sm" tone="primary">
                  Holds the bid
                </Chip>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {standing.count} of {rules.max_squad} players
              {standing.slots > 0
                ? ` · may bid up to ${formatAmount(standing.max_bid, rules)}`
                : " · squad full"}
            </p>
          </div>
          <p className="shrink-0 text-right">
            <span className="font-score text-base font-bold tabular-nums text-foreground">
              {formatAmount(standing.left, rules)}
            </span>
            <span className="block text-xs text-muted-foreground">left</span>
          </p>
        </li>
      ))}
    </ul>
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
          aside={`${playersText(players.length)} · ${formatAmount(standing.spent, rules)} spent`}
        >
          {players.length === 0 ? (
            <p className="text-sm text-muted-foreground">No players yet</p>
          ) : (
            <ul className="divide-y divide-border">
              {players.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">
                      {p.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {describePlayer(rules, p.player) ||
                        (p.kind === "bid" ? "Won at auction" : "Placed")}
                    </p>
                  </div>
                  <span className="shrink-0 font-score font-bold tabular-nums text-foreground">
                    {formatAmount(p.price, rules)}
                  </span>
                  {action?.(p)}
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
  trailing,
}: {
  player: PoolPlayer;
  rules: AuctionRules;
  /** Replaces the career line (e.g. "Came up twice"). */
  note?: string;
  trailing?: React.ReactNode;
}) {
  const details = describePlayer(rules, player);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Avatar name={player.name} src={player.avatar_url} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-foreground">{player.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[details, note ?? statsLine(player)].filter(Boolean).join(" · ")}
        </p>
      </div>
      {trailing}
    </li>
  );
}
