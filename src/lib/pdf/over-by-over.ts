import "server-only";
import type { MatchReportModel, OverData } from "~/lib/match-report";
import type { Strip } from "./flow";
import { INK, type Ink } from "./ink";
import { SERIES } from "./over-charts";
import type { Block, Paper, Words } from "./paper";
import { grid, HEAD, quiet, strong, tied } from "./parts";

const BALL = 10.5;
const LOOK: Record<OverData["balls"][number]["type"], readonly [ground: Ink, words: Ink]> = {
  dot: [INK.muted, INK.mutedText],
  single: [INK.border, INK.foreground],
  four: [INK.four, INK.card],
  six: [INK.six, INK.card],
  wicket: [INK.wicket, INK.card],
  extra: [INK.extra, INK.card],
};

/** Both innings over by over: the balls, what they brought and the score, then who bowled and who batted. */
export function overByOver(paper: Paper, { teams, rows }: NonNullable<MatchReportModel["overs"]>, short: (name: string) => string): Strip {
  const tr = grid(paper, [{ w: 16, size: 8.5, weight: "bold" }, {}, { w: 6 }, {}]);
  const cell = (over: OverData | null) => (over ? overCell(paper, over, short) : "–");
  return {
    head: tr([quiet("Over"), named(paper, teams[0], SERIES[0]), null, named(paper, teams[1], SERIES[1])], HEAD),
    rows: rows.map(([one, other], i) => tr([`${i + 1}`, cell(one), null, cell(other)], { pad: 2 })),
  };
}

/** A side by its colour in the charts. */
export function named(paper: Paper, name: string, colour: Ink, look = strong(name)): Block {
  return (w) => {
    const box = paper.text(look)(w - 8);
    return {
      ...box,
      draw: (x, y) => {
        paper.dot([x + 2.2, y + box.base - 2.6], 2.2, colour);
        box.draw(x + 8, y);
      },
    };
  };
}

const FIGURES = 62;

function overCell(paper: Paper, over: OverData, short: (name: string) => string): Block {
  const maidens = over.bowlerMaidens > 0 ? `, ${over.bowlerMaidens} m` : "";
  const bowler = [{ text: short(over.bowlerName), size: 7 }, quiet(tied(` ${over.bowlerWickets}/${over.bowlerRuns} (${over.bowlerOvers}${maidens})`))];
  const batters = quiet(over.batters.slice(0, 2).map((b) => tied(`${short(b.name)} ${b.runs} (${b.balls})`)).join(", "));
  return (w) => {
    const figures = paper.text([quiet(tied(`${over.runs} ${over.runs === 1 ? "run" : "runs"} `)), strong(`${over.cumulativeRuns}/${over.cumulativeWickets}`)], { align: "right" })(FIGURES);
    const balls = ballsOf(paper, over.balls)(w - FIGURES - 4);
    // The bowler as wide as they are, the batters in the rest.
    const own = Math.min(paper.widthOf(bowler) + 0.1, w / 2);
    const [left, right] = [paper.text(bowler)(own), paper.text(batters, { align: "right" })(w - own - 8)];
    return {
      h: balls.h + 1.5 + Math.max(left.h, right.h),
      base: balls.base,
      draw: (x, y) => {
        balls.draw(x, y);
        figures.draw(x + w - FIGURES, y + balls.base - figures.base);
        left.draw(x, y + balls.h + 1.5);
        right.draw(x + own + 8, y + balls.h + 1.5);
      },
    };
  };
}

/** The balls of an over as in the app, in as many lines as they need. */
function ballsOf(paper: Paper, balls: OverData["balls"]): Block {
  const look = { size: 6.5, weight: "semibold", align: "center" } as const;
  return (width) => {
    let [x, y] = [0, 0];
    const placed = balls.map((ball) => {
      const words: Words = ball.text === "0" ? { text: "•", size: 9 } : ball.text;
      const w = Math.max(BALL, paper.widthOf(words, look) + 5);
      if (x > 0 && x + w > width) [x, y] = [0, y + BALL + 2];
      const at = { x, y, w, h: BALL };
      x += w + 2;
      return { at, box: paper.text(words, { ...look, colour: LOOK[ball.type][1] })(w), ground: LOOK[ball.type][0] };
    });
    const line = placed[0]?.box.h ?? 0;
    return {
      h: y + BALL,
      base: (BALL - line) / 2 + (placed[0]?.box.base ?? 0),
      draw: (left, top) => {
        for (const { at, box, ground } of placed) {
          paper.fill({ ...at, x: left + at.x, y: top + at.y }, ground, BALL / 2);
          box.draw(left + at.x, top + at.y + (BALL - box.h) / 2);
        }
      },
    };
  };
}
