/**
 * Tournament standings, Net Run Rate (NRR), and Qualification calculation engine.
 * Pure mathematical functions implementing standard ICC regulations and tournament rules.
 */

import {
  inningsLimits,
  isSuperOverInnings,
} from "~/lib/firebase/scoring/result";
import type { DlsRevision, MatchesRow } from "~/lib/firebase/types";
import { isTwoInningsMatch } from "~/lib/multi-innings";

/** What net run rate reads of a finished match. */
export interface NrrMatch {
  overs_per_innings?: number | null;
  innings_per_side?: number | null;
  balls_per_over?: number | null;
  wickets_per_innings?: number | null;
  last_man_stands?: boolean | null;
  dls_revision?: DlsRevision | null;
}

/** What net run rate reads of an innings (a match's `innings_summary`). */
export interface NrrInnings {
  team_id?: string | null;
  innings_number?: number | null;
  total_runs?: number | null;
  total_wickets?: number | null;
  total_balls?: number | null;
  target_runs?: number | null;
  all_out?: boolean | null;
}

/** A side's runs and the overs they count against, from one innings. */
export interface NrrFigure {
  teamId: string;
  runs: number;
  overs: number;
}

/**
 * The chase's target when it was revised, as the engine sees it
 * (`advanceAfterInnings`): a target other than the first innings plus 1,
 * or a DLS revision of the chase. Null otherwise.
 */
function revisedTargetOf(
  match: NrrMatch,
  innings: readonly NrrInnings[],
): number | null {
  const first = innings.find((i) => i.innings_number === 1);
  const target = innings.find((i) => i.innings_number === 2)?.target_runs;
  if (!first || target == null) return null;
  const dlsChase = match.dls_revision?.innings_number === 2;
  return dlsChase || target !== (first.total_runs ?? 0) + 1 ? target : null;
}

/**
 * Each innings' runs and overs for net run rate (ICC playing conditions;
 * super overs left out): an innings counts the overs it faced, or its whole
 * quota when the side was all out (the revised overs for a chase cut
 * short); when the chase's target was revised (DLS, or set by hand), the
 * side batting first is credited with the target minus 1 off the overs the
 * chase was allotted, or off those it faced when rain ended it by the par
 * score (ICC 16.10.2).
 */
export function nrrFigures(
  match: NrrMatch,
  innings: readonly NrrInnings[],
): NrrFigure[] {
  // No net run rate in a two-innings match: its innings have no overs
  // quota to measure against (a Test league ranks on points).
  if (isTwoInningsMatch(match)) return [];
  const limits = (n: number) => inningsLimits(match as MatchesRow, n);
  const revisedTarget = revisedTargetOf(match, innings);
  return innings.flatMap((inn): NrrFigure[] => {
    const n = inn.innings_number ?? 1;
    // A super over decides the points only.
    if (!inn.team_id || isSuperOverInnings(match, n)) return [];
    const { maxBalls, wicketsCap, ballsPerOver } = limits(n);
    if (revisedTarget !== null && n === 1) {
      const faced = match.dls_revision?.no_more_play
        ? innings.find((i) => i.innings_number === 2)?.total_balls
        : null;
      const overs = (faced ?? limits(2).maxBalls) / ballsPerOver;
      return [{ teamId: inn.team_id, runs: revisedTarget - 1, overs }];
    }
    const runs = inn.total_runs ?? 0;
    // A chase can be won past the last wicket, by whoever bats on alone.
    const won =
      match.last_man_stands && inn.target_runs != null && runs >= inn.target_runs;
    const allOut =
      !won && (inn.all_out || (inn.total_wickets ?? 0) >= wicketsCap);
    const balls = allOut ? maxBalls : (inn.total_balls ?? 0);
    return [{ teamId: inn.team_id, runs, overs: balls / ballsPerOver }];
  });
}

/**
 * The rule in words, shown under the points table: keep it in step with
 * `resultsOf` (`table-check.ts`: the points) and the order the tournament's
 * page reads the table in.
 */
/**
 * The rows of one points table in their order: points, net run rate, wins.
 * Level on all of it (matches given or washed out), they are in the same
 * order wherever the table is shown.
 */
export const inTableOrder = <
  R extends {
    team_id: string | null;
    points: number | null;
    net_run_rate: number | null;
    wins: number | null;
  },
>(
  rows: readonly R[],
): R[] => {
  const by = (key: "points" | "net_run_rate" | "wins") => (a: R, b: R) =>
    (b[key] ?? 0) - (a[key] ?? 0);
  return [...rows].sort(
    (a, b) =>
      by("points")(a, b) ||
      by("net_run_rate")(a, b) ||
      by("wins")(a, b) ||
      (a.team_id ?? "").localeCompare(b.team_id ?? ""),
  );
};

export const POINTS_RULE_NOTE =
  "A win is worth 2 points, a tie or no result 1. Teams level on points are split by net run rate.";

/**
 * Who is sure of one of the first `qualificationSpots` places, and who can
 * no longer get one. Said only when it is proven, so `remainingMatches`
 * counts those nobody has made yet too (`remainingMatchesByTeam`).
 * `through`: put through by the organisers, so it may take a place whatever
 * its points. Leave out those they put out: they take none.
 */
export function evaluateQualification(
  teams: Array<{
    teamId: string;
    points: number;
    remainingMatches: number;
    through?: boolean;
  }>,
  qualificationSpots: number = 2,
): Map<string, "qualified" | "eliminated" | "in_contention"> {
  const results = new Map<
    string,
    "qualified" | "eliminated" | "in_contention"
  >();
  const most = (t: (typeof teams)[number]) => t.points + t.remainingMatches * 2;
  for (const team of teams) {
    const others = teams.filter((t) => t.teamId !== team.teamId);
    // Level on points is not enough: net run rate may go either way.
    const rivals = others.filter((t) => t.through || most(t) >= team.points);
    const beyond = others.filter((t) => t.points > most(team));
    results.set(
      team.teamId,
      rivals.length < qualificationSpots
        ? "qualified"
        : beyond.length >= qualificationSpots
          ? "eliminated"
          : "in_contention",
    );
  }
  return results;
}
