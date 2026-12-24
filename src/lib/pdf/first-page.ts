import "server-only";
import { matchFormatLabel, tossSentence } from "~/lib/cricket";
import { shortDate, timeOfDay } from "~/lib/dates";
import { matchSituation, type ExportTeamStats, type MatchReportModel } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import type { PlayerAward } from "~/lib/player-award";
import { matchTitle } from "~/lib/share-match";
import type { Item, Section, Strip } from "./flow";
import { INK } from "./ink";
import { howRunsCame } from "./over-charts";
import type { Block, Paper, Words } from "./paper";
import { brandMark, crest, grid, HEAD, inset, qrCode, quiet, row, stack, strong, type Side } from "./parts";

export interface Told {
  match: Match;
  report: MatchReportModel;
  /** In the order they batted. */
  sides: readonly [Side, Side];
  /** "Harbour Kites vs Mill Owls". */
  title: string;
  /** The match's page. */
  url: string;
  zone: string;
  /** A ball was bowled, or an innings given away. */
  begun: boolean;
}

const isPlayed = ({ status }: Match) => status === "live" || status === "innings_break";
export const isOver = ({ status }: Match) => status === "completed" || status === "abandoned";

/** The whole story: which match, how it ended, who did it and how the runs came. */
export function firstPage(paper: Paper, told: Told): Section[] {
  const { summary, charts } = told.report;
  return [
    { items: [masthead(paper, told)] },
    {
      items: [
        result(paper, told),
        ...summary.flatMap((stats) => bestOf(paper, stats)),
        ...(charts ? [howRunsCame(paper, charts)] : []),
      ],
    },
  ];
}

/** What a match's title says beside the two names: "Semi-final 1", "Round 2", "Sunday tennis ball". */
export function ownWords({ title, team1, team2 }: Pick<Match, "title" | "team1" | "team2">): string {
  const bare = (text: string) => text.replace(/^[\s:(]+|[\s:)]+$/g, "");
  const rest = bare(title.replace(matchTitle({ team1: team1.name, team2: team2.name }), ""));
  // It keeps the name a side had when the match was made: "Semi-final 1: A vs B", "A vs B (Round 2)".
  const renamed = [team1, team2].some((t) => rest.includes(t.name));
  return renamed ? bare(rest.replace(/[^:]* vs [^(]*/, "")) : rest;
}

function masthead(paper: Paper, { match, report, title, url, zone }: Told): Item {
  const line = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
  const winner = [match.team1, match.team2].find((t) => t.id === match.toss_winner_team_id);
  const facts = [
    line([report.scheduledAt && `${shortDate(report.scheduledAt, zone)}, ${timeOfDay(report.scheduledAt, zone)}`, match.venue, matchFormatLabel(match)]),
    line([ownWords(match), report.tournament, report.club]),
    winner ? tossSentence(winner.name, match.toss_decision) : "",
  ].filter(Boolean);
  const about = stack([
    brand(paper, isOver(match) ? "Official match record" : "Match report", url),
    paper.text(title, { size: 18, weight: "bold" }),
    stack(facts.map((fact) => paper.text(quiet(fact, 8.5))), 1),
  ], 7);
  return {
    columns: [
      [about],
      [qrCode(paper, url), paper.text(quiet(report.charts ? "Scan for every ball" : "Scan to open the match", 6.5), { align: "center" })],
    ],
    shares: [455, 70],
  };
}

/** Mark and name as on the site's bar, what this paper is, and where on the site it lives. */
function brand(paper: Paper, label: string, url: string): Block {
  const look = { size: 12.5, weight: "bold" } as const;
  const address = { text: url.replace(/^https:\/\//, ""), size: 6.5, colour: INK.link };
  return (w) => {
    const name = paper.text("OpenScorer", look)(w);
    const said = paper.text(quiet(label, 8))(w);
    const own = paper.widthOf(address) + 0.1;
    const at = paper.text(address)(own);
    return {
      h: 20,
      base: 0,
      draw: (x, y) => {
        brandMark(paper, x, y, 20);
        const top = y + (20 - name.h) / 2;
        const end = x + 27 + paper.widthOf("OpenScorer", look);
        name.draw(x + 27, top);
        paper.dot([end + 3, top + name.base - 1.6], 1.6, INK.live);
        said.draw(end + 12, top + name.base - said.base);
        at.draw(x + w - own, top + name.base - at.base);
        paper.link({ x: x + w - own, y: top, w: own, h: name.h }, url);
      },
    };
  };
}

/** Both sides with their score, how it ended, and who did most for it. */
function result(paper: Paper, told: Told): Block {
  const { match, report, sides } = told;
  const award = match.status === "completed" ? report.playerOfTheMatch : null;
  return inset(paper, stack([
    ...sides.map((side, i) => sideRow(paper, match, side, told.begun ? report.summary[i]!.scoreLine : "")),
    ...endOf(paper, told),
    ...(award ? [awardOf(paper, award)] : []),
  ], 8), { pad: [14, 12], line: INK.input, radius: 10 });
}

function sideRow(paper: Paper, match: Match, side: Side, scoreLine: string): Block {
  // "178/5 (20.0)": the score large, its overs beside it. "213 & 306" has none, and "Yet to bat" is no score.
  const [score = "", overs] = scoreLine.replace(")", "").split(" (");
  const winner = [match.team1, match.team2].find((t) => t.id === match.winning_team_id);
  const colour = winner && winner.name !== side.name ? INK.mutedText : INK.foreground;
  const words: Words = /\d/.test(score) ? [{ text: score, size: score.length > 14 ? 13 : 18, weight: "bold", colour }, quiet(overs ? ` ${overs}\u00a0ov` : "", 8.5)] : quiet(score, 8.5);
  return row([[crest(paper, side, 26), 26], [paper.text({ text: side.name, size: 13, weight: "semibold", colour })], [paper.text(words, { align: "right" }), 190]], 11);
}

/** The result and who goes through; while it is played, where it stood when this was made. */
function endOf(paper: Paper, { match, report, zone, begun }: Told): Block[] {
  const look = { size: 10, weight: "semibold" } as const;
  if (isPlayed(match)) {
    const at = `${timeOfDay(report.generatedAt, zone)} on ${shortDate(report.generatedAt, zone)}`;
    return [stack([paper.text([{ text: "In progress", colour: INK.live }, quiet(` at ${at}`, 8.5)], look), paper.text(matchSituation(match), look)], 1)];
  }
  const said = match.status === "scheduled" ? "Not started yet" : matchSituation(match);
  const colour = match.winning_team_id || match.through ? INK.link : INK.foreground;
  return [paper.text([{ text: said, colour }, ...(begun ? [] : [quiet(" · No ball bowled", 8.5)])], look)];
}

const counted = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);

function awardOf(paper: Paper, { name, team, batting, bowling }: PlayerAward): Block {
  const figures = [
    batting && { big: `${batting.runs}${batting.notOut ? "*" : ""}`, under: [`off ${batting.balls}`, counted(batting.fours, "four", "fours"), counted(batting.sixes, "six", "sixes")] },
    bowling && { big: `${bowling.wickets}/${bowling.runs}`, under: [`in ${bowling.overs} overs`, counted(bowling.maidens, "maiden", "maidens")] },
  ].filter((f) => f !== null);
  return inset(paper, row([
    [stack([paper.text({ text: "Player of the match", size: 7.5, colour: INK.link }), paper.text([strong(name, 11), ...(team ? [quiet(` ${team}`, 8)] : [])])])],
    ...figures.map(({ big, under }) => [stack([paper.text({ text: big, size: 14, weight: "bold" }, { align: "right" }), paper.text(quiet(under.filter(Boolean).join(" · ")), { align: "right" })]), 118] as const),
  ], 10), { pad: [10, 6], ground: INK.soft, radius: 7 });
}

/** The three who batted best, and beside them the three who bowled best at them. */
function bestOf(paper: Paper, { name, batters, bowlers, bowlingSide }: ExportTeamStats): Strip[] {
  if (batters.length + bowlers.length === 0) return [];
  const half = [{ weight: "semibold", size: 8.5 }, { w: 34, weight: "bold", size: 9.5, align: "right" }, { w: 26, size: 7.5, colour: INK.mutedText }] as const;
  const tr = grid(paper, [...half, { w: 4 }, ...half]);
  const none = [null, null, null] as const;
  return [{
    head: tr([{ cell: [quiet("Batting "), strong(name)], over: 3 }, null, { cell: [quiet("Bowling "), strong(bowlingSide)], over: 3 }], HEAD),
    rows: Array.from({ length: Math.max(batters.length, bowlers.length) }, (_, i) => {
      const [bat, ball] = [batters[i], bowlers[i]];
      return tr([
        ...(bat ? [bat.name, `${bat.runs}${bat.notOut ? "*" : ""}`, `(${bat.balls})`] : none), null,
        ...(ball ? [ball.name, `${ball.wickets}/${ball.runs}`, `(${ball.overs})`] : none),
      ], { pad: 1.5 });
    }),
  }];
}
