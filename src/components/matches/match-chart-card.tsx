import type * as React from "react";
import { Loader2 } from "lucide-react";
import { Card, CardHeader } from "~/components/ds/card";
import type { SeriesKey } from "~/components/ds/charts";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import type { OverStories } from "~/lib/ball-feed";
import type { OverPoint } from "~/lib/match-charts";
import type { Match } from "~/lib/match-types";

/** An innings as the charts of the runs draw it (`MatchStats` works it out once for both). */
export interface ChartSide {
  key: string;
  name: string;
  /** Short: "RTG". */
  label: string;
  score: string;
  series: SeriesKey;
  table: OverPoint[];
  /** What happened in each over. */
  stories: OverStories;
}

export interface RunsChartProps {
  match: Match;
  /** The first two innings: they race each other. */
  sides: readonly ChartSide[];
  log: { isLoading: boolean; isError: boolean; refetch: () => unknown };
}

/** A chart of the runs in its card, or why there is none. */
export function MatchChartCard({
  title,
  about,
  sides,
  log,
  children,
}: Omit<RunsChartProps, "match"> & {
  title: string;
  about: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        description={`${about} Pick an over to see what happened.`}
      />
      <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
        {sides.some((s) => s.table.length > 0) ? (
          children
        ) : log.isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : log.isError ? (
          <CouldNotLoad what="the balls" onRetry={() => void log.refetch()} />
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No balls yet. The chart grows with every over.
          </p>
        )}
      </div>
    </Card>
  );
}
