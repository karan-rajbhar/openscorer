/**
 * Shared form and scoring types — single source for all match actions.
 * Extracted from the 679-line God file to satisfy SRP.
 */
import type { ClubSide } from "~/lib/firebase/types";

export type MatchFormat = "T20" | "T10" | "ODI" | "Test" | "Custom";

export interface MatchFormData {
  title: string;
  matchFormat: MatchFormat;
  /** Null: no overs limit, only in a two-innings match (a Test). */
  oversPerInnings: number | null;
  /** 2: each side bats twice (a Test is always 2). Absent: 1. */
  inningsPerSide?: 1 | 2;
  /** Days a two-innings match is scheduled for (1 to 5). */
  days?: number;
  team1Id: string;
  team2Id: string;
  venue?: string;
  scheduledAt?: string;
  umpire1Name?: string;
  umpire2Name?: string;
  clubId?: string;
  /** With a club: the side(s) whose players count for it (default both). */
  clubSide?: ClubSide;
  tournamentId?: string;
  seasonId?: string;
  wicketsPerInnings?: number;
  lastManStands?: boolean;
  goldenBall?: boolean;
  ballsPerOver?: number;
  maxBallsPerOver?: number | null;
  wideCountsAsBallFaced?: boolean;
  wideRunsToBatsman?: boolean;
  noballExtrasToBatsman?: boolean;
  /** Both on unless switched off, as in the match's settings. */
  freeHit?: boolean;
  noBallCountsAsBallFaced?: boolean;
  /**
   * Who scores it too, from the first moment: of those who scored
   * `scorersOf`, a match that whoever makes this one may score as well.
   */
  scorerIds?: string[];
  scorersOf?: string;
}

export type ExtraType =
  | "wide"
  | "no_ball"
  | "bye"
  | "leg_bye"
  | "penalty"
  | "bonus";

export interface BallEvent {
  runsScored?: number;
  extras?: number;
  extraType?: ExtraType;
  isWicket?: boolean;
  dismissalType?: string;
  fielderId?: string | null;
  dismissedPlayerId?: string | null;
  commentary?: string;
  shotZone?: string | null;
  /**
   * On a no-ball: the completed runs were byes or leg byes (in `extras`,
   * after the 1-run penalty), not off the bat. Absent: off the bat.
   */
  noBallRuns?: NoBallRuns | null;
}

/** What a no-ball's completed runs were. */
export type NoBallRuns = "bat" | "bye" | "leg_bye";

export interface ScoringState {
  ok: boolean;
  status: string;
  current_innings: number;
  current_over: number;
  current_ball: number;
  total_runs: number;
  total_wickets: number;
  total_balls: number;
  target_runs: number | null;
  is_completed: boolean;
  striker_id: string | null;
  non_striker_id: string | null;
  /** Who bats on alone (`InningsRow.lone_batter_id`): worked out on the device only. */
  lone_batter_id?: string | null;
  /** All who are out in the innings: worked out on the device only. */
  out?: { user_id: string; dismissal_type: string | null; runs_scored: number; balls_faced: number }[];
  striker_name: string | null;
  non_striker_name: string | null;
  striker_runs: number | null;
  striker_balls: number | null;
  non_striker_runs: number | null;
  non_striker_balls: number | null;
  needs_batsman: boolean;
  needs_bowler: boolean;
  bowler_id?: string | null;
  bowler_name?: string | null;
  bowler_overs?: number | null;
  bowler_maidens?: number | null;
  bowler_runs?: number | null;
  bowler_wickets?: number | null;
  last_bowler_id?: string | null;
  last_bowler_name?: string | null;
  last_bowler_overs?: number | null;
  last_bowler_maidens?: number | null;
  last_bowler_runs?: number | null;
  last_bowler_wickets?: number | null;
  over_completed?: boolean;
  last_over_bowler_id?: string | null;
  innings_completed: boolean;
  match_completed: boolean;
  result_description: string | null;
  innings_break?: boolean;
  runs_scored?: number | null;
  extras?: number | null;
  extra_type?: string | null;
  is_wicket?: boolean | null;
  dismissal_type?: string | null;
}

/**
 * Who is asking for the scoring state, by their session, and whether they
 * may score the match: the scoring screen's answer to "may I score?", from
 * the same place that enforces it (`getScoringState`'s `access`). It comes
 * with the state the screen reads anyway, so the screen does not depend on
 * a second check through the browser's Firebase client, which waits on the
 * phone's storage before it can ask anything.
 */
export interface ScoringAccess {
  uid: string;
  canScore: boolean;
}
