import { summarizeHeadToHead } from "~/lib/head-to-head";
import type { HistoricalMatchSummary } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";

/** Two sides against each other so far. */
export interface SideRecord {
  /** Won by the first side, by the second, and by neither. */
  wins: [number, number];
  others: number;
  /** "5 matches, 1 without a winner". */
  line: string;
  /** "Royal Tigers won the last 3." */
  streak: string | null;
  spoken: string;
  /** Those still to come, then those played, the latest first; not the match one is on. */
  next: Match[];
  past: Match[];
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** How two sides stand against each other. Null when they never met but for this match. */
export function recordOf(match: Match, rows: HistoricalMatchSummary[]): SideRecord | null {
  const { team1, team2 } = match;
  const { completed, open, team1Wins, team2Wins, others, streak } = summarizeHeadToHead(rows, team1.id, team2.id, match.id);
  // A row names its sides by id only: they are the two of this match.
  const whole = (m: HistoricalMatchSummary) => {
    const [home, away] = m.team1_id === team1.id ? [team1, team2] : [team2, team1];
    return { ...m, team1: home, team2: away } as unknown as Match;
  };
  const past = completed.filter((m) => m.id !== match.id);
  if (past.length === 0 && open.length === 0) return null;
  const line = `${count(completed.length, "match", "matches")}${others ? `, ${others} without a winner` : ""}`;
  return {
    wins: [team1Wins, team2Wins],
    others,
    line,
    streak: streak ? `${streak.teamId === team1.id ? team1.name : team2.name} won the last ${streak.count}.` : null,
    spoken: `${team1.name} ${count(team1Wins, "win", "wins")}, ${team2.name} ${count(team2Wins, "win", "wins")}, in ${line}`,
    next: open.map(whole),
    past: past.map(whole),
  };
}
