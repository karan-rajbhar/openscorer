import { formatMatchResult, formatStatus, matchFormatLabel, sidesInBattingOrder } from "~/lib/cricket";
import { isLateFixture, shortDate } from "~/lib/dates";
import { ref, scoreFigures, type MatchSide } from "~/lib/match-lines";
import { buildExportSummary, matchSituation, type ExportTeamStats } from "~/lib/match-report";
import { competitionNameOf, type Match } from "~/lib/match-types";
import { bpoOf, isLive, isQuiet, matchNote } from "./match-words";

export interface PictureSide {
  id: string;
  name: string;
  short?: string | null;
  logo?: string | null;
  /** "156/7", "245 & 180/4". */
  score: string | null;
  /** Below it: "20.0 ov", or that they have not batted. */
  under: string | null;
  /** The side not batting, or the one that lost. */
  quiet: boolean;
}

export interface PictureFigure { name: string; figure: string; small: string }

/** One side's best batters, and the best of those who bowled at them. */
export interface PictureInnings { batting: string; bowling: string; batters: PictureFigure[]; bowlers: PictureFigure[] }

/** All the picture of a match says. What is null or empty is not drawn. */
export interface PictureData {
  title: string;
  format: string | null;
  sides: PictureSide[];
  line: string | null;
  award: string | null;
  innings: PictureInnings[];
  foot: string;
}

/** A list's match has the scores only; the picture needs who made them. */
export const isWhole = (match: Match): boolean => (match.innings ?? []).every((i) => i.batting_performances && i.bowling_performances);

/** "A Mehta" for "Arjun Mehta": half a picture is no room for more. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0]!.charAt(0)} ${words.at(-1)}` : name.trim();
}

function lineOf(match: Match, sides: MatchSide[]): string | null {
  if (match.status === "scheduled") return matchNote(match, sides);
  if (!isLive(match)) return formatMatchResult(match) || `Match ${formatStatus(match.status).toLowerCase()}`;
  const now = matchSituation(match);
  // The mark at the top says that already.
  return now === "Live" ? null : now;
}

function sideOf(match: Match, side: MatchSide, started: boolean): PictureSide {
  const { team, innings } = side;
  const score = innings ? ref(innings, bpoOf(match), side.earlier) : null;
  return {
    id: team.id,
    name: team.name,
    short: team.short_name,
    logo: team.logo_url,
    score: score && scoreFigures(score),
    under: score ? `${score.overs} ov` : !started ? null : isLive(match) ? "Yet to bat" : "Did not bat",
    quiet: isQuiet(match, side),
  };
}

const codeOf = ({ team }: MatchSide) => team.short_name?.trim() || team.name;

const inningsOf = (from: ExportTeamStats, batting: MatchSide, bowling: MatchSide): PictureInnings => ({
  batting: codeOf(batting),
  bowling: codeOf(bowling),
  batters: from.batters.map((b) => ({ name: shortName(b.name), figure: `${b.runs}${b.notOut ? "*" : ""}`, small: `(${b.balls})` })),
  bowlers: from.bowlers.map((b) => ({ name: shortName(b.name), figure: `${b.wickets}/${b.runs}`, small: `(${b.overs})` })),
});

/** The same figures as the site's picture, which the site draws its own way. */
export function pictureOf(match: Match): PictureData {
  const sides = sidesInBattingOrder(match) as [MatchSide, MatchSide];
  const [first, second] = sides;
  const { team1, team2, playerOfTheMatch } = buildExportSummary(match, "");
  const started = sides.some((s) => s.innings);
  const competition = competitionNameOf(match);
  const format = matchFormatLabel(match);
  // A fixture's line is its date.
  const dated = match.status === "scheduled" && !isLateFixture(match);
  return {
    title: competition ?? format,
    format: competition ? format : null,
    sides: sides.map((s) => sideOf(match, s, started)),
    line: lineOf(match, sides),
    award: match.status === "completed" ? (playerOfTheMatch ?? null) : null,
    innings: [inningsOf(team1, first, second), inningsOf(team2, second, first)].filter((i) => i.batters.length + i.bowlers.length > 0),
    foot: [dated ? null : shortDate(match.scheduled_at ?? match.actual_start_time), match.venue?.trim()].filter(Boolean).join(" · "),
  };
}
