import type { CupMatch, Standing, TournamentPage } from "../data/tournament";
import { evaluateQualification, remainingMatchesByTeam } from "~/lib/tournament-standings";
import { groupsOfMatches, groupStandings } from "~/lib/tournament-scheduler";
import { bracketMatches } from "./rounds";

/** The points table: its order, its columns and what it says. No phone code: tested in `src/lib/app-tournaments`. */

export const inTableOrder = (rows: Standing[]): Standing[] =>
  [...rows].sort((a, b) => b.points - a.points || (b.net_run_rate ?? 0) - (a.net_run_rate ?? 0) || b.wins - a.wins);

export const nameOf = (row: Standing) => row.team?.name ?? "Team";
export const isThrough = (row: Standing) => row.qualification_status === "qualified";
export const isOut = (row: Standing) => row.qualification_status === "eliminated";

export interface TableOf {
  /** "Group A"; null when all play in one table. */
  name: string | null;
  rows: Standing[];
  /** The matches that count for it. */
  matches: CupMatch[];
}

/**
 * One table, or one for each group. The stored table counts every match, the
 * knockout's too: a group's own is told from the group's matches.
 */
export function tablesOf({ table, matches }: Pick<TournamentPage, "table" | "matches">): TableOf[] {
  const bracket = bracketMatches(matches);
  const groups = groupsOfMatches(bracket);
  if (!groups.length) return [{ name: null, rows: table, matches }];
  const stored = new Map(table.map((r) => [r.team_id, r]));
  const standings = groupStandings(groups, bracket);
  return groups.map(({ name }) => ({
    name: `Group ${name}`,
    matches: matches.filter((m) => m.stage === "group" && m.group_name === name),
    rows: inTableOrder(
      (standings.get(name) ?? []).flatMap((s) => {
        const row = stored.get(s.teamId);
        return row
          ? [{
              ...row, matches_played: s.played, wins: s.wins, losses: s.losses, ties: s.ties, no_results: s.noResults,
              points: s.points + (row.points_adjustment ?? 0), net_run_rate: s.netRunRate,
            }]
          : [];
      }),
    ),
  }));
}

export interface Column {
  key: "matches_played" | "wins" | "losses" | "ties" | "draws" | "no_results";
  label: string;
}

/** Ties, draws and matches without a result have a column only once there is one. */
export function columnsOf(rows: Standing[]): Column[] {
  const any = (key: Column["key"]) => rows.some((r) => (r[key] ?? 0) > 0);
  return [
    { key: "matches_played", label: "P" },
    { key: "wins", label: "W" },
    { key: "losses", label: "L" },
    ...(any("ties") ? [{ key: "ties", label: "T" } as const] : []),
    ...(any("draws") ? [{ key: "draws", label: "D" } as const] : []),
    ...(any("no_results") ? [{ key: "no_results", label: "NR" } as const] : []),
  ];
}

/** From ten on with one decimal, to be no wider than the others. */
export const nrrText = (nrr: number | null) => (nrr === null ? "–" : `${nrr > 0 ? "+" : ""}${Number(nrr).toFixed(Math.abs(nrr) < 9.995 ? 2 : 1)}`);

/** The table's columns in dp, each as wide as its longest figure in the largest size it grows to. */
export const WIDE = { place: 18, crest: 24, figure: 19, nrr: 42, points: 28, gap: 4 };

/**
 * What a name gets of a table `width` dp wide inside. On the narrowest
 * phones, with ties or washed-out matches to show, the crest gives way to it.
 */
export function nameIn(width: number, columns: number): { crest: boolean; room: number } {
  const { place, crest, figure, nrr, points, gap } = WIDE;
  const alone = width - place - nrr - points - 4 * gap - columns * (figure + gap);
  const beside = alone - crest - gap;
  return beside < 44 ? { crest: false, room: alone } : { crest: true, room: beside };
}

/** Whether a name can be read whole in `room` dp: on two lines, no word of it cut. */
export function fits(name: string, room: number): boolean {
  const letters = room / 7.4;
  let [lines, used] = [0, Infinity];
  for (const { length } of name.trim().split(/\s+/)) {
    if (length > letters) return false;
    if (used + 1 + length <= letters) used += 1 + length;
    else [lines, used] = [lines + 1, length];
  }
  return lines <= 2;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Under the table: whose points the organisers changed, and why. */
export const changesOf = (rows: Standing[]): string[] =>
  rows.flatMap((r) => {
    const by = r.points_adjustment ?? 0;
    if (!by) return [];
    const why = r.adjustment_reason?.trim();
    return [`${nameOf(r)}: ${count(Math.abs(by), "point")} ${by > 0 ? "added" : "taken"}${why ? ` (${why})` : ""}`];
  });

/** A row in one sentence, for those who hear the table. */
export function sayRow(row: Standing, place: number): string {
  const parts = [
    `${place}. ${nameOf(row)}`,
    `${count(row.points, "point")} from ${count(row.matches_played, "match", "matches")}`,
    `${row.wins} won, ${row.losses} lost`,
    row.matches_played > 0 && row.net_run_rate !== null ? `net run rate ${nrrText(row.net_run_rate)}` : null,
    isThrough(row) ? "qualified" : isOut(row) ? "out" : null,
  ];
  return parts.filter(Boolean).join(", ");
}

export type Form = "W" | "L" | "T" | "D" | "NR";

const formIn = (teamId: string, m: CupMatch): Form =>
  m.winning_team_id ? (m.winning_team_id === teamId ? "W" : "L") : m.result_type === "tie" ? "T" : m.result_type === "draw" ? "D" : "NR";

const isPlayed = (m: CupMatch) => m.status === "completed" || m.status === "abandoned";

export const matchesOf = (teamId: string, matches: CupMatch[]) => matches.filter((m) => m.team1_id === teamId || m.team2_id === teamId);

/** A team's last five results, the latest last. `matches`: the first played first. */
export const formOf = (teamId: string, matches: CupMatch[]): Form[] => matchesOf(teamId, matches).filter(isPlayed).slice(-5).map((m) => formIn(teamId, m));

const EVEN: Partial<Record<Form, string>> = { T: "Tied", D: "Drawn", NR: "No result" };

/** "Won by 12 runs", "Lost in a Super Over": the result from this team's side. */
export function resultFor(teamId: string, m: CupMatch): string {
  const form = formIn(teamId, m);
  const even = EVEN[form];
  if (even) return even;
  const told = m.result_description ?? "";
  const how = /\(super over\)/i.test(told) ? " in a Super Over" : (/ by (?:an innings and )?\d+ \w+/i.exec(told)?.[0] ?? "");
  return `${form === "W" ? "Won" : "Lost"}${how}`;
}

export interface Chance {
  row: Standing;
  state: "in" | "out" | "open";
  words: string;
}

/** Who can still be among the first `spots`, and what it takes: the site's sums. What the organisers set comes first. */
export function chancesOf({ rows, matches }: TableOf, spots: number): Chance[] {
  const left = remainingMatchesByTeam(matches);
  const teams = rows.map((row) => ({ teamId: row.team_id, points: row.points, remainingMatches: left.get(row.team_id) ?? 0 }));
  const sums = evaluateQualification(teams, spots);
  const cutoff = [...teams].sort((a, b) => b.points - a.points)[spots - 1]?.points ?? 0;
  return rows.map((row, i) => {
    const { points, remainingMatches: games } = teams[i]!;
    const found = isThrough(row) || isOut(row) ? row.qualification_status : sums.get(row.team_id);
    if (found === "qualified") return { row, state: "in", words: "Certain of a place" };
    if (found === "eliminated") return { row, state: "out", words: "Cannot get there any more" };
    const others = teams.filter((t) => t.teamId !== row.team_id);
    const above = others.filter((t) => t.points > points).length;
    const level = others.filter((t) => t.points === points).length;
    const ahead = above + level < spots;
    const onTheLine = !ahead && above < spots;
    const wins = Math.ceil(Math.max(0, cutoff - points) / 2);
    const words =
      games === 0
        ? ahead ? "No matches left: in, unless others catch up"
          : onTheLine ? "No matches left and level on points: net run rate decides"
          : "No matches left: others must drop points"
        : ahead ? `In for now, ${count(games, "match", "matches")} left`
          : onTheLine ? `Level on points for a place, ${count(games, "match", "matches")} left`
          : wins > games ? "Needs others to drop points too"
          : `Needs ${count(wins, "win")} from ${count(games, "match", "matches")}`;
    return { row, state: "open", words };
  });
}

/** How many places may be asked about: fewer than there are teams. */
export const placesToAsk = (rows: Standing[]) => [1, 2, 4].filter((n) => n < rows.length);
