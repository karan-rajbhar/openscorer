"use client";

/** The charts, each with one sentence that says what the picture shows. Drawn for a phone at arm's length: thick lines, few words. */

import type { ReactNode } from "react";
import { ordinal } from "~/lib/stands";
import type { LiveMatchState } from "../../types";
import { CARD_BODY, useParts, type ChartInk, type SideNo } from "../parts";
import {
  axisMax, ballsPerOverOf, ballsText, batterNow, battingMarks, chartOvers, describeDonutSegment, economyText, favouriteSector, isOpen, nameForms, overlayPhaseOf, oversWords, phaseRates,
  polarToCartesian, resultForms, runsPerOver, scoreText, sectorTotals, stageOf, teamMarks, useBatterShots, useInningsSeries, wholeInnings, withCodes, wormSeries, type InningsSeries, type MatchSide, type Stage,
} from "../shared";
import type { ElementBaseProps } from "../types";
import { footOf, headOf, joined, known, stakes, type Props } from "./words";

const W = CARD_BODY.mid;
const H = 500;
/** Left of the plot: the numbers of its lines. Under it: the overs. */
const LEFT = 70;
const FOOT = 50;

interface Told extends InningsSeries {
  team: MatchSide;
  /** "HAW 156-5": whose line or bar it is. */
  key: string;
  /** What they had when as many balls were bowled as in the other side's innings; after it all they made. */
  at: Stage;
}

/** The innings that have a ball bowled, in the order they were batted; null while they are read. `chased`: the second one is in play. */
function useTold({ state, match }: ElementBaseProps): { told: Told[]; chased: boolean; overs: number } | null {
  const series = (useInningsSeries(state, match) ?? []).filter((s) => s.table.length > 0).sort((a, b) => a.innings.innings_number - b.innings.innings_number);
  if (!series.length) return null;
  const last = series.at(-1)!;
  const open = isOpen(state, last.innings);
  const legal = open ? stageOf(last.balls, last.innings, Infinity).balls : 0;
  const told = series.map((s) => {
    const team = teamMarks(state)[s.side - 1]!;
    const { cumulativeRuns, cumulativeWickets } = s.table.at(-1)!;
    return { ...s, team, key: `${team.code} ${scoreText(cumulativeRuns, cumulativeWickets)}`, at: open ? stageOf(s.balls, s.innings, legal) : wholeInnings(s.innings) };
  });
  return { told, chased: open && told.length > 1, overs: chartOvers(state.dls_overs ?? state.overs_per_innings, told.map((t) => t.table)) };
}

/** "Riverside Rangers 12 ahead at this stage"; after the match how it ended; while one side has batted what it has made. */
function sentence({ state, match }: ElementBaseProps, told: Told[], chased: boolean): string[] {
  const [first, second] = told as [Told, Told?];
  if (!second) return withCodes(state, `${first.team.name} ${scoreText(first.at.runs, first.at.wickets)} after ${oversWords(first.at.balls, ballsPerOverOf(match))}`);
  if (overlayPhaseOf(state) === "done") return resultForms(state);
  const ahead = second.at.runs - first.at.runs;
  if (!ahead) return [chased ? "Level at this stage" : "Scores level"];
  const [{ name }, by] = [(ahead > 0 ? second : first).team, Math.abs(ahead)];
  // A Test goes on after these two innings.
  return withCodes(state, chased ? `${name} ${by} ahead at this stage` : `${name} led by ${by} ${by === 1 ? "run" : "runs"}`);
}

/** What a chart shows; in a Test it is of the first innings of both, whichever is in play. */
const shows = (state: LiveMatchState, what: string) => joined(state.innings_per_side === 2 && "First innings", what);

const inkOf = (ink: ChartInk, side: SideNo) => (side === 1 ? ink.side1 : ink.side2);

/** Overs with a number under them. */
const markedOvers = (overs: number): number[] => {
  const step = overs > 25 ? 10 : overs > 10 ? 5 : overs > 5 ? 2 : 1;
  return Array.from({ length: Math.floor(overs / step) }, (_, i) => (i + 1) * step);
};

/** The drawing, its lines across with their numbers, and the words under it. */
function Plot({ label, top, step, y, right = W, under, children }: { label: string; top: number; step: number; y: (n: number) => number; right?: number; under: Array<{ x: number; text: string }>; children: ReactNode }) {
  const { chart: ink } = useParts();
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} fontSize={ink.small} style={{ display: "block", width: "100%" }}>
      {Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((n) => (
        <g key={n}>
          <line x1={LEFT} x2={right} y1={y(n)} y2={y(n)} stroke={ink.grid} strokeWidth={2} />
          {n > 0 && (
            <text x={LEFT - 14} y={y(n) + ink.small / 3} textAnchor="end" fill={ink.quiet}>
              {n}
            </text>
          )}
        </g>
      ))}
      {under.map((u) => (
        <text key={u.text} x={u.x} y={H - 6} textAnchor="middle" fill={ink.quiet}>
          {u.text}
        </text>
      ))}
      {children}
    </svg>
  );
}

const Wicket = ({ x, y, ink }: { x: number; y: number; ink: ChartInk }) => <circle cx={x} cy={y} r={11} fill={ink.wicket} stroke={ink.onWicket} strokeWidth={4} />;

export function Worm(p: Props<"worm">) {
  const { Card, chart: ink } = useParts();
  const read = useTold(p);
  if (!read) return null;
  const { told, chased, overs } = read;
  const perOver = ballsPerOverOf(p.match);
  const most = Math.max(...told.map((t) => t.table.at(-1)!.cumulativeRuns));
  const step = most > 240 ? 100 : most > 100 ? 50 : 20;
  const top = axisMax(most, step);
  // Beside the plot: whose line it is.
  const right = W - 230;
  const x = (over: number) => LEFT + ((right - LEFT) * over) / overs;
  const y = (runs: number) => H - FOOT - ((H - FOOT - 30) * runs) / top;
  const lines = told.map((t) => {
    // An over in play is as long as the balls it has had.
    const points = wormSeries(t.table).map((q, i) => ({ ...q, x: x(i && i - 1 + Math.min(1, t.table[i - 1]!.balls / perOver)), y: y(q.runs) }));
    return { ...t, points, end: points.at(-1)! };
  });
  // Two names at one height: the side with more stands above.
  const names = lines.map((l) => l.end.y);
  if (names.length > 1 && Math.abs(names[0]! - names[1]!) < ink.large * 1.2) {
    const [middle, up] = [(names[0]! + names[1]!) / 2, names[0]! <= names[1]! ? 0 : 1];
    names[up] = middle - ink.large * 0.6;
    names[1 - up] = middle + ink.large * 0.6;
  }
  return (
    <Card {...headOf(p)} label="Runs, over by over" side={null} title={sentence(p, told, chased)} sub={shows(p.state, "Runs, over by over")}>
      <Plot label="Runs, over by over" top={top} step={step} y={y} right={right} under={markedOvers(overs).map((n, i, all) => ({ x: x(n), text: i === all.length - 1 ? `${n} overs` : String(n) }))}>
        {lines.map((l, i) => (
          <g key={l.side}>
            <polyline points={l.points.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke={inkOf(ink, l.side)} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
            {l.points.map((q) => q.wickets > 0 && <Wicket key={q.over} {...q} ink={ink} />)}
            <text x={l.end.x + 22} y={names[i]! + ink.large / 3} fontSize={ink.large} fontWeight={700} fill={inkOf(ink, l.side)}>
              {l.key}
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
  text?: string;
  wickets?: number;
}

/** Bars side by side in the colours of their sides; whose they are stands over them. */
function Bars({ label, told, groups, step }: { label: string; told: Told[]; groups: Array<{ label: string; bars: Bar[] }>; step: number }) {
  const { chart: ink } = useParts();
  const top = axisMax(Math.max(...groups.flatMap((g) => g.bars.map((b) => b.value))), step);
  const y = (n: number) => H - FOOT - ((H - FOOT - 80) * n) / top;
  const group = (W - LEFT) / groups.length;
  const width = Math.min(130, (group * 0.84) / told.length);
  const middle = (i: number) => LEFT + group * (i + 0.5);
  return (
    // The number of the fiftieth over is wider than its bars.
    <Plot label={label} top={top} step={step} y={y} under={groups.flatMap((g, i) => (g.label ? [{ x: Math.min(middle(i), W - ink.small), text: g.label }] : []))}>
      {told.map((t, i) => (
        <g key={t.side} transform={`translate(${W - 340 * (told.length - i)} 0)`}>
          <rect y={4} width={34} height={34} fill={inkOf(ink, t.side)} />
          <text x={48} y={34} fontSize={ink.large} fontWeight={700} fill={ink.text}>
            {t.key}
          </text>
        </g>
      ))}
      {groups.flatMap((g, i) =>
        g.bars.map((b) => {
          const x = middle(i) + (told.findIndex((t) => t.side === b.side) - told.length / 2) * width;
          const round = Math.min(ink.round, y(0) - y(b.value));
          return (
            <g key={`${i} ${b.side}`}>
              <path d={`M${x + 2} ${y(0)}V${y(b.value) + round}q0 ${-round} ${round} ${-round}H${x + width - 2 - round}q${round} 0 ${round} ${round}V${y(0)}z`} fill={inkOf(ink, b.side)} />
              {b.text && (
                <text x={x + width / 2} y={y(b.value) - 12} textAnchor="middle" fontSize={ink.large} fontWeight={700} fill={ink.text}>
                  {b.text}
                </text>
              )}
              {Array.from({ length: b.wickets ?? 0 }, (_, w) => (
                <Wicket key={w} x={x + width / 2} y={y(b.value) - 16 - w * 25} ink={ink} />
              ))}
            </g>
          );
        }),
      )}
    </Plot>
  );
}

export function RunsPerOver(p: Props<"runsPerOver">) {
  const { Card } = useParts();
  const read = useTold(p);
  if (!read) return null;
  const { told, overs } = read;
  const marked = markedOvers(overs);
  const best = told.flatMap((t) => runsPerOver(t.table).map((o) => ({ ...o, name: t.team.name }))).reduce((a, b) => (b.runs > a.runs ? b : a));
  const groups = Array.from({ length: overs }, (_, i) => ({
    label: marked.includes(i + 1) ? String(i + 1) : "",
    bars: told.flatMap((t) => (t.table[i] ? [{ side: t.side, value: t.table[i].runs, wickets: t.table[i].wickets }] : [])),
  }));
  return (
    <Card {...headOf(p)} label="Runs in each over" side={null} title={withCodes(p.state, `Best over: ${best.name} ${best.runs} in the ${ordinal(best.over)}`)} sub={shows(p.state, "Runs in each over")}>
      <Bars label="Runs in each over" told={told} step={best.runs > 24 ? 10 : 5} groups={groups} />
    </Card>
  );
}

export function RunRates(p: Props<"runRates">) {
  const { Card } = useParts();
  const read = useTold(p);
  if (!read) return null;
  const { told, overs } = read;
  const perOver = ballsPerOverOf(p.match);
  const rates = told.map((t) => ({ ...t, phases: phaseRates(t.table, overs, perOver), rate: economyText(t.table.at(-1)!.cumulativeRuns, t.table.reduce((n, o) => n + o.balls, 0), perOver) }));
  // No ball that counts yet: no rate.
  const said = rates.flatMap((t) => (t.rate ? [`${t.team.name} ${t.rate}`] : []));
  if (!said.length) return null;
  const groups = rates[0]!.phases
    .map(({ from, to }, i) => ({
      label: from === to ? `Over ${from}` : `Overs ${from} to ${to}`,
      bars: rates.flatMap(({ side, phases }) => (phases[i]!.runRate === null ? [] : [{ side, value: phases[i]!.runRate!, text: phases[i]!.runRate!.toFixed(1) }])),
    }))
    // Not the overs that nobody has reached yet.
    .filter((g) => g.bars.length > 0);
  return (
    <Card {...headOf(p)} label="Run rates" side={null} title={withCodes(p.state, said.join(", "))} sub={shows(p.state, "Runs an over, in each part of the innings")}>
      <Bars label="Run rates" told={told} step={5} groups={groups} />
    </Card>
  );
}

export function WagonWheel(p: Props<"wagonWheel">) {
  const { Card, chart: ink } = useParts();
  const { state, match, batterId } = p;
  const { name, shots } = useBatterShots(state, match, batterId);
  const b = batterNow(state, batterId && batterId === state.non_striker_id ? "non_striker" : "striker");
  if (!shots.length || !name || !b) return null;
  const { bat } = battingMarks(state);
  const best = favouriteSector(sectorTotals(shots))!;
  const c = H / 2;
  const r = c - 4;
  const kinds = [
    { label: "From fours", ink: ink.four, runs: 4 * (b.fours ?? 0) },
    { label: "From sixes", ink: ink.six, runs: 6 * (b.sixes ?? 0) },
    { label: "From the rest", ink: ink.run, runs: b.runs - 4 * (b.fours ?? 0) - 6 * (b.sixes ?? 0) },
  ].filter((k) => k.runs > 0);
  return (
    <Card
      {...headOf(p)}
      label={`Where ${name} scored`}
      side={bat.no}
      crest={bat}
      title={nameForms(name)}
      sub={`Most runs to ${best.label.toLowerCase()}: ${best.runs}`}
      figure={{ value: String(b.runs), note: ballsText(b.balls) }}
      foot={footOf(known(["Strike rate", b.strikeRate]))}
    >
      <svg role="img" aria-label="Where the runs went" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%" }}>
        <g transform="translate(120 0)">
          <circle cx={c} cy={c} r={r} fill="none" stroke={ink.grid} strokeWidth={4} />
          <path d={describeDonutSegment(c, c, 0, r, best.angleStart, best.angleEnd)} fill={ink.grid} />
          <rect x={c - 12} y={c - 10} width={24} height={90} fill={ink.grid} />
          {shots.map((s) => {
            const to = polarToCartesian(c, c, r * s.reach, s.angle);
            return <line key={s.key} x1={c} y1={c} x2={to.x} y2={to.y} stroke={s.runs === 4 ? ink.four : s.runs === 6 ? ink.six : ink.run} strokeWidth={7} strokeLinecap="round" />;
          })}
        </g>
        {kinds.map((k, i) => (
          <g key={k.label} transform={`translate(760 ${c + (i - (kinds.length - 1) / 2) * 90})`} fontSize={ink.large} fill={ink.text}>
            <line x2={60} stroke={k.ink} strokeWidth={14} strokeLinecap="round" />
            <text x={92} y={ink.large / 3}>
              {k.label}
            </text>
            <text x={420} y={ink.large / 3} textAnchor="end" fontWeight={700}>
              {k.runs}
            </text>
          </g>
        ))}
      </svg>
    </Card>
  );
}

export function Comparison(p: Props<"comparison">) {
  const { Card, Versus, Table } = useParts();
  const read = useTold(p);
  if (!read || read.told.length < 2) return null;
  const { told, chased } = read;
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const [left, right] = teamMarks(state).map((team) => ({ team, made: told.find((t) => t.side === team.no)!.at })) as [{ team: MatchSide; made: Stage }, { team: MatchSide; made: Stage }];
  const half = ({ team, made }: typeof left) => ({ team, value: scoreText(made.runs, made.wickets), note: chased ? null : oversWords(made.balls, perOver) });
  const row = (label: string, of: (made: Stage) => string | number | null) => ({ id: label, cells: { left: of(left.made), label, right: of(right.made) } });
  const sub = chased ? `Both after ${oversWords(left.made.balls, perOver)}` : state.innings_per_side === 2 ? "First innings" : "Both innings";
  return (
    <Card {...headOf(p)} label="Both sides at this stage" side={null} title={sentence(p, told, chased)} sub={sub} foot={footOf([], stakes(state, match, true))}>
      <Versus left={half(left)} right={half(right)} />
      <Table
        label="Both sides"
        columns={[
          { id: "left", label: "", says: left.team.name, kind: "figure", align: "center" },
          { id: "label", label: "", kind: "text", align: "center" },
          { id: "right", label: "", says: right.team.name, kind: "figure", align: "center" },
        ]}
        rows={[row("Fours", (m) => m.fours), row("Sixes", (m) => m.sixes), row("Run rate", (m) => economyText(m.runs, m.balls, perOver)), row("Extras", (m) => m.extras)]}
      />
    </Card>
  );
}
