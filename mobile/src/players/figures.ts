/** A player's figures and their matches in words. No phone code: tested with the site. */

import { formatDismissalType } from "~/lib/cricket";
import { cardDate, longDate } from "~/lib/dates";
import { battingRowsOfPlayerMatch, bowlingRowsOfPlayerMatch } from "~/lib/firebase/scorecard";
import type { PlayerMatchesRow } from "~/lib/firebase/types";
import { boundaryPct } from "~/lib/match-charts";
import type { Match, Team } from "~/lib/match-types";
import type { MilestoneBatting, MilestoneBowling } from "~/lib/milestones";
import { recentBatting, recentBowling, type FormBatting, type FormBowling } from "~/lib/recent-form";
import { inSeason, seasonFigures, seasonsOf, type SeasonBatting, type SeasonBowling, type SeasonFigures } from "~/lib/season-stats";

/** What a player did in one match (`player_matches`): its innings that are over. */
export type Played = PlayerMatchesRow;

type Batting = SeasonBatting & MilestoneBatting & FormBatting & { dismissal_type?: string | null };
type Bowling = SeasonBowling & MilestoneBowling & FormBowling & { maidens?: number | null };

export interface Career {
  batting: Batting[];
  bowling: Bowling[];
  /** Bowled a ball, not only down as a bowler. */
  bowled: boolean;
  figures: SeasonFigures;
}

const NONE = "–";
const round2 = (n: number) => Math.round(n * 100) / 100;
const dated = (records: readonly Played[]) => records.map((r) => ({ ...r, created_at: r.match_date }));

export const yearsOf = (records: readonly Played[]): number[] => seasonsOf(dated(records));

export const inYear = (records: readonly Played[], year: number): Played[] => inSeason(dated(records), year);

export function careerOf(records: readonly Played[]): Career {
  const batting = records.flatMap(battingRowsOfPlayerMatch) as unknown as Batting[];
  const bowling = records.flatMap(bowlingRowsOfPlayerMatch) as unknown as Bowling[];
  const fielding = records.map((r) => ({
    match_id: r.match_id, created_at: r.match_date,
    catches: r.fielding?.catches ?? 0, stumpings: r.fielding?.stumpings ?? 0, run_outs: r.fielding?.run_outs ?? 0,
  }));
  return { batting, bowling, bowled: bowling.some((b) => b.balls_bowled > 0), figures: seasonFigures(batting, bowling, fielding) };
}

export type Figure = readonly [label: string, value: string | number];

/** Fifties and hundreds only once there is one: most matches are short. */
export function battingFigures({ batting, figures: f }: Career): Figure[] {
  return [
    ["Innings", f.innings], ["Not outs", f.notOuts], ["Runs", f.runs],
    ["Highest", f.highest ?? NONE], ["Average", f.average ?? NONE], ["Strike rate", f.strikeRate ?? NONE],
    ["Fours", f.fours], ["Sixes", f.sixes], ["In boundaries", `${Math.round(boundaryPct(f.fours, f.sixes, f.runs))}%`],
    ["Ducks", batting.filter((b) => b.is_out && !b.runs_scored).length],
    ...(f.halfCenturies ? [["Fifties", f.halfCenturies] as const] : []),
    ...(f.centuries ? [["Hundreds", f.centuries] as const] : []),
  ];
}

export function bowlingFigures({ bowling, figures: f }: Career): Figure[] {
  const balls = bowling.reduce((n, b) => n + b.balls_bowled, 0);
  return [
    ["Overs", f.overs], ["Wickets", f.wickets], ["Best", f.best ?? NONE],
    ["Average", f.bowlingAverage ?? NONE], ["Economy", f.economy ?? NONE], ["Strike rate", f.wickets ? round2(balls / f.wickets) : NONE],
    ["Maidens", bowling.reduce((n, b) => n + (b.maidens ?? 0), 0)],
    ...(f.threeWickets ? [["3 or more", f.threeWickets] as const] : []),
    ...(f.fiveWickets ? [["5 or more", f.fiveWickets] as const] : []),
  ];
}

export function fieldingFigures({ figures: f }: Career): Figure[] | null {
  return f.catches + f.stumpings + f.runOuts > 0 ? [["Catches", f.catches], ["Stumpings", f.stumpings], ["Run outs", f.runOuts]] : null;
}

const FORM = { innings: 10, spells: 5 };

/**
 * The latest innings and spells, the last one at the end. Both innings of a
 * Test have one date, so the later one is handed over first.
 */
export const formOf = ({ batting, bowling }: Career) => ({
  bat: recentBatting([...batting].reverse(), FORM.innings).reverse(),
  bowl: recentBowling([...bowling].reverse(), FORM.spells).reverse(),
});

const WAYS_SHOWN = 5;

/** How they got out, the most often first; what is rare is counted together. */
export function waysOut(batting: readonly Batting[]): { way: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of batting) {
    if (!b.is_out) continue;
    const way = formatDismissalType(b.dismissal_type);
    counts.set(way, (counts.get(way) ?? 0) + 1);
  }
  const ways = [...counts].map(([way, count]) => ({ way, count })).sort((a, b) => b.count - a.count || a.way.localeCompare(b.way));
  if (ways.length <= WAYS_SHOWN) return ways;
  const rare = ways.slice(WAYS_SHOWN - 1).reduce((n, w) => n + w.count, 0);
  return [...ways.slice(0, WAYS_SHOWN - 1), { way: "Other", count: rare }];
}

const MARKS = {
  runs: [100, 250, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10_000],
  wickets: [10, 25, 50, 100, 150, 200, 250, 300, 400, 500],
  matches: [10, 25, 50, 100, 150, 200, 250, 300, 400, 500],
};
const ONE = { runs: "run", wickets: "wicket", matches: "match" };
const count = (n: number, of: keyof typeof ONE) => `${n} ${n === 1 ? ONE[of] : of}`;

/** The round figures nearly reached: "12 runs to 500". */
export function nearMarks(f: SeasonFigures): string[] {
  return (["runs", "wickets", "matches"] as const).flatMap((of) => {
    const mark = MARKS[of].find((m) => m > f[of]);
    if (!mark) return [];
    const left = mark - f[of];
    return left <= Math.ceil(mark / 10) ? [`${count(left, of)} to ${mark}`] : [];
  });
}

/** "488 runs and 49 wickets in 60 matches", sent with their page. */
export const inAll = (f: SeasonFigures): string | null => (f.matches ? `${count(f.runs, "runs")} and ${count(f.wickets, "wickets")} in ${count(f.matches, "matches")}` : null);

/** "34* (20)"; both innings of a Test as "34 & 12*". */
function batText({ batting = [] }: Played): string | null {
  const runs = batting.map((b) => `${b.runs_scored ?? 0}${b.is_out ? "" : "*"}`);
  return runs.length === 1 ? `${runs[0]} (${batting[0]!.balls_faced ?? 0})` : runs.join(" & ") || null;
}

const spells = ({ bowling = [] }: Played) => bowling.filter((b) => (b.balls_bowled ?? 0) > 0);

const HANDS = [["catches", "ct", "catch", "catches"], ["stumpings", "st", "stumping", "stumpings"], ["run_outs", "ro", "run out", "run outs"]] as const;

/** `good`: a fifty or three wickets, which the form of a player marks too. */
export interface Did { text: string; good: boolean }

/** What they did, the bat first: "34* (20)", "2/18", "2 ct". */
export function didOf(record: Played): Did[] {
  const bowled = spells(record);
  const hands = HANDS.flatMap(([key, short]) => (record.fielding?.[key] ? [`${record.fielding[key]} ${short}`] : []));
  return [
    { text: batText(record) ?? "", good: (record.batting ?? []).some((b) => (b.runs_scored ?? 0) >= 50) },
    { text: bowled.map((b) => `${b.wickets_taken ?? 0}/${b.runs_conceded ?? 0}`).join(" & "), good: bowled.some((b) => (b.wickets_taken ?? 0) >= 3) },
    { text: hands.join(", "), good: false },
  ].filter((d) => d.text);
}

/** The same for who listens: "34 not out off 20, 2 for 18, 2 catches". */
export function didAloud(record: Played): string {
  return [
    ...(record.batting ?? []).map((b) => `${b.runs_scored ?? 0}${b.is_out ? "" : " not out"} off ${b.balls_faced ?? 0}`),
    ...spells(record).map((b) => `${b.wickets_taken ?? 0} for ${b.runs_conceded ?? 0}`),
    ...HANDS.flatMap(([key, , one, many]) => { const n = record.fielding?.[key]; return n ? [`${n} ${n === 1 ? one : many}`] : []; }),
  ].join(", ");
}

/** "Caught"; null when they stayed in. By whom is on the scorecard. */
export function outOf({ batting = [] }: Played): string | null {
  return batting.filter((b) => b.is_out || b.dismissal_type === "retired_hurt").map((b) => formatDismissalType(b.dismissal_type)).join(", ") || null;
}

/**
 * Whose side they were on, from the innings they batted or bowled in: a squad
 * changes, a scorecard does not. Only their squads can tell when all they did
 * was take a catch.
 */
export function sidesOf(record: Played, match: Match, teamIds: ReadonlySet<string>): { own: Team | null; other: Team | null } {
  const { team1, team2 } = match;
  const none = { own: null, other: null };
  if (!team1 || !team2) return none;
  const battingIn = (inningsId?: string) => match.innings?.find((i) => i.id === inningsId)?.team_id;
  const batted = battingIn(record.batting?.[0]?.innings_id);
  const bowledAt = battingIn(record.bowling?.[0]?.innings_id);
  const inFirst = batted ? batted === team1.id : bowledAt ? bowledAt !== team1.id : teamIds.has(team1.id);
  if (!batted && !bowledAt && teamIds.has(team1.id) === teamIds.has(team2.id)) return none;
  return inFirst ? { own: team1, other: team2 } : { own: team2, other: team1 };
}

export interface Outcome { word: string; tone: "success" | "danger" | "muted" }

export function outcomeOf(match: Match, own: Team | null): Outcome | null {
  if (match.status === "live") return { word: "Live", tone: "danger" };
  if (match.winning_team_id) return !own ? null : match.winning_team_id === own.id ? { word: "Won", tone: "success" } : { word: "Lost", tone: "danger" };
  if (match.result_type === "tie") return { word: "Tied", tone: "muted" };
  if (match.result_type === "draw") return { word: "Drawn", tone: "muted" };
  return match.status === "abandoned" || match.result_type === "no_result" ? { word: "No result", tone: "muted" } : null;
}

/** "v Riverside", or both sides when theirs is not known. */
export const againstOf = (match: Match, other: Team | null): string =>
  other ? `v ${other.name}` : match.team1 && match.team2 ? `${match.team1.name} v ${match.team2.name}` : (match.title ?? "Match");

/** "Sat 12": the month stands above it. */
export const dayOf = (date: string | null): string => cardDate(date).split(" ").slice(0, 2).join(" ");

/** Newest first, as they came, under their month: "December 2026". */
export function byMonth(records: readonly Played[]): { month: string; records: Played[] }[] {
  const months: { month: string; records: Played[] }[] = [];
  for (const r of records) {
    // Never this year by that clock, so the year is always said.
    const month = longDate(r.match_date, new Date(0)).split(" ").slice(2).join(" ") || "No date";
    if (months.at(-1)?.month === month) months.at(-1)!.records.push(r);
    else months.push({ month, records: [r] });
  }
  return months;
}

export type PlayerTab = "overview" | "matches" | "batting" | "bowling" | "teams";

/** Only tabs with something in them, whatever the season: they do not come and go with it. */
export function playerTabs(all: Career, has: { matches: boolean; teams: boolean }): { value: PlayerTab; label: string }[] {
  return [
    { value: "overview" as const, label: "Overview" },
    ...(has.matches ? [{ value: "matches" as const, label: "Matches" }] : []),
    ...(all.batting.length ? [{ value: "batting" as const, label: "Batting" }] : []),
    ...(all.bowled ? [{ value: "bowling" as const, label: "Bowling" }] : []),
    ...(has.teams ? [{ value: "teams" as const, label: "Teams" }] : []),
  ];
}
