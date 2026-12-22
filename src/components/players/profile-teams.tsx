"use client";

import Link from "next/link";
import { useState } from "react";
import { TeamCrest } from "~/components/ds/avatar";
import { formatPlayerRole } from "~/lib/cricket";
import { cn } from "~/lib/utils";
import type { PlayerTeamMembership } from "./player-activity-tabs";

/** Teams shown before "+N more": the latest ones, a line on a phone. */
const SHOWN = 2;

// 44px to tap on phones (P10).
const pill =
  "inline-flex min-h-11 max-w-full items-center rounded-full text-sm font-medium transition-colors md:min-h-9";

/**
 * The player's teams as white pills: crest, name, shirt number, role. A
 * regular on a day-team circuit is in dozens: the latest few show, the
 * rest open in place (the Teams tab lists them all too).
 */
export function ProfileTeams({ teams }: { teams: PlayerTeamMembership[] }) {
  const [all, setAll] = useState(false);
  if (teams.length === 0) return null;
  // Never a "+1 more" that takes the room of the team it hides.
  const folds = teams.length > SHOWN + 1;
  const shown = folds && !all ? teams.slice(0, SHOWN) : teams;
  return (
    <ul aria-label="Teams" className="flex flex-wrap gap-2">
      {shown.map((tm) => (
        <li key={tm.id} className="min-w-0 max-w-full">
          <Link
            href={`/teams/${tm.team.id}`}
            // The crest's short code ("STR", not "S").
            className={cn(
              pill,
              "gap-2 bg-card py-1 pl-1 pr-3 text-foreground shadow-soft ring-1 ring-border/40 hover:bg-accent",
            )}
          >
            <TeamCrest
              name={tm.team.name}
              shortName={tm.team.short_name}
              logoUrl={tm.team.logo_url}
              size="sm"
            />
            <span className="truncate">{tm.team.name}</span>
            {tm.jersey_number != null && (
              <span className="font-score tabular-nums text-muted-foreground">
                #{tm.jersey_number}
              </span>
            )}
            {tm.role_in_team && tm.role_in_team !== "player" && (
              <span className="text-xs font-normal text-muted-foreground">
                {formatPlayerRole(tm.role_in_team)}
              </span>
            )}
          </Link>
        </li>
      ))}
      {folds && (
        <li>
          <button
            type="button"
            aria-expanded={all}
            aria-label={
              all ? undefined : `+${teams.length - SHOWN} more teams`
            }
            onClick={() => setAll((open) => !open)}
            className={cn(
              pill,
              "px-3 text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {all ? "Show fewer" : `+${teams.length - SHOWN} more`}
          </button>
        </li>
      )}
    </ul>
  );
}
