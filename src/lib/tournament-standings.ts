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
 * chase was allotted.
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
      const overs = limits(2).maxBalls / ballsPerOver;
      return [{ teamId: inn.team_id, runs: revisedTarget - 1, overs }];
    }
    const allOut = (inn.total_wickets ?? 0) >= wicketsCap;
    const balls = allOut ? maxBalls : (inn.total_balls ?? 0);
    const runs = inn.total_runs ?? 0;
    return [{ teamId: inn.team_id, runs, overs: balls / ballsPerOver }];
  });
}

/** Each team's matches still to play (scheduled or live) among `matches`. */
export function remainingMatchesByTeam(
  matches: readonly {
    team1_id?: string | null;
    team2_id?: string | null;
    status: string | null;
  }[],
): Map<string, number> {
  const remaining = new Map<string, number>();
  for (const m of matches) {
    if (m.status !== "scheduled" && m.status !== "live") continue;
    for (const team of [m.team1_id, m.team2_id]) {
      if (team) remaining.set(team, (remaining.get(team) ?? 0) + 1);
    }
  }
  return remaining;
}

/**
 * The rule in words, shown under the points table: keep it in step with
 * `resultsOf` (`table-check.ts`: the points) and the order the tournament's
 * page reads the table in.
 */
export const POINTS_RULE_NOTE =
  "A win is worth 2 points, a tie or no result 1. Teams level on points are split by net run rate.";

/**
 * Analyzes qualification mathematical scenarios:
 * Computes which teams are guaranteed qualified ("Q") or eliminated ("E").
 */
export function evaluateQualification(
  teams: Array<{
    teamId: string;
    points: number;
    remainingMatches: number;
  }>,
  qualificationSpots: number = 2,
): Map<string, "qualified" | "eliminated" | "in_contention"> {
  const results = new Map<
    string,
    "qualified" | "eliminated" | "in_contention"
  >();
  if (teams.length <= qualificationSpots) {
    teams.forEach((t) => results.set(t.teamId, "qualified"));
    return results;
  }

  // Sort by current points desc
  const sorted = [...teams].sort((a, b) => b.points - a.points);
  const cutoffTeam = sorted[qualificationSpots - 1];
  const cutoffTeamCurrentPoints = cutoffTeam ? cutoffTeam.points : 0;

  sorted.forEach((team) => {
    const maxPoints = team.points + team.remainingMatches * 2;

    // Eliminated: Even with all wins, cannot match cutoff team's current points
    if (maxPoints < cutoffTeamCurrentPoints) {
      results.set(team.teamId, "eliminated");
      return;
    }

    // Check if team is guaranteed qualified:
    // Count how many other teams can mathematically reach or exceed this team's current points
    let teamsCanSurpass = 0;
    sorted.forEach((other) => {
      if (other.teamId !== team.teamId) {
        const otherMax = other.points + other.remainingMatches * 2;
        if (otherMax >= team.points) {
          teamsCanSurpass++;
        }
      }
    });

    if (teamsCanSurpass < qualificationSpots && team.points > 0) {
      results.set(team.teamId, "qualified");
    } else {
      results.set(team.teamId, "in_contention");
    }
  });

  return results;
}
