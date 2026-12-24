"use client";

import { Star } from "lucide-react";
import { Button } from "~/components/ds/button";
import { Disclosure } from "~/components/ds/disclosure";
import { formatAmount } from "~/lib/auction/format";
import { teamCodeAmong } from "~/lib/auction/team-code";
import { startingPrice, type AuctionSummary } from "~/lib/auction/summary";
import type {
  AuctionRules,
  AuctionTeam,
  PoolPlayer,
} from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { asideFigure } from "./classes";
import { PlayerRow } from "./parts";

/** Marks a player for the owner's own list, or takes the mark off. */
export function ShortlistStar({
  name,
  on,
  onToggle,
}: {
  name: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      // Into the row's own padding: 44 px to tap, no taller a row.
      className="-my-2 -mr-3 [&_svg]:size-5"
      aria-pressed={on}
      aria-label={`Shortlist ${name}`}
      onClick={onToggle}
    >
      <Star
        className={cn(
          on ? "fill-current text-link" : "text-muted-foreground",
        )}
        aria-hidden="true"
      />
    </Button>
  );
}

type Marked =
  | { player: PoolPlayer; at: "block" | "waiting" | "unsold" }
  | { player: PoolPlayer; at: "sold"; team: AuctionTeam; price: number };

/** Each marked player with where they stand: still to be had first. */
export function markedPlayers(
  summary: AuctionSummary,
  marked: ReadonlySet<string>,
): Marked[] {
  const has = (player: PoolPlayer) => marked.has(player.id);
  return [
    ...(summary.on_block && has(summary.on_block)
      ? [{ player: summary.on_block, at: "block" as const }]
      : []),
    ...summary.waiting
      .filter(has)
      .map((player) => ({ player, at: "waiting" as const })),
    ...summary.unsold
      .filter(({ player }) => has(player))
      .map(({ player }) => ({ player, at: "unsold" as const })),
    ...summary.teams.flatMap(({ team, players }) =>
      players.flatMap((p) =>
        p.player && marked.has(p.id)
          ? [{ player: p.player, at: "sold" as const, team, price: p.price }]
          : [],
      ),
    ),
  ];
}

/** "2 to come · 1 unsold · 3 sold", only what there is. */
function countsText(marked: readonly Marked[]): string {
  const count = (at: Marked["at"]) => marked.filter((m) => m.at === at).length;
  return [
    count("block") > 0 && "On the block now",
    count("waiting") > 0 && `${count("waiting")} to come`,
    count("unsold") > 0 && `${count("unsold")} unsold`,
    count("sold") > 0 && `${count("sold")} sold`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The players the owner marked, and what became of each: who is still to
 * be had, and who went where and for how much. Nothing until one is.
 */
export function ShortlistSection({
  summary,
  rules,
  teams,
  marked: ids,
  mine,
  onToggle,
}: {
  summary: AuctionSummary;
  rules: AuctionRules;
  teams: readonly AuctionTeam[];
  marked: ReadonlySet<string>;
  /** The owner's own teams. */
  mine: readonly string[];
  onToggle: (playerId: string) => void;
}) {
  const marked = markedPlayers(summary, ids);
  if (marked.length === 0) return null;
  return (
    <Disclosure
      title="Your shortlist"
      aside={<span className={asideFigure}>{marked.length}</span>}
      below={
        <span className="text-xs text-muted-foreground">
          {countsText(marked)}
        </span>
      }
    >
      <div
        role="list"
        aria-label="Your shortlist"
        className="divide-y divide-border border-t border-border"
      >
        {marked.map((m) => (
          <PlayerRow
            key={m.player.id}
            player={m.player}
            rules={rules}
            brief
            price={
              m.at === "sold"
                ? undefined
                : formatAmount(
                    startingPrice(rules, m.player, m.at === "unsold"),
                    rules,
                    { compact: true },
                  )
            }
            note={
              m.at === "block"
                ? "On the block now"
                : m.at === "unsold"
                  ? "Unsold so far"
                  : undefined
            }
            trailing={
              m.at === "sold" ? (
                <>
                  <span className="block font-score text-sm font-semibold tabular-nums text-foreground">
                    {formatAmount(m.price, rules, { compact: true })}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {mine.includes(m.team.id)
                      ? "Yours"
                      : teamCodeAmong(m.team, teams)}
                  </span>
                </>
              ) : (
                <ShortlistStar
                  name={m.player.name}
                  on
                  onToggle={() => onToggle(m.player.id)}
                />
              )
            }
          />
        ))}
      </div>
    </Disclosure>
  );
}
