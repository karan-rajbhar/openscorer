"use client";

/**
 * Every team's squad side by side: each player with their price, dearest
 * first. The board always fits the canvas: teams wrap onto two or three
 * rows, type shrinks with the largest squad, and a squad that still does
 * not fit ends in "+N more" (`squadsLayout`).
 */

import { formatAmount } from "~/lib/auction/format";
import type { AuctionSummary, TeamSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionRules } from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { BoardShell, TeamCrest } from "./kit";
import {
  clipRows,
  progressLine,
  rem,
  SQUADS,
  squadsLayout,
  type SquadsFit,
} from "./view-model";

function SquadColumn({
  entry,
  rules,
  fit,
}: {
  entry: TeamSummary;
  rules: AuctionRules;
  fit: SquadsFit;
}) {
  const { shown, more } = clipRows(entry.players, fit.capacity);
  const row = { height: fit.rowPx };
  return (
    <section
      aria-label={entry.team.name}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden"
    >
      <header
        style={{ height: SQUADS.teamHeadPx }}
        className={cn(
          "flex shrink-0 items-center gap-2.5 rounded-md px-3",
          OV.panel,
        )}
      >
        <TeamCrest
          team={entry.team}
          className="h-7 w-7"
          textClassName="text-xs"
        />
        <h3 className="min-w-0 flex-1 truncate text-xl font-semibold leading-none">
          {entry.team.name}
        </h3>
        <span
          className={cn(
            "shrink-0 text-lg tabular-nums leading-none",
            OV.panelMuted,
          )}
        >
          {entry.standing.count}/{rules.max_squad}
        </span>
      </header>
      <ol
        style={{
          padding: `${SQUADS.teamPadPx}px 12px`,
          fontSize: rem(fit.fontPx),
        }}
      >
        {shown.map((player) => (
          <li
            key={player.id}
            style={row}
            className="flex items-center justify-between gap-3 leading-none"
          >
            <span className="min-w-0 truncate">{player.name}</span>
            <span className="shrink-0 tabular-nums">
              {formatAmount(player.price, rules)}
            </span>
          </li>
        ))}
        {more > 0 && (
          <li
            style={row}
            className={cn("flex items-center leading-none", OV.cardMuted)}
          >
            +{more} more
          </li>
        )}
        {entry.players.length === 0 && (
          <li
            style={row}
            className={cn("flex items-center leading-none", OV.cardMuted)}
          >
            No players yet
          </li>
        )}
      </ol>
    </section>
  );
}

export function SquadsBoard({
  auction,
  summary,
  final,
}: {
  auction: Pick<AuctionDoc, "name" | "rules">;
  summary: AuctionSummary;
  /** The auction is over: these are the squads as they finished. */
  final: boolean;
}) {
  const largest = Math.max(1, ...summary.teams.map((t) => t.players.length));
  const fit = squadsLayout(summary.teams.length, largest);
  return (
    <BoardShell
      compact
      className="h-full"
      headerPx={SQUADS.headerPx}
      title={final ? "Final squads" : "Squads"}
      eyebrow={`${auction.name} · Player auction`}
      aside={progressLine(summary, final)}
      bodyStyle={{ padding: SQUADS.padPx }}
    >
      <div
        className="grid h-full"
        style={{
          gap: SQUADS.gapPx,
          gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${fit.rows}, minmax(0, 1fr))`,
        }}
      >
        {summary.teams.map((entry) => (
          <SquadColumn
            key={entry.team.id}
            entry={entry}
            rules={auction.rules}
            fit={fit}
          />
        ))}
      </div>
    </BoardShell>
  );
}
