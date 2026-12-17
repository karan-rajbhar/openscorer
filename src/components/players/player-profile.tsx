import Link from "next/link";
import { CalendarDays, Hand, Target, TrendingUp } from "lucide-react";
import { TeamCrest } from "~/components/ds/avatar";
import { Card, CardHeader } from "~/components/ds/card";
import { StatGrid, StatTile } from "~/components/ds/stat-tile";
import { formatPlayerRole } from "~/lib/cricket";
import { cn } from "~/lib/utils";
import type { PlayerTeamMembership } from "./player-activity-tabs";

/** The player's teams as white pills: crest, name, shirt number, role. */
export function ProfileTeams({ teams }: { teams: PlayerTeamMembership[] }) {
  if (teams.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {teams.map((tm) => (
        <li key={tm.id}>
          <Link
            href={`/teams/${tm.team.id}`}
            // The crest's short code ("STR", not "S"), 44px to tap on
            // phones (P10).
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 text-sm font-medium text-foreground shadow-soft ring-1 ring-border/40 transition-colors hover:bg-accent md:min-h-9"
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
    </ul>
  );
}

/** The headline figures as stat tiles. */
export function ProfileHighlights({
  matches,
  runs,
  wickets,
  catches,
}: {
  matches: number;
  runs: number;
  wickets: number;
  /** Absent for a season: catches are kept for the whole career only. */
  catches?: number;
}) {
  return (
    <StatGrid className={catches === undefined ? "sm:grid-cols-3" : undefined}>
      <StatTile icon={CalendarDays} label="Matches" value={matches} />
      <StatTile icon={TrendingUp} label="Runs" value={runs} />
      <StatTile icon={Target} label="Wickets" value={wickets} />
      {catches !== undefined && (
        <StatTile icon={Hand} label="Catches" value={catches} />
      )}
    </StatGrid>
  );
}

export type Figure = [label: string, value: string | number];

/**
 * Small labelled figures on muted tiles, three to a row: a discipline's
 * card here, and the player on the block in an auction.
 */
export function FigureGrid({
  figures,
  className,
}: {
  figures: readonly Figure[];
  className?: string;
}) {
  return (
    <dl className={cn("grid grid-cols-3 gap-2", className)}>
      {figures.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-xl bg-muted p-3">
          <dt className="truncate text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 font-score text-xl font-semibold tabular-nums text-foreground">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One discipline's career figures: a card of small labelled figures. */
function FigureCard({ title, figures }: { title: string; figures: Figure[] }) {
  return (
    <Card>
      <CardHeader title={title} className="pb-3" />
      <FigureGrid figures={figures} className="px-4 pb-4 sm:px-5 sm:pb-5" />
    </Card>
  );
}

/**
 * A card per discipline the player has something in (P4): pass null for
 * one they have not taken part in, and it is left out, not drawn as zeros.
 */
export function CareerCards({
  batting,
  bowling,
  fielding,
}: {
  batting: Figure[] | null;
  bowling: Figure[] | null;
  /** Absent for a season: fielding is kept for the whole career only. */
  fielding?: Figure[] | null;
}) {
  const cards = [
    batting && { title: "Batting", figures: batting },
    bowling && { title: "Bowling", figures: bowling },
    fielding && { title: "Fielding", figures: fielding },
  ].filter((c): c is { title: string; figures: Figure[] } => Boolean(c));
  if (cards.length === 0) return null;
  const cols = ["", "", "md:grid-cols-2", "md:grid-cols-3"][cards.length];
  return (
    <div className={`grid grid-cols-1 gap-4 ${cols}`}>
      {cards.map((c) => (
        <FigureCard key={c.title} title={c.title} figures={c.figures} />
      ))}
    </div>
  );
}
