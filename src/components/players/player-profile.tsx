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
  catches: number;
}) {
  return (
    <StatGrid>
      <StatTile icon={CalendarDays} label="Matches" value={matches} />
      <StatTile icon={TrendingUp} label="Runs" value={runs} />
      <StatTile icon={Target} label="Wickets" value={wickets} />
      <StatTile icon={Hand} label="Catches" value={catches} />
    </StatGrid>
  );
}

export type Figure = [label: string, value: string | number];

/**
 * Small labelled figures on muted tiles: a discipline's card here, and the
 * player on the block in an auction. Three to a row, two where the card is
 * too narrow for a strike rate; `spread` takes a whole row on a wide card.
 */
export function FigureGrid({
  figures,
  spread = false,
  className,
}: {
  figures: readonly Figure[];
  spread?: boolean;
  className?: string;
}) {
  return (
    <div className="@container">
      <dl
        className={cn(
          "grid grid-cols-2 gap-2 @min-[15rem]:grid-cols-3",
          spread && "@2xl:grid-cols-4 @4xl:grid-cols-8",
          className,
        )}
      >
        {figures.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-xl bg-muted px-2 py-3 @min-[17rem]:px-3"
          >
            <dt className="truncate text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-score text-lg font-semibold tabular-nums text-foreground @min-[17rem]:text-xl">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One discipline's career figures: a card of small labelled figures. */
function FigureCard({ title, figures }: { title: string; figures: Figure[] }) {
  return (
    <Card>
      <CardHeader title={title} className="pb-3" />
      {/* A card on its own has the page's width: all eight on one row. */}
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        <FigureGrid figures={figures} spread />
      </div>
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
  /** Null without a catch, stumping or run-out. */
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
