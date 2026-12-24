import "server-only";
import { limitsOfInnings } from "~/app/matches/[id]/score/innings-notice";
import { roleMark, sidesInBattingOrder } from "~/lib/cricket";
import { shortDate, timeOfDay } from "~/lib/dates";
import { buildMatchReport, type MatchReportModel, type ReportInnings } from "~/lib/match-report";
import type { Match, MatchTeam } from "~/lib/match-types";
import { matchTitle } from "~/lib/share-match";
import { initialAndSurname } from "~/lib/surname";
import { firstPage, isOver } from "./first-page";
import { drawPdf, type Item, type Pdf, type Section, type Strip } from "./flow";
import { INK, type Ink } from "./ink";
import { named, overByOver } from "./over-by-over";
import { howRunsCame, SERIES } from "./over-charts";
import type { Block, Paper, Words } from "./paper";
import { grid, HEAD, quiet, stack, strong, tied, type Side } from "./parts";
import { scorecard } from "./scorecard";

export interface MatchReportOptions {
  /** The match's page: what the code opens. */
  url: string;
  /** The zone its times are said in. */
  zone: string;
  /** The sides' logos as PNGs, in the order they batted. */
  logos?: readonly (Buffer | null)[];
  now?: Date;
}

/** "Harbour Kites v Mill Owls, 20 Jul 2026.pdf": what people find again among their files. */
function fileName({ teams: [a, b], scheduledAt }: MatchReportModel, zone: string): string {
  const name = [`${a.name} v ${b.name}`, shortDate(scheduledAt, zone)].filter(Boolean).join(", ");
  return `${name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim()}.pdf`;
}

/** A match as a report on paper: the whole story on the first page, then the scorecards and how it went. */
export async function matchReportPdf(match: Match, { url, zone, logos = [], now }: MatchReportOptions): Promise<Pdf & { name: string }> {
  const report = buildMatchReport(match, url, now);
  const sides = report.teams.map((t, i): Side => ({ ...t, logo: logos[i] })) as [Side, Side];
  const title = matchTitle({ team1: sides[0].name, team2: sides[1].name });
  const begun = report.innings.some(hasPlay);
  const pdf = await drawPdf(title, (paper) => ({
    about: [title, shortDate(report.scheduledAt, zone), report.tournament ?? report.club].filter(Boolean).join(" · "),
    sections: [
      ...firstPage(paper, { match, report, sides, title, url, zone, begun }),
      ...inningsOf(paper, match, report, sides),
      ...restOf(paper, match, report, zone),
    ],
  }));
  return { ...pdf, name: fileName(report, zone) };
}

// --- The scorecards ---------------------------------------------------------

/** An innings is opened before its first ball: without one there is nothing to show. */
const hasPlay = (inn: ReportInnings) => inn.batters.length + inn.bowlers.length + inn.runs > 0 || inn.forfeited;

/** Names as short as they can be told apart: two who share a first letter and a surname keep theirs whole. */
function shortNames({ innings }: MatchReportModel): (name: string) => string {
  const all = new Set(innings.flatMap((i) => [...i.batters, ...i.bowlers, ...i.fallOfWickets].map((p) => p.name).concat(i.didNotBat)));
  const count = new Map<string, number>();
  for (const name of all) count.set(initialAndSurname(name), (count.get(initialAndSurname(name)) ?? 0) + 1);
  return (name) => ((count.get(initialAndSurname(name)) ?? 0) > 1 ? name : initialAndSurname(name));
}

/** "(c)" and "(wk)" as cricket writes them, from the squad. Of two with one name it cannot say which. */
function marksOf({ team_players = [] }: MatchTeam): (name: string) => string {
  return (name) => {
    const [player, another] = team_players.filter((p) => p.user?.full_name === name);
    return !player || another || player.role_in_team === "vice_captain" ? "" : tied(roleMark(player.role_in_team));
  };
}

function inningsOf(paper: Paper, match: Match, report: MatchReportModel, sides: [Side, Side]): Section[] {
  const short = shortNames(report);
  const batted = sidesInBattingOrder(match).map(({ team }) => team);
  return report.innings.filter(hasPlay).map((inn) => {
    const { innings_number, team_id } = match.innings!.find((i) => i.id === inn.id)!;
    const own = team_id === batted[0]?.id ? 0 : 1;
    return {
      items: scorecard(paper, {
        inn,
        side: sides[own],
        bowling: sides[1 - own]!.name,
        allOut: !inn.declared && inn.wickets >= limitsOfInnings(match, innings_number).wicketsCap,
        short,
        mark: marksOf(batted[own]!),
      }),
      continued: paper.text([strong(`${sides[own].name}, ${inn.heading}`), quiet(", continued", 8)]),
    };
  });
}

// --- How it went, and what is known of the match ----------------------------

function restOf(paper: Paper, match: Match, report: MatchReportModel, zone: string): Section[] {
  const over = isOver(match);
  // As of when this is the record; while it is played, the first page says so.
  const made = over ? [{ label: "Report made", value: `${shortDate(report.generatedAt, zone)}, ${timeOfDay(report.generatedAt, zone)}` }] : [];
  const known = [...(report.phases ? [phases(paper, report.phases)] : []), information(paper, [...report.info.filter((r) => !SAID.has(r.label)), ...made])];
  return [
    { items: report.impact.length > 0 ? [{ columns: [known, [impact(paper, report.impact)]], shares: [1, 1] }] : known, fills: "any page" },
    ...(report.laterCharts ? [{ items: [howRunsCame(paper, report.laterCharts)], fills: "any page" as const, spare: true }] : []),
    ...(report.overs ? [{ items: [overByOver(paper, report.overs, shortNames(report))] }] : []),
    // On the page with the result, or at the end.
    ...(report.tournament && over ? [{ items: [signoff(paper, report.signoff)], fills: "first page" as const }] : []),
  ];
}

function phases(paper: Paper, { teams, rows }: NonNullable<MatchReportModel["phases"]>): Strip {
  const tr = grid(paper, [{ weight: "semibold" }, { w: 52, align: "right" }, { w: 52, align: "right" }, { w: 32, align: "right", size: 7, colour: INK.mutedText }]);
  const said = (s: (typeof rows)[number]["sides"][number]): Words => (s ? [strong(s.score), quiet(` ${s.runRate}`)] : "–");
  const aheadOf = (ahead: (typeof rows)[number]["ahead"]) => (ahead === null ? "–" : ahead === "even" ? "Even" : teams[ahead]);
  return {
    head: tr([strong("Phase by phase"), ...teams.map((t, i) => overFigures(paper, t, i)), quiet("Ahead")], HEAD),
    rows: rows.map((r) => tr([[r.name, quiet(` ${r.overs.replace("Overs ", "")}`)], ...r.sides.map(said), aheadOf(r.ahead)], { pad: 1.5 })),
  };
}

/** A side by its colour, at the right end of its column. */
function overFigures(paper: Paper, name: string, i: number): Block {
  return (w) => {
    const own = Math.min(w, paper.widthOf(name, { size: 7 }) + 8.1);
    const box = named(paper, name, SERIES[i]!, quiet(name))(own);
    return { ...box, draw: (x, y) => box.draw(x + w - own, y) };
  };
}

function impact(paper: Paper, leaders: MatchReportModel["impact"]): Strip {
  const tr = grid(paper, [{ w: 7, size: 7, colour: INK.mutedText }, { share: 9, weight: "semibold" }, { share: 13, size: 7, colour: INK.mutedText }, { w: 26, align: "right", weight: "bold", size: 8.5 }]);
  return {
    head: tr([{ cell: strong("Match impact"), over: 3 }, quiet("Points")], HEAD),
    rows: leaders.map((l, i) => tr([`${i + 1}`, l.name, `${l.teamTag} · ${l.highlight}`, `${l.points}`], { pad: 1.5 })),
  };
}

/** The first page begins with these: its format says the overs, the innings and the days. */
const SAID = new Set(["Organiser", "Match", "Format", "Innings", "Days", "Overs", "Venue", "Date and time", "Toss"]);

function information(paper: Paper, facts: readonly { label: string; value: string }[]): Strip {
  const tr = grid(paper, [{ w: 62, size: 7, colour: INK.mutedText }, {}]);
  return {
    head: tr([{ cell: strong("Match information"), over: 2 }], HEAD),
    rows: facts.map((r) => tr([r.label, r.value])),
  };
}

/** Who signs: a name the match does not hold is a line to write it on. */
function signoff(paper: Paper, all: MatchReportModel["signoff"]): Item {
  const tr = grid(paper, all.map(() => ({})));
  const under = paper.text(quiet("Signature and date", 6.5));
  /** A line to write on, `down` from the top, a little apart from the next one. */
  const line = (down: number, colour: Ink, words?: Block): Block => (w) => {
    const said = words?.(w);
    return {
      h: down + 2 + (said?.h ?? 0),
      base: 0,
      draw: (x, y) => {
        paper.rule(x, y + down, w - 10, colour);
        said?.draw(x, y + down + 2);
      },
    };
  };
  return stack([
    grid(paper, [{}, { share: 2, align: "right" }])([strong("Official verification and sign-off"), quiet("By signing, both teams and the umpires accept this scorecard as the final record of the match.")], HEAD),
    tr(all.map((s) => quiet(s.role)), { line: false, pad: 2 }),
    tr(all.map((s) => (s.name ? strong(s.name, 8.5) : line(10, INK.input))), { line: false, pad: 0 }),
    tr(all.map(() => line(22, INK.mutedText, under)), { line: false, pad: 0 }),
  ]);
}
