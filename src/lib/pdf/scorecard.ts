import "server-only";
import type { ReportInnings } from "~/lib/match-report";
import { ordinal } from "~/lib/stands";
import type { Item, Strip } from "./flow";
import { INK } from "./ink";
import type { Block, Paper } from "./paper";
import { crest, grid, HEAD, quiet, row, stack, strong, tied, type Side } from "./parts";

interface Card {
  inn: ReportInnings;
  side: Side;
  /** The side that bowled. */
  bowling: string;
  /** Every wicket this side had has fallen. */
  allOut: boolean;
  /** A name as short as it can be, where many stand on a line. */
  short: (name: string) => string;
  /** "(c)" or "(wk)" behind the name of the captain and the keeper. */
  mark: (name: string) => string;
}

/** One innings: who batted, beside it how the wickets fell and who batted together, and who bowled under both. */
export function scorecard(paper: Paper, card: Card): Item[] {
  const { inn } = card;
  const beside = [
    ...(inn.fallOfWickets.length > 0 ? [falls(paper, card)] : []),
    ...(inn.partnerships.length > 0 ? [stands(paper, card)] : []),
  ];
  return [
    inningsHead(paper, card),
    ...(inn.batters.length === 0 ? [] : beside.length > 0 ? [{ columns: [[batting(paper, card)], beside], shares: [3, 2] }] : [batting(paper, card)]),
    ...(inn.batters.length + inn.bowlers.length > 0 || inn.forfeited ? [] : [paper.text(quiet("Only the score was entered: nobody's figures.", 8))]),
    ...(inn.bowlers.length > 0 ? [bowlingOf(paper, card)] : []),
  ];
}

function inningsHead(paper: Paper, { inn, side }: Card): Block {
  const facts = [inn.target && `Target ${inn.target}`, inn.inProgress && "In progress"].filter(Boolean).join(" · ");
  const score = [{ text: inn.score, size: 16, weight: "bold" } as const, ...(inn.forfeited ? [] : [quiet(` ${inn.overs}\u00a0ov`, 8)])];
  return row([
    [crest(paper, side, 24), 24],
    [stack([paper.text(quiet(inn.heading, 7.5)), paper.text(strong(side.name, 12))])],
    [stack([paper.text(score, { align: "right" }), ...(facts ? [paper.text(quiet(facts, 7.5), { align: "right" })] : [])]), 190],
  ], 9);
}

/** "all out", "7 wkts", "7 wkts dec". */
const wicketsOf = ({ inn, allOut }: Card) => (allOut ? "all out" : `${inn.wickets} ${inn.wickets === 1 ? "wkt" : "wkts"}${inn.declared ? " dec" : ""}`);

/** A figure on a ground when it is a good one, on a green one when it is a great one. */
export function figure(paper: Paper, value: number, [good, great]: readonly [number, number], words = `${value}`): Block {
  const on = value >= great ? { colour: INK.card, ground: INK.brand } : value >= good ? { colour: INK.link, ground: INK.soft } : null;
  const text = paper.text(words, { size: 8.5, weight: "bold", align: "right", ...(on && { colour: on.colour }) });
  return (w) => {
    const box = text(w);
    return {
      ...box,
      draw: (x, y) => {
        const own = paper.widthOf(words, { size: 8.5, weight: "bold" });
        if (on) paper.fill({ x: x + w - own - 4, y: y - 0.2, w: own + 8, h: box.h + 0.4 }, on.ground, 5);
        box.draw(x, y);
      },
    };
  };
}

function batting(paper: Paper, card: Card): Strip {
  const { inn } = card;
  const tr = grid(paper, [
    { share: 3, weight: "semibold" },
    { share: 4, size: 7, colour: INK.mutedText },
    { w: 18, align: "right" }, { w: 15, align: "right" }, { w: 10, align: "right" }, { w: 10, align: "right" },
    { w: 22, align: "right", colour: INK.mutedText },
  ]);
  const { extras } = inn;
  return {
    head: tr([strong("Batting"), null, ...["R", "B", "4s", "6s", "SR"].map((h) => quiet(h))], HEAD),
    rows: [
      ...inn.batters.map((b) => tr([[b.name, quiet(card.mark(b.name))], b.notOut ? { text: b.dismissal, colour: INK.link } : b.dismissal, figure(paper, b.runs, [50, 100]), `${b.balls}`, `${b.fours}`, `${b.sixes}`, b.strikeRate])),
      tr([{ cell: [{ text: "Extras ", weight: "medium" }, quiet(extras.detail)], over: 2 }, { text: `${extras.total}`, size: 8.5, weight: "bold" }], { line: false }),
      tr([{ cell: ["Total ", quiet(`${wicketsOf(card)}, ${inn.overs} ov`)], over: 2 }, { text: `${inn.runs}`, size: 9, weight: "bold" }, { cell: quiet(`Run rate ${inn.runRate}`), over: 4 }], { ...HEAD, ground: INK.soft }),
      ...notes(paper, card),
    ],
    last: 4,
  };
}

function notes(paper: Paper, { inn, mark }: Card): Block[] {
  const tr = grid(paper, [{ size: 7, colour: INK.mutedText }]);
  return [
    ...(inn.didNotBat.length > 0 ? [[strong(inn.inProgress ? "Yet to bat " : "Did not bat ", 7), inn.didNotBat.map((n) => tied(n) + mark(n)).join(", ")]] : []),
    ...(inn.boundaries ? [inn.boundaries] : []),
  ].map((words, i) => tr([words], { line: false, pad: i === 0 ? 3 : 0 }));
}

/** "3-59 S Fernandes 5.6 ov", down the one column and then the other. */
function falls(paper: Paper, { inn, short }: Card): Strip {
  const tr = grid(paper, [{ size: 7 }, { size: 7 }]);
  const said = inn.fallOfWickets.map((f) => [strong(f.score, 7), ` ${short(f.name)} `, quiet(`${f.over}\u00a0ov`)]);
  const half = Math.ceil(said.length / 2);
  return {
    head: tr([{ cell: strong("Fall of wickets"), over: 2 }], HEAD),
    rows: said.slice(0, half).map((f, i) => tr([f, said[half + i] ?? null])),
  };
}

function stands(paper: Paper, { inn, short }: Card): Strip {
  const best = Math.max(1, ...inn.partnerships.map((p) => p.runs));
  const tr = grid(paper, [{ w: 14, size: 7, colour: INK.mutedText }, { size: 7 }, { w: 18, align: "right" }, { w: 16, size: 7, align: "right", colour: INK.mutedText }]);
  return {
    head: tr([{ cell: strong("Partnerships"), over: 2 }, quiet("Runs"), quiet("Balls")], HEAD),
    rows: inn.partnerships.map((p) => {
      const extras = Math.max(0, p.runs - p.batter1.runs - p.batter2.runs);
      const of = (b: typeof p.batter1) => [tied(`${short(b.name)} `), strong(`${b.runs}`, 7), quiet(`\u00a0(${b.balls})`)];
      const words = tr([ordinal(p.wicketNumber), [...of(p.batter1), ", ", ...of(p.batter2), ...(extras > 0 ? [quiet(` +${extras}`)] : [])], figure(paper, p.runs === best ? 50 : 0, [50, 100], `${p.runs}${p.isUnbroken ? "*" : ""}`), `${p.balls}`], { line: false, pad: 1 });
      return bar(paper, words, [p.batter1.runs, p.batter2.runs, extras], best);
    }),
  };
}

/** The one, the other, and extras: as in the app. */
const PARTS = [[INK.brand, 1], [INK.brand, 0.45], [INK.input, 1]] as const;

/** A stand's line is as long as it was against the best one, and split by who made the runs. */
function bar(paper: Paper, of: Block, parts: readonly number[], best: number): Block {
  return (w) => {
    const box = of(w);
    return {
      h: box.h + 2.5,
      base: box.base,
      draw: (x, y) => {
        box.draw(x, y);
        paper.rule(x, y + box.h + 1.25, w);
        let left = x;
        parts.forEach((runs, i) => {
          const long = (runs / best) * w;
          const [colour, share] = PARTS[i]!;
          if (long > 0) paper.fill({ x: left, y: y + box.h + 0.5, w: long, h: 1.5 }, colour, 0.75, share);
          left += long;
        });
      },
    };
  };
}

function bowlingOf(paper: Paper, { inn, bowling }: Card): Strip {
  const heads = ["O", "M", "R", "W", "Econ", "Dots", "4s", "6s", "Wides", "No balls"];
  const tr = grid(paper, [{ w: 150, weight: "semibold" }, ...heads.map((_, i) => ({ align: "right" as const, ...(i > 3 && { colour: INK.mutedText }) }))]);
  const known = (n: number | null) => (n === null ? "–" : `${n}`);
  return {
    head: tr([[strong("Bowling "), quiet(bowling)], ...heads.map((h) => quiet(h))], HEAD),
    rows: inn.bowlers.map((b) => tr([b.name, b.overs, `${b.maidens}`, `${b.runs}`, figure(paper, b.wickets, [3, 5]), b.economy, known(b.dots), known(b.fours), known(b.sixes), `${b.wides}`, `${b.noBalls}`])),
  };
}
