"use client";

import { ChartLegend, WormChart } from "~/components/ds/charts";
import { MatchChartCard, type RunsChartProps } from "./match-chart-card";

/**
 * Run progression (worm): each side's runs over by over, wickets marked on
 * the line, a legend with the scores, and what happened in an over.
 */
export function MatchWormChart({ match, sides, log }: RunsChartProps) {
  return (
    <MatchChartCard
      title="Run progression"
      about="Runs over by over. Dots are wickets."
      sides={sides}
      log={log}
    >
      <ChartLegend
        items={sides.map((s) => ({
          label: s.name,
          value: s.score,
          series: s.series,
          shape: "line",
        }))}
      />
      <WormChart
        label={`Run progression: ${sides.map((s) => `${s.name} ${s.score}`).join(" vs ")}`}
        maxOvers={Math.max(
          match.overs_per_innings || 20,
          ...sides.map((s) => s.table.length),
        )}
        series={sides.map((s) => ({
          ...s,
          points: s.table.map((o) => ({
            over: o.overNumber,
            runs: o.cumulativeRuns,
            wicketsSoFar: o.cumulativeWickets,
            wickets: o.wickets,
          })),
        }))}
      />
    </MatchChartCard>
  );
}
