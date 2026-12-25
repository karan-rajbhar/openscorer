import type { CupMatch, Standing, TournamentPage } from "../data/tournament";
import { isBracketFormat, meetingsOf } from "~/app/tournaments/rules";
import { fitsStatus, latestFirst } from "~/lib/match-groups";
import { bracketMatches, groupsOfMatches, groupStandings, remainingMatchesByTeam, tableMatches } from "~/lib/tournament-scheduler";
import { evaluateQualification } from "~/lib/tournament-standings";
import { teamsIn } from "./page";

/** The points table: its columns and what it says. No phone code: tested in `src/lib/app-tournaments`. */

export const nameOf = (row: Standing) => row.team?.name ?? "Team";
export const isThrough = (row: Standing) => row.qualification_status === "qualified";
export const isOut = (row: Standing) => row.qualification_status === "eliminated";

export interface TableOf {
  /** "Group A"; null when all play in one table. */
  name: string | null;
  rows: Standing[];
  /** Each team's matches still to come for it; null when nobody can tell, or points decide nothing (more). */
  left: Map<string, number> | null;
}

/** Of those who came after the groups were made. */
export const NO_GROUP = "No group";

/**
 * One table, or one for each group. The stored table counts every match of a
 * cup, the knockout's too: a group's own is the planner's, which says who goes
 * on. A league's is the stored one, which leaves its final out.
 */
export function tablesOf({ tournament, entries, table, matches }: Pick<TournamentPage, "tournament" | "entries" | "table" | "matches">): TableOf[] {
  const format = tournament.tournament_format;
  const bracket = bracketMatches(matches);
  const groups = groupsOfMatches(bracket);
  const inIt = teamsIn(entries).map((e) => e.team_id);
  const decided = bracket.some((m) => m.stage === "knockout");
  if (!groups.length) return [{ name: null, rows: table, left: isBracketFormat(format) || decided ? null : remainingMatchesByTeam(inIt, tableMatches(tournament, matches), meetingsOf(format)) }];
  const stored = new Map(table.map((r) => [r.team_id, r]));
  const standings = groupStandings(groups, bracket, table);
  const none = table.filter((r) => !groups.some((g) => g.teamIds.includes(r.team_id)));
  return [
    ...groups.map(({ name, teamIds }) => {
      const its = new Set(bracket.filter((m) => m.group === name).map((m) => m.id));
      return {
        name: `Group ${name}`,
        left: decided ? null : remainingMatchesByTeam(teamIds.filter((t) => inIt.includes(t)), matches.filter((m) => its.has(m.id)), meetingsOf(format)),
        rows: (standings.get(name) ?? []).flatMap((s) => {
          const row = stored.get(s.teamId);
          // Rounded once, as the stored table is: the website shows the same.
          const net_run_rate = Math.round(s.netRunRate * 100) / 100;
          return row ? [{ ...row, matches_played: s.played, wins: s.wins, losses: s.losses, ties: s.ties, draws: s.draws, no_results: s.noResults, points: s.points, net_run_rate }] : [];
        }),
      };
    }),
    ...(none.length ? [{ name: NO_GROUP, rows: none, left: null }] : []),
  ];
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
 * What a name gets of a table `width` dp wide inside, in letters of the usual
 * size (`scale`: how much larger they are). On the narrowest phones, with
 * ties or washed-out matches to show or in large text, the crest gives way.
 */
export function nameIn(width: number, columns: number, scale = 1): { crest: boolean; room: number } {
  const { place, crest, figure, nrr, points, gap } = WIDE;
  const alone = width - place - nrr - points - 4 * gap - columns * (figure + gap);
  const beside = (alone - crest - gap) / scale;
  return beside < 44 ? { crest: false, room: alone / scale } : { crest: true, room: beside };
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

/** What is over, the latest first. */
export const playedOf = (matches: CupMatch[]) => matches.filter((m) => fitsStatus(m.status, "completed")).sort(latestFirst);

/** A team's last five results, the latest last. `matches`: the first played first. */
export const formOf = (teamId: string, matches: CupMatch[]): Form[] => matchesOf(teamId, matches).filter(isPlayed).slice(-5).map((m) => formIn(teamId, m));

const EVEN: Partial<Record<Form, string>> = { T: "Tied", D: "Drawn", NR: "No result" };

/** "Won by 12 runs", "Lost in a Super Over", "Tied, went through": the result from this team's side. */
export function resultFor(teamId: string, m: CupMatch): string {
  const form = formIn(teamId, m);
  const even = EVEN[form];
  const { team_ids: on = [], cup } = m.through ?? {};
  if (even) return on.includes(teamId) ? `${even}, ${on.length > 1 ? "shared the cup" : cup ? "got the cup" : "went through"}` : even;
  const told = m.result_description ?? "";
  const how = /\(super over\)/i.test(told) ? " in a Super Over" : (/ by (?:an innings and )?\d+ \w+/i.exec(told)?.[0] ?? "");
  return `${form === "W" ? "Won" : "Lost"}${how}`;
}

export interface Chance {
  row: Standing;
  state: "in" | "out" | "open";
  words: string;
}

/** Who can still be among the first `spots`, and what it takes at least: the site's sums. What the organisers set is said as theirs. */
export function chancesOf({ rows, left }: TableOf, spots: number): Chance[] {
  const teams = rows.filter((r) => !isOut(r)).map((r) => ({ teamId: r.team_id, points: r.points, remainingMatches: left?.get(r.team_id) ?? 0, through: isThrough(r) }));
  const sums = evaluateQualification(teams, spots);
  // The others play for the places that are left beside those put through.
  const rest = teams.filter((t) => !t.through);
  const free = spots - (teams.length - rest.length);
  const last = rest.map((t) => t.points).sort((a, b) => b - a)[free - 1];
  const needs = (id: string): string => {
    const { points, remainingMatches: games } = rest.find((t) => t.teamId === id)!;
    const most = points + games * 2;
    const toCome = games ? `${count(games, "match", "matches")} left` : "No matches left";
    // Only a place that the organisers have given could still be free.
    if (last === undefined || last > most) return toCome;
    const others = rest.filter((t) => t.teamId !== id);
    const above = others.filter((t) => t.points > points).length;
    const level = others.filter((t) => t.points === points).length;
    if (above + level < free) return games ? `In for now, ${toCome}` : `${toCome}: in, unless others catch up`;
    // Whether one that it could still pass, or be passed by, plays on.
    const open = others.some((t) => t.remainingMatches > 0 && t.points <= most && t.points + t.remainingMatches * 2 >= last);
    if (above >= free) return `Needs at least ${count(last - points, "point")} from ${count(games, "match", "matches")}${open ? ", and others still play" : ""}`;
    if (games) return `Level on points for a place, ${toCome}`;
    return open ? `${toCome}: level on points, and others still play` : `${toCome} and level on points: net run rate decides`;
  };
  return rows.map((row): Chance => {
    if (isThrough(row) || isOut(row)) return { row, state: isOut(row) ? "out" : "in", words: "Set by the organiser" };
    const found = sums.get(row.team_id);
    if (found === "qualified") return { row, state: "in", words: "Certain of a place" };
    if (found === "eliminated") return { row, state: "out", words: "Cannot get there any more" };
    return { row, state: "open", words: needs(row.team_id) };
  });
}

/** How many places may be asked about: fewer than there are teams. */
export const placesToAsk = (rows: Standing[]) => [1, 2, 4].filter((n) => n < rows.length);
