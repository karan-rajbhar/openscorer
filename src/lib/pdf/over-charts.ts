import "server-only";
import { niceTicks, overTicks } from "~/lib/chart-ticks";
import type { ReportCharts, ReportChartSide } from "~/lib/match-report";
import { INK } from "./ink";
import type { Columns } from "./flow";
import type { Block, Paper, Point, Words } from "./paper";
import { quiet, strong } from "./parts";

export const SERIES = [INK.series1, INK.series2] as const;

interface Plot { x: (over: number) => number; y: (runs: number) => number; slot: number }
type Draw = (paper: Paper, side: ReportChartSide, i: number, plot: Plot, of: number) => void;

const PLOT = { h: 112, left: 20, foot: 21 };

/** The run race, and beside it the runs in each over. */
export const howRunsCame = (paper: Paper, charts: ReportCharts): Columns => ({ columns: [[runRace(paper, charts)], [overBars(paper, charts)]], shares: [1, 1] });

/** A chart of the overs: its title with who is who beside it, runs up the side, overs along the foot. */
function chart(paper: Paper, { sides, maxOvers }: ReportCharts, title: string, most: number, draw: Draw, wide: boolean, note: (side: ReportChartSide) => string): Block {
  return (w) => {
    const head = paper.text(strong(title, 8.5))(w);
    const ticks = niceTicks(most);
    const slot = (w - PLOT.left) / maxOvers;
    return {
      h: head.h + 6 + PLOT.h + PLOT.foot,
      base: head.base,
      draw: (left, top) => {
        head.draw(left, top);
        legend(paper, sides, note, left + w, top);
        const foot = top + head.h + 6 + PLOT.h;
        const plot: Plot = { slot, x: (over) => left + PLOT.left + (wide ? over - 0.5 : over) * slot, y: (runs) => foot - (runs / ticks.at(-1)!) * (PLOT.h - 4) };
        for (const t of ticks) {
          paper.rule(left + PLOT.left, plot.y(t), w - PLOT.left);
          label(paper, `${t}`, left, plot.y(t) - 4.4, PLOT.left - 5, "right");
        }
        for (const o of overTicks(maxOvers, wide ? slot * 1.6 : undefined)) label(paper, `${o}`, plot.x(o) - 8, foot + 2.5, 16, "center");
        label(paper, "Overs. Dots are wickets.", left + PLOT.left, foot + 12, w - PLOT.left, "center");
        sides.slice(0, 2).forEach((side, i) => draw(paper, side, i, plot, Math.min(2, sides.length)));
      },
    };
  };
}

function label(paper: Paper, words: Words, x: number, y: number, w: number, align: "right" | "center"): void {
  paper.text(words, { size: 6.5, colour: INK.mutedText, align })(w).draw(x, y);
}

/** "● STR 178/5", from the right. */
function legend(paper: Paper, sides: ReportCharts["sides"], note: (side: ReportChartSide) => string, right: number, top: number): void {
  let end = right;
  for (const side of sides.slice(0, 2).reverse()) {
    const words = [quiet(side.label), " ", strong(note(side), 7)];
    const w = paper.widthOf(words);
    const box = paper.text(words)(w + 0.1);
    box.draw(end - w, top + 1);
    paper.dot([end - w - 5.5, top + 5.6], 2.2, SERIES[side.side]);
    end -= w + 16;
  }
}

/** Runs over by over, a dot for each over with a wicket. */
function runRace(paper: Paper, charts: ReportCharts): Block {
  const most = Math.max(40, ...charts.sides.flatMap((s) => s.overs.map((o) => o.total)));
  return chart(paper, charts, "The run race", most, (_, side, __, { x, y, slot }) => {
    const at = (o: { over: number; total: number }): Point => [x(o.over), y(o.total)];
    // Smaller where the overs stand close.
    const radius = Math.min(1.9, slot * 0.3);
    paper.line([[x(0), y(0)], ...side.overs.map(at)], SERIES[side.side], 1.6);
    for (const o of side.overs) if (o.wickets > 0) paper.dot(at(o), radius, SERIES[side.side], radius / 2);
  }, false, (side) => side.score);
}

/** Each over's runs, the two sides beside each other, and a red dot for every wicket. */
function overBars(paper: Paper, charts: ReportCharts): Block {
  const most = Math.max(8, ...charts.sides.flatMap((s) => s.overs.map((o) => o.runs + o.wickets * 0.8)));
  return chart(paper, charts, "Runs in each over", most, (_, side, i, { x, y, slot }, of) => {
    const wide = Math.min(9, (slot * 0.78) / of);
    for (const o of side.overs) {
      const left = x(o.over) - (wide * of) / 2 + i * wide;
      const [top, foot] = [y(o.runs), y(0)];
      if (o.runs > 0) paper.fill({ x: left + 0.2, y: top, w: wide - 0.4, h: foot - top }, SERIES[side.side], Math.min(1.5, wide / 3));
      for (let n = 0; n < o.wickets; n++) paper.dot([left + wide / 2, top - 3 - n * 4], Math.min(1.6, wide * 0.42), INK.wicket);
    }
  }, true, () => "");
}
