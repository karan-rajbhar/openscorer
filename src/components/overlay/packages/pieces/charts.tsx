"use client";

/** The charts, each with one sentence that says what the picture shows. Drawn for a phone at arm's length: thick lines, few words. */

import type { ReactNode } from "react";
import { ordinal } from "~/lib/stands";
import { CARD_BODY, useParts, type ChartInk, type SideNo } from "../parts";
import {
  axisMax, ballsPerOverOf, ballsText, batterNow, battingMarks, chartOvers, describeDonutSegment, economyText, favouriteSector, isOpen, nameForms, overlayPhaseOf, oversWords, phaseRates, polarToCartesian,
  resultForms, runsPerOver, scoreText, sectorTotals, stageOf, teamMarks, useBatterShots, useInningsSeries, wholeInnings, withCodes, wormSeries, type InningsSeries, type MatchSide, type Stage,
} from "../shared";
import type { ElementBaseProps } from "../types";
import { Halves } from "./innings";
import { headOf, known, stakes, type Props } from "./words";

const W = CARD_BODY.mid;
const H = 500;

interface Told extends InningsSeries {
  team: MatchSide;
  /** "156-5". */
  score: string;
}

/** Both innings in the order they were batted, those with a ball bowled; null while they are read. */
function useTold({ state, match }: ElementBaseProps): Told[] | null {
  const series = useInningsSeries(state, match);
  const told = (series ?? [])
    .filter((s) => s.table.length > 0)
    .map((s) => ({ ...s, team: teamMarks(state)[s.side - 1]!, score: scoreText(s.table.at(-1)!.cumulativeRuns, s.table.at(-1)!.cumulativeWickets) }))
    .sort((a, b) => a.innings.innings_number - b.innings.innings_number);
  return told.length ? told : null;
}

/** Both sides after as many balls as the second has had; when it is over their whole innings. */
function stages(state: ElementBaseProps["state"], [first, second]: Told[]): [Stage, Stage] | null {
  if (!first || !second) return null;
  const now = isOpen(state, second.innings);
  const legal = now ? stageOf(second.balls, second.innings, Infinity).balls : 0;
  return now ? [stageOf(first.balls, first.innings, legal), stageOf(second.balls, second.innings, legal)] : [wholeInnings(first.innings), wholeInnings(second.innings)];
}

/** "Riverside Rangers 12 ahead at this stage"; after the match how it ended; while one side has batted what it has made. */
function sentence({ state, match }: ElementBaseProps, told: Told[]): string[] {
  const at = stages(state, told);
  const [first, second] = told;
  if (!at) return withCodes(state, `${first!.team.name} ${first!.score} after ${oversWords(stageOf(first!.balls, first!.innings, Infinity).balls, ballsPerOverOf(match))}`);
  if (!isOpen(state, second!.innings)) return overlayPhaseOf(state) === "done" ? resultForms(state) : [`${first!.team.code} ${first!.score}, ${second!.team.code} ${second!.score}`];
  const ahead = at[1].runs - at[0].runs;
  return ahead ? withCodes(state, `${(ahead > 0 ? second! : first!).team.name} ${Math.abs(ahead)} ahead at this stage`) : ["Level at this stage"];
}

const inkOf = (ink: ChartInk, side: SideNo) => (side === 1 ? ink.side1 : ink.side2);

function Plot({ label, height = H, children }: { label: string; height?: number; children: ReactNode }) {
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${height}`} style={{ display: "block", width: "100%" }}>
      {children}
    </svg>
  );
}

/** Lines across, each with its number, and the numbers of some overs. */
function Axes({ ink, top, step, y, x, overs = [], right }: { ink: ChartInk; top: number; step: number; y: (n: number) => number; x?: (over: number) => number; overs?: readonly number[]; right: number }) {
  const lines = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  return (
    <g fontSize={ink.small} fill={ink.quiet}>
      {lines.map((n) => (
        <g key={n}>
          <line x1={LEFT} x2={right} y1={y(n)} y2={y(n)} stroke={ink.grid} strokeWidth={2} />
          {n > 0 && (
            <text x={LEFT - 14} y={y(n) + ink.small / 3} textAnchor="end">
              {n}
            </text>
          )}
        </g>
      ))}
      {overs.map((n) => (
        <text key={n} x={x!(n)} y={H - 4} textAnchor="middle">
          {n === overs.at(-1) ? `${n} overs` : n}
        </text>
      ))}
    </g>
  );
}

const LEFT = 70;
const everyFew = (overs: number) => {
  const step = overs > 25 ? 10 : overs > 10 ? 5 : overs > 5 ? 2 : 1;
  return Array.from({ length: Math.floor(overs / step) }, (_, i) => (i + 1) * step);
};

export function Worm(p: Props<"worm">) {
  const { Card, chart: ink } = useParts();
  const told = useTold(p);
  if (!told) return null;
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const overs = chartOvers(state.dls_overs ?? state.overs_per_innings, told.map((t) => t.table));
  const most = Math.max(...told.map((t) => t.table.at(-1)!.cumulativeRuns));
  const step = most > 240 ? 100 : most > 100 ? 50 : 20;
  const top = axisMax(most, step);
  const right = W - 210;
  const x = (over: number) => LEFT + ((right - LEFT) * over) / overs;
  const y = (runs: number) => H - 50 - ((H - 80) * runs) / top;
  const lines = told.map((t) => {
    const points = wormSeries(t.table).map((point, i) => ({ ...point, at: i === 0 ? 0 : i - 1 + Math.min(1, t.table[i - 1]!.balls / perOver) }));
    return { ...t, points, end: points.at(-1)! };
  });
  // Two names at one height: the one of the side with more goes up.
  const names = lines.map((l) => y(l.end.runs));
  const [one, two] = names;
  if (two !== undefined && Math.abs(one! - two) < ink.large * 1.2) {
    const middle = (one! + two) / 2;
    const up = one! <= two ? 0 : 1;
    names[up] = middle - ink.large * 0.6;
    names[1 - up] = middle + ink.large * 0.6;
  }
  return (
    <Card {...headOf(p)} label="Runs, over by over" side={null} title={sentence(p, told)} sub="Runs, over by over">
      <Plot label="Runs, over by over">
        <Axes ink={ink} top={top} step={step} x={x} y={y} right={right} overs={everyFew(overs)} />
        {lines.map((l, i) => (
          <g key={l.innings.id}>
            <polyline points={l.points.map((q) => `${x(q.at)},${y(q.runs)}`).join(" ")} fill="none" stroke={inkOf(ink, l.side)} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
            {l.points.map((q) => q.wickets > 0 && <circle key={q.over} cx={x(q.at)} cy={y(q.runs)} r={11} fill={ink.wicket} stroke={ink.onWicket} strokeWidth={4} />)}
            <text x={x(l.end.at) + 20} y={names[i]! + ink.large / 3} fontSize={ink.large} fontWeight={700} fill={inkOf(ink, l.side)}>
              {l.team.code} {l.score}
            </text>
          </g>
        ))}
      </Plot>
    </Card>
  );
}

interface Bar {
  side: SideNo;
  value: number;
  /** On top of it. */
  text?: string;
  wickets?: number;
}

/** Bars side by side, in the colours of their sides, with whose they are over them. */
function Bars({ label, told, groups, step }: { label: string; told: Told[]; groups: Array<{ label: string | null; bars: Bar[] }>; step: number }) {
  const { chart: ink } = useParts();
  const top = axisMax(Math.max(...groups.flatMap((g) => g.bars.map((b) => b.value))), step);
  const y = (n: number) => H - 50 - ((H - 130) * n) / top;
  const group = (W - LEFT) / groups.length;
  const width = Math.min(130, (group * 0.84) / told.length);
  return (
    <Plot label={label}>
      <Axes ink={ink} top={top} step={step} y={y} right={W} />
      {told.map((t, i) => (
        <g key={t.side} transform={`translate(${W - 330 * (told.length - i)} 0)`}>
          <rect y={6} width={34} height={34} fill={inkOf(ink, t.side)} />
          <text x={48} y={36} fontSize={ink.large} fontWeight={700} fill={ink.text}>
            {t.team.code} {t.score}
          </text>
        </g>
      ))}
      {groups.map((g, i) => {
        const middle = LEFT + group * (i + 0.5);
        return (
          <g key={i} textAnchor="middle">
            {g.bars.map((b, k) => {
              const x = middle + (k - told.length / 2) * width;
              return (
                <g key={b.side}>
                  <path d={`M${x + 2} ${y(0)}V${y(b.value) + ink.round}q0 ${-ink.round} ${ink.round} ${-ink.round}H${x + width - 2 - ink.round}q${ink.round} 0 ${ink.round} ${ink.round}V${y(0)}z`} fill={inkOf(ink, b.side)} />
                  {b.text && (
                    <text x={x + width / 2} y={y(b.value) - 12} fontSize={ink.large} fontWeight={700} fill={ink.text}>
                      {b.text}
                    </text>
                  )}
                  {Array.from({ length: b.wickets ?? 0 }, (_, w) => (
                    <circle key={w} cx={x + width / 2} cy={y(b.value) - 14 - w * 24} r={10} fill={ink.wicket} stroke={ink.onWicket} strokeWidth={3} />
                  ))}
                </g>
              );
            })}
            {g.label && (
              <text x={middle} y={H - 4} fontSize={ink.small} fill={ink.quiet}>
                {g.label}
              </text>
            )}
          </g>
        );
      })}
    </Plot>
  );
}

export function RunsPerOver(p: Props<"runsPerOver">) {
  const { Card } = useParts();
  const told = useTold(p);
  if (!told) return null;
  const overs = chartOvers(p.state.dls_overs ?? p.state.overs_per_innings, told.map((t) => t.table));
  const marked = everyFew(overs);
  const best = told.flatMap((t) => runsPerOver(t.table).map((o) => ({ ...o, team: t.team }))).reduce((a, b) => (b.runs > a.runs ? b : a));
  return (
    <Card {...headOf(p)} label="Runs in each over" side={null} title={withCodes(p.state, `Best over: ${best.team.name} ${best.runs} in the ${ordinal(best.over)}`)} sub="Runs in each over">
      <Bars
        label="Runs in each over"
        told={told}
        step={best.runs > 24 ? 10 : 5}
        groups={Array.from({ length: overs }, (_, i) => ({ label: marked.includes(i + 1) ? String(i + 1) : null, bars: told.flatMap((t) => (t.table[i] ? [{ side: t.side, value: t.table[i].runs, wickets: t.table[i].wickets }] : [])) }))}
      />
    </Card>
  );
}

export function RunRates(p: Props<"runRates">) {
  const { Card } = useParts();
  const told = useTold(p);
  if (!told) return null;
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const overs = chartOvers(state.dls_overs ?? state.overs_per_innings, told.map((t) => t.table));
  const phases = told.map((t) => phaseRates(t.table, overs, perOver));
  const rate = (t: Told) => economyText(t.table.at(-1)!.cumulativeRuns, t.table.reduce((n, o) => n + o.balls, 0), perOver);
  return (
    <Card {...headOf(p)} label="Run rates" side={null} title={withCodes(state, told.map((t) => `${t.team.name} ${rate(t)}`).join(", "))} sub="Runs an over, in each part of the innings">
      <Bars
        label="Run rates"
        told={told}
        step={5}
        groups={phases[0]!.map((phase, i) => ({ label: phase.from === phase.to ? `Over ${phase.from}` : `Overs ${phase.from} to ${phase.to}`, bars: told.flatMap((t, k) => (phases[k]![i]!.runRate === null ? [] : [{ side: t.side, value: phases[k]![i]!.runRate!, text: phases[k]![i]!.runRate!.toFixed(1) }])) }))}
      />
    </Card>
  );
}

export function WagonWheel(p: Props<"wagonWheel">) {
  const { Card, Facts, chart: ink } = useParts();
  const { state, match, batterId } = p;
  const { name, shots, loaded } = useBatterShots(state, match, batterId);
  if (!loaded || !shots.length || !name) return null;
  const { bat } = battingMarks(state);
  const slot = batterId && batterId === state.non_striker_id ? "non_striker" : "striker";
  const b = batterNow(state, slot)!;
  const best = favouriteSector(sectorTotals(shots))!;
  const [c, r] = [H / 2, H / 2 - 4];
  const kinds = [
    { label: "Fours", ink: ink.four, of: (runs: number) => runs === 4 },
    { label: "Sixes", ink: ink.six, of: (runs: number) => runs === 6 },
    { label: "Other runs", ink: ink.run, of: (runs: number) => runs !== 4 && runs !== 6 },
  ];
  return (
    <Card {...headOf(p)} label={`Where ${name} scored`} side={bat.no} crest={bat} title={nameForms(name)} sub={`Most of it to ${best.label.toLowerCase()}: ${best.runs}`} figure={{ value: String(b.runs), note: ballsText(b.balls) }}>
      <Halves>
        <svg role="img" aria-label="Where the runs went" viewBox={`0 0 ${H} ${H}`} style={{ display: "block", height: H, margin: "0 auto" }}>
          <circle cx={c} cy={c} r={r} fill="none" stroke={ink.grid} strokeWidth={4} />
          <path d={describeDonutSegment(c, c, 0, r, best.angleStart, best.angleEnd)} fill={ink.grid} />
          <rect x={c - 12} y={c - 10} width={24} height={90} fill={ink.grid} />
          {shots.map((s) => {
            const to = polarToCartesian(c, c, r * s.reach, s.angle);
            return <line key={s.key} x1={c} y1={c} x2={to.x} y2={to.y} stroke={kinds.find((k) => k.of(s.runs))!.ink} strokeWidth={7} strokeLinecap="round" />;
          })}
        </svg>
        <Facts layout="grid" side={bat.no} items={known(["Fours", b.fours], ["Sixes", b.sixes], ["Strike rate", b.strikeRate])} />
      </Halves>
    </Card>
  );
}

export function Comparison(p: Props<"comparison">) {
  const { Card, Versus, Table } = useParts();
  const told = useTold(p);
  const at = told && stages(p.state, told);
  if (!at) return null;
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const open = isOpen(state, told[1]!.innings);
  const [left, right] = teamMarks(state).map((team) => ({ team, made: at[told.findIndex((t) => t.side === team.no)]! }));
  const half = ({ team, made }: { team: MatchSide; made: Stage }) => ({ team, value: scoreText(made.runs, made.wickets), note: open ? null : oversWords(made.balls, perOver) });
  const row = (label: string, of: (made: Stage) => string | number | null) => ({ id: label, cells: { left: of(left!.made), label, right: of(right!.made) } });
  return (
    <Card {...headOf(p)} label="Both sides at this stage" side={null} title={sentence(p, told)} sub={open ? `Both after ${oversWords(at[1].balls, perOver)}` : "The whole innings of both"} foot={{ end: stakes(state, match) }}>
      <Versus left={half(left!)} right={half(right!)} />
      <Table
        label="Both sides"
        columns={[
          { id: "left", label: left!.team.code, kind: "figure", align: "center" },
          { id: "label", label: "", kind: "text", align: "center" },
          { id: "right", label: right!.team.code, kind: "figure", align: "center" },
        ]}
        rows={[row("Fours", (m) => m.fours), row("Sixes", (m) => m.sixes), row("Extras", (m) => m.extras), row("Run rate", (m) => economyText(m.runs, m.balls, perOver))]}
      />
    </Card>
  );
}
