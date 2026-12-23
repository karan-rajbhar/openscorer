import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { allInnings, type ReportBatter, type ReportBowler, type ReportInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";

/** An innings by those who did most in it, as a match's Summary tells it. */
export interface InningsBest {
  inn: ReportInnings;
  /** The side that batted. */
  team: Match["team1"];
  /** Its side's last innings of a match it won. */
  won: boolean;
  /** Which innings, where a side has more than one: "2nd innings", "Super over". */
  which: string | null;
  /** A super over: its score says it all, nobody is named. */
  extra: boolean;
  batters: ReportBatter[];
  bowlers: ReportBowler[];
}

/** By what they did, then by what it took. Who did nothing is named only where fewer than two did something. */
function best<T>(rows: readonly T[], most: number, did: (row: T) => number, took: (row: T) => number): T[] {
  const inOrder = [...rows].sort((a, b) => did(b) - did(a) || took(a) - took(b));
  const some = inOrder.filter((row) => did(row) > 0);
  return (some.length > 1 ? some : inOrder).slice(0, most);
}

/**
 * Every innings in the order played with its best three batters and bowlers,
 * two each in a match of two innings a side. An innings of which nobody is
 * known is left out: its score stands above.
 */
export function inningsBestOf(match: Match): InningsBest[] {
  const most = isTwoInningsMatch(match) ? 2 : 3;
  const stored = [...(match.innings ?? [])].sort((a, b) => a.innings_number - b.innings_number);
  const decided = match.winning_team_id ? stored.filter((i) => i.team_id === match.winning_team_id).at(-1)?.id : undefined;
  return allInnings(match).flatMap((inn): InningsBest[] => {
    const { innings_number, team_id } = stored.find((i) => i.id === inn.id)!;
    const extra = isSuperOverInnings(match, innings_number);
    const batters = extra ? [] : best(inn.batters.filter((b) => b.runs > 0 || b.balls > 0 || !b.notOut), most, (b) => b.runs, (b) => b.balls);
    const bowlers = extra ? [] : best(inn.bowlers, most, (b) => b.wickets, (b) => b.runs);
    if (!extra && batters.length + bowlers.length === 0) return [];
    return [{
      inn, batters, bowlers, extra,
      team: team_id === match.team2_id ? match.team2 : match.team1,
      won: inn.id === decided,
      which: extra || isTwoInningsMatch(match) ? inn.heading : null,
    }];
  });
}
