import "server-only";
import { matchFormatLabel, tossSentence } from "~/lib/cricket";
import { shortDate, timeOfDay } from "~/lib/dates";
import { matchSituation, type ExportTeamStats, type MatchReportModel } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import type { PlayerAward } from "~/lib/player-award";
import { matchTitle } from "~/lib/share-match";
import type { Section, Strip } from "./flow";
import { INK } from "./ink";
import { masthead, type Head } from "./masthead";
import { howRunsCame } from "./over-charts";
import type { Block, Paper, Words } from "./paper";
import { crest, grid, HEAD, inset, quiet, row, stack, strong, type Side } from "./parts";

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
    { items: [masthead(paper, headOf(told))] },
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
  // Typed by hand it is often "A v B".
  const rest = bare(title.replace(/ v /g, " vs ").replace(matchTitle({ team1: team1.name, team2: team2.name }), ""));
  // It keeps the name a side had when the match was made: "Semi-final 1: A vs B", "A vs B (Round 2)".
  const renamed = [team1, team2].some((t) => rest.includes(t.name));
  return renamed ? bare(rest.replace(/[^:]* vs [^(]*/, "")) : rest;
}

function headOf({ match, report, title, url, zone }: Told): Head {
  const line = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
  const winner = [match.team1, match.team2].find((t) => t.id === match.toss_winner_team_id);
  return {
    kind: isOver(match) ? "Official match record" : "Match report",
    title,
    facts: [
      line([report.scheduledAt && `${shortDate(report.scheduledAt, zone)}, ${timeOfDay(report.scheduledAt, zone)}`, match.venue, matchFormatLabel(match)]),
      line([ownWords(match), report.tournament, report.club]),
      winner ? tossSentence(winner.name, match.toss_decision) : "",
    ],
    url,
    scan: report.charts ? "Scan for every ball" : "Scan to open the match",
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
