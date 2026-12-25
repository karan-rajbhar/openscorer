/**
 * Canonical match-domain types — the single source of truth for DB-shaped
 * match data shared across pages and components.
 *
 * These mirror the public schema (snake_case) plus the relation joins used
 * by `getMatch` / `getMatches`. Every component should consume these instead
 * of redeclaring its own interfaces — drifted copies of these types are what
 * caused the is_out/is_not_out and runs_at_fall/runs_at_wicket bugs.
 */

import type {
  ClubSide,
  CloseOfPlay,
  DlsRevision,
  PutThrough,
  PlayBreak,
  Tables,
} from "~/lib/firebase/types";

export type DbMatch = Tables<"matches">;
export type DbInnings = Tables<"innings">;
export type DbBall = Tables<"ball_by_ball">;
export type DbTeam = Tables<"teams">;
export type DbBattingPerformance = Tables<"batting_performances">;
export type DbBowlingPerformance = Tables<"bowling_performances">;
export type DbFallOfWicket = Tables<"fall_of_wickets">;
export type DbTeamPlayer = Tables<"team_players">;

export interface UserRef {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  username?: string | null;
}

export interface Team {
  id: string;
  name: string;
  short_name?: string | null;
  description?: string | null;
  logo_url?: string | null;
  /** "#rrggbb" or null. */
  primary_color?: string | null;
  secondary_color?: string | null;
  club_id?: string | null;
  captain_id?: string | null;
  vice_captain_id?: string | null;
  team_type?: string | null;
  created_by?: string | null;
  created_at?: string;
}

export interface MatchTeam extends Team {
  /** Joined when the query asks for it. */
  captain?: UserRef | null;
  /** Squad join used by the match info tab. */
  team_players?: TeamPlayer[];
}

export interface BattingPerformance {
  id: string;
  match_id: string;
  innings_id: string;
  user_id: string;
  batting_position?: number | null;
  runs_scored: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  is_out: boolean;
  dismissal_type?: string | null;
  is_current_batsman?: boolean | null;
  is_striker?: boolean | null;
  user?: UserRef | null;
}

export interface BowlingPerformance {
  id: string;
  match_id: string;
  innings_id: string;
  user_id: string;
  overs_bowled: number;
  balls_bowled: number;
  runs_conceded: number;
  wickets_taken: number;
  maidens: number;
  wides: number;
  no_balls: number;
  is_current_bowler?: boolean | null;
  user?: UserRef | null;
}

export interface InningsPartnership {
  batsman1_id: string;
  batsman2_id: string;
  /** The wicket that ended it; null while unbroken (or ended by a retirement). */
  wicket_number?: number | null;
  runs?: number | null;
  balls?: number | null;
  /** Each batter's runs and balls faced in it (absent on older stands). */
  batsman1_runs?: number | null;
  batsman1_balls?: number | null;
  batsman2_runs?: number | null;
  batsman2_balls?: number | null;
  start_over?: number | null;
  end_over?: number | null;
  is_current?: boolean | null;
}

export interface FallOfWicket {
  id: string;
  match_id: string;
  innings_id: string;
  wicket_number: number;
  runs_at_fall: number;
  overs_at_fall: number;
  batsman_out_id: string;
  dismissal_type?: string | null;
  bowler_id?: string | null;
  fielder_id?: string | null;
  batsman?: UserRef | null;
  bowler?: UserRef | null;
  fielder?: UserRef | null;
}

export interface BallEvent {
  id: string;
  batsman?: UserRef | null;
  bowler?: UserRef | null;
  non_striker?: UserRef | null;
  fielder?: UserRef | null;
  innings?: { innings_number: number; team_id: string } | null;
  match_id: string;
  innings_id: string;
  over_number: number;
  ball_number: number;
  batsman_id: string;
  non_striker_id?: string | null;
  /** Its batter was batting on alone (`last_man_stands`): there was no non-striker. */
  alone?: boolean | null;
  bowler_id?: string | null;
  fielder_id?: string | null;
  runs_scored: number;
  extras: number;
  extra_type?: string | null;
  is_wicket: boolean;
  dismissal_type?: string | null;
  dismissed_player_id?: string | null;
  dismissed_player?: UserRef | null;
  commentary?: string | null;
  shot_zone?: string | null;
  /** On a no-ball: its completed runs were byes / leg byes (in extras). */
  no_ball_runs?: "bye" | "leg_bye" | null;
  seq?: number;
}

export interface Innings {
  id: string;
  match_id: string;
  innings_number: number;
  team_id: string;
  total_runs: number;
  total_wickets: number;
  total_balls: number;
  total_overs: number;
  is_completed: boolean;
  target_runs?: number | null;
  /** Closed by a declaration (with no ball: forfeited). */
  declared?: boolean | null;
  /** The side is following on (a two-innings match's third innings). */
  follow_on?: boolean | null;
  /** Who bats on alone (`InningsRow.lone_batter_id`); out, they stay named. */
  lone_batter_id?: string | null;
  extras_total: number;
  extras_byes: number;
  extras_leg_byes: number;
  extras_wides: number;
  extras_no_balls: number;
  extras_penalties: number;
  extras_bonuses?: number;
  /** The match's count of what was scored, while this innings is the current one. */
  last_ball_seq?: number | null;
  /** The moment the innings before it ended (the first: the toss). */
  created_at?: string | null;
  batting_performances?: BattingPerformance[];
  bowling_performances?: BowlingPerformance[];
  ball_by_ball?: BallEvent[];
  fall_of_wickets?: FallOfWicket[];
  /** Stands in order, as stored on the innings (batters by id). */
  partnerships?: InningsPartnership[];
}

export interface Match {
  id: string;
  title: string;
  match_format: string;
  /**
   * Null in a two-innings match with no overs limit (a Test): read it
   * through `oversLimitOf` / `inningsLimits`, never as a number.
   */
  overs_per_innings: number | null;
  /** 2 in a Test or another two-innings match (`~/lib/multi-innings`). */
  innings_per_side?: number | null;
  /** Days a two-innings match is scheduled for. */
  days?: number | null;
  /** The day of play a two-innings match is on (absent: 1). */
  current_day?: number | null;
  /** Lunch, tea or stumps in a two-innings match. */
  play_break?: PlayBreak | null;
  /** The score at each close of play (two-innings matches). */
  close_of_play?: CloseOfPlay[] | null;
  balls_per_over?: number | null;
  max_balls_per_over?: number | null;
  wide_counts_as_ball_faced?: boolean | null;
  wide_runs_to_batsman?: boolean | null;
  noball_extras_to_batsman?: boolean | null;
  /** A no-ball counts as a ball faced (null or absent: on). */
  noball_counts_as_ball_faced?: boolean | null;
  status: string;
  current_innings: number;
  current_over: number;
  current_ball: number;
  venue?: string | null;
  created_at?: string | null;
  scheduled_at?: string | null;
  actual_start_time?: string | null;
  actual_end_time?: string | null;
  toss_winner_team_id?: string | null;
  toss_decision?: string | null;
  result_type?: "win" | "tie" | "no_result" | "abandoned" | string | null;
  winning_team_id?: string | null;
  win_margin_type?: "runs" | "wickets" | "balls" | string | null;
  win_margin?: number | null;
  result_description?: string | null;
  /** The chase target revised by DLS, if any (innings, target, overs). */
  dls_revision?: DlsRevision | null;
  /** Who goes on from a knockout match that nobody won, as its organisers say. */
  through?: PutThrough | null;
  weather_conditions?: string | null;
  pitch_conditions?: string | null;
  ball_type?: string | null;
  umpire1_name?: string | null;
  umpire2_name?: string | null;
  third_umpire_name?: string | null;
  scorer_name?: string | null;
  team1_id: string;
  team2_id: string;
  created_by?: string | null;
  match_admins?: string[] | null;
  player_of_the_match_id?: string | null;
  player_of_the_match?: UserRef | null;
  wickets_per_innings?: number | null;
  last_man_stands?: boolean | null;
  golden_ball?: boolean | null;
  /** Free hit after a no-ball; null or absent: on. */
  free_hit?: boolean | null;
  club_id?: string | null;
  /** The side(s) whose players count for the club; null or absent: both. */
  club_side?: ClubSide | null;
  tournament_id?: string | null;
  /** In a tournament with groups or a knockout: "group" or "knockout". */
  stage?: string | null;
  season_id?: string | null;
  team1: MatchTeam;
  team2: MatchTeam;
  innings?: Innings[];
  tournament?: {
    id: string;
    name: string;
    tournament_format?: string | null;
    venue?: string | null;
  } | null;
  club?: { id: string; name: string } | null;
  /** Copies kept on the match by the write hooks (lists read these). */
  tournament_snapshot?: { id?: string | null; name?: string | null } | null;
  club_snapshot?: { id?: string | null; name?: string | null } | null;
}

/**
 * The competition a match belongs to, by name: its tournament, else its
 * club. List rows carry only the snapshots (no embed), so both count (M2).
 */
export function competitionNameOf(
  match: Pick<Match, "tournament" | "club" | "tournament_snapshot" | "club_snapshot">,
): string | null {
  return (
    match.tournament?.name ??
    match.tournament_snapshot?.name ??
    match.club?.name ??
    match.club_snapshot?.name ??
    null
  );
}

export interface TeamPlayer {
  id: string;
  team_id: string;
  user_id: string;
  jersey_number?: number | null;
  batting_order?: number | null;
  is_playing_xi?: boolean | null;
  role_in_team?: string | null;
  user?: UserRef | null;
}
