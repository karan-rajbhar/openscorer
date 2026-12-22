import { CalendarDays, Hand, Target, TrendingUp } from "lucide-react";
import { Card, CardHeader } from "~/components/ds/card";
import { StatGrid, StatTile } from "~/components/ds/stat-tile";
import { cn } from "~/lib/utils";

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
