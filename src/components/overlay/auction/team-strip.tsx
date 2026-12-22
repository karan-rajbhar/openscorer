"use client";

/**
 * Every team under the player on the block: logo or colour and its name (its
 * short name once there are many), purse left, players bought of the
 * largest squad. The team holding the bid is in
 * the accent colour; one that cannot make the next bid is greyed, with
 * why in the rules' own words.
 */

import type { AuctionTeam } from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { TeamCrest } from "./kit";
import { stripColumns, teamColourOf, type StripRow } from "./view-model";

/**
 * Beside the short name: the team's logo, else a bar of its colour (its
 * initials would only repeat the name next to them).
 */
function TeamSign({ team }: { team: AuctionTeam }) {
  if (team.logo_url) {
    return (
      <TeamCrest
        team={team}
        className="h-9 w-9 p-0.5"
        textClassName="text-sm"
      />
    );
  }
  const colour = teamColourOf(team);
  if (!colour) return null;
  return (
    <span
      aria-hidden="true"
      className="h-8 w-2 shrink-0 rounded-sm"
      style={{ background: colour }}
    />
  );
}

function TeamTile({ row, wide }: { row: StripRow; wide: boolean }) {
  const leading = row.state === "leading";
  return (
    <li
      data-team={row.team.id}
      data-state={row.state}
      className={cn(
        "h-[8.5rem] overflow-hidden rounded-lg py-3",
        wide ? "px-5" : "px-3.5",
        leading ? OV.accent : OV.card,
        OV.shadow,
      )}
    >
      {/* Greyed inside a solid tile: the camera never shows through. */}
      <div
        className={cn(
          "flex h-full flex-col gap-1",
          row.state === "out" && "opacity-45",
        )}
      >
        <div className="flex h-9 shrink-0 items-center gap-2.5">
          <TeamSign team={row.team} />
          <span
            className={cn(
              "min-w-0 truncate font-semibold leading-tight",
              wide ? "text-[1.75rem]" : "text-[1.625rem]",
            )}
          >
            {wide ? row.team.name : row.code}
          </span>
        </div>
        <div className="flex shrink-0 items-baseline justify-between gap-2 tabular-nums leading-none">
          <span
            className={cn(
              "whitespace-nowrap font-semibold",
              wide ? "text-[2.25rem]" : "text-[1.5rem]",
            )}
          >
            {row.left}
            <span className="sr-only"> left</span>
          </span>
          <span
            className={cn(
              "whitespace-nowrap",
              wide ? "text-[1.5rem]" : "text-[1.25rem]",
            )}
          >
            <span className="sr-only">Players </span>
            {row.count}/{row.max}
          </span>
        </div>
        {row.note && (
          <p
            className={cn(
              "shrink-0 leading-tight",
              wide ? "truncate text-[1.25rem]" : "line-clamp-2 text-base",
              !leading && OV.cardMuted,
            )}
          >
            {row.note}
          </p>
        )}
      </div>
    </li>
  );
}

/** Up to this many teams, a tile has room for the team's whole name. */
const WIDE_TILES = 6;

export function TeamStrip({ rows }: { rows: StripRow[] }) {
  if (rows.length === 0) return null;
  return (
    <ul
      aria-label="Teams"
      className="grid shrink-0 gap-3"
      style={{
        gridTemplateColumns: `repeat(${stripColumns(rows.length)}, minmax(0, 1fr))`,
      }}
    >
      {rows.map((row) => (
        <TeamTile
          key={row.team.id}
          row={row}
          wide={rows.length <= WIDE_TILES}
        />
      ))}
    </ul>
  );
}
