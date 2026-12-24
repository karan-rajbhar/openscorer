"use client";

import { ChartLegend, OverBarsChart } from "~/components/ds/charts";
import { MatchChartCard, type RunsChartProps } from "./match-chart-card";

/**
 * Runs per over (Manhattan): one bar per side per over on a shared scale,
 * wickets as red dots above the bar, and what happened in an over.
 */
export function MatchManhattan({ match, sides, log }: RunsChartProps) {
  return (
    <MatchChartCard
      title="Runs per over"
      about="Both sides on the same scale. Red dots are wickets."
      sides={sides}
      log={log}
    >
      <ChartLegend
        items={sides.map((s) => ({
          label: s.name,
          value: s.score,
          series: s.series,
        }))}
      />
      <OverBarsChart
        label={`Runs per over: ${sides.map((s) => `${s.name} ${s.score}`).join(" vs ")}`}
        maxOvers={Math.max(
          match.overs_per_innings || 1,
          ...sides.map((s) => s.table.length),
        )}
        series={sides.map((s) => ({
          ...s,
          overs: s.table.map((o) => ({
            over: o.overNumber,
            runs: o.runs,
            wickets: o.wickets,
          })),
        }))}
      />
    </MatchChartCard>
  );
}
