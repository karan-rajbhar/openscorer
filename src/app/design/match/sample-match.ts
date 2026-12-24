import type {
  BattingPerformance,
  BowlingPerformance,
  FallOfWicket,
  Innings,
  Match,
} from "~/lib/match-types";

/*
 * A made-up match for /design/match: the real match page on sample data, for
 * checking it in each state without a signed-in user or a database.
 */

const MATCH_ID = "preview";

const person = (id: string) => ({
  id,
  full_name: id.replace(/(^| )\w/g, (c) => c.toUpperCase()),
});

const bat = (
  innings_id: string,
  name: string,
  position: number,
  runs_scored: number,
  balls_faced: number,
  fours: number,
  sixes: number,
  dismissal_type: string | null,
): BattingPerformance => ({
  id: `${innings_id}-bat-${name}`,
  match_id: MATCH_ID,
  innings_id,
  user_id: name,
  batting_position: position,
  runs_scored,
  balls_faced,
  fours,
  sixes,
  is_out: dismissal_type !== null,
  dismissal_type,
  user: person(name),
});

const bowl = (
  innings_id: string,
  name: string,
  overs_bowled: number,
  maidens: number,
  runs_conceded: number,
  wickets_taken: number,
): BowlingPerformance => ({
  id: `${innings_id}-bowl-${name}`,
  match_id: MATCH_ID,
  innings_id,
  user_id: name,
  overs_bowled,
  balls_bowled: Math.round(overs_bowled) * 6,
  runs_conceded,
  wickets_taken,
  maidens,
  wides: 0,
  no_balls: 0,
  user: person(name),
});

const fall = (
  innings_id: string,
  wicket_number: number,
  runs_at_fall: number,
  overs_at_fall: number,
  batter: string,
  dismissal_type: string,
  bowler: string,
  fielder?: string,
): FallOfWicket => ({
  id: `${innings_id}-fow-${wicket_number}`,
  match_id: MATCH_ID,
  innings_id,
  wicket_number,
  runs_at_fall,
  overs_at_fall,
  batsman_out_id: batter,
  dismissal_type,
  bowler_id: bowler,
  fielder_id: fielder ?? null,
  batsman: person(batter),
  bowler: person(bowler),
  fielder: fielder ? person(fielder) : null,
});

const FIRST: Innings = {
  id: "first",
  match_id: MATCH_ID,
  innings_number: 1,
  team_id: "nikhil",
  total_runs: 83,
  total_wickets: 6,
  total_balls: 48,
  total_overs: 8,
  is_completed: true,
  extras_total: 7,
  extras_byes: 0,
  extras_leg_byes: 0,
  extras_wides: 6,
  extras_no_balls: 1,
  extras_penalties: 0,
  batting_performances: [
    bat("first", "tarun", 1, 5, 4, 1, 0, "caught"),
    bat("first", "dheeraj", 2, 11, 6, 1, 1, "caught"),
    bat("first", "nikhil", 3, 36, 11, 1, 4, null),
    bat("first", "arjun", 4, 1, 2, 0, 0, "run_out"),
    bat("first", "kabir malhotra", 5, 23, 10, 2, 1, "stumped"),
  ],
  bowling_performances: [
    bowl("first", "sunny", 2, 0, 5, 2),
    bowl("first", "pranav", 2, 0, 19, 1),
    bowl("first", "varun", 2, 0, 24, 1),
    bowl("first", "bhaskar", 2, 0, 28, 2),
  ],
  fall_of_wickets: [
    fall("first", 1, 13, 1.1, "tarun", "caught", "sunny", "pranav"),
    fall("first", 2, 18, 2, "dheeraj", "caught", "sunny", "varun"),
    fall("first", 3, 40, 3.2, "arjun", "run_out", "bhaskar", "akshay"),
    fall("first", 4, 42, 3.4, "kabir malhotra", "stumped", "bhaskar", "dev"),
  ],
} as Innings;

const SECOND: Innings = {
  id: "second",
  match_id: MATCH_ID,
  innings_number: 2,
  team_id: "varun",
  total_runs: 68,
  total_wickets: 6,
  total_balls: 48,
  total_overs: 8,
  is_completed: true,
  target_runs: 84,
  extras_total: 6,
  extras_byes: 0,
  extras_leg_byes: 0,
  extras_wides: 5,
  extras_no_balls: 1,
  extras_penalties: 0,
  batting_performances: [
    bat("second", "kunal", 1, 16, 10, 2, 0, "caught"),
    bat("second", "pranav", 2, 9, 5, 2, 0, "caught"),
    bat("second", "varun", 3, 12, 8, 0, 1, "caught"),
    bat("second", "akshay", 4, 14, 7, 2, 1, null),
  ],
  bowling_performances: [
    bowl("second", "kabir malhotra", 2, 0, 15, 1),
    bowl("second", "arjun", 2, 0, 24, 2),
    bowl("second", "nikhil", 1, 1, 0, 0),
    bowl("second", "dheeraj", 3, 0, 29, 3),
  ],
  fall_of_wickets: [
    fall("second", 1, 17, 1.4, "pranav", "caught", "arjun", "jatin"),
    fall("second", 2, 45, 4.5, "varun", "caught", "dheeraj", "kabir malhotra"),
    fall("second", 3, 52, 6, "kunal", "caught", "arjun", "dheeraj"),
  ],
} as Innings;

const squad = (team: string, names: readonly string[]) =>
  names.map((name, i) => ({
    id: `${team}-${name}`,
    team_id: team,
    user_id: name,
    batting_order: i + 1,
    role_in_team: i === 0 ? "captain" : "player",
    user: person(name),
  }));

const BASE = {
  id: MATCH_ID,
  title: "Nikhil vs Varun",
  match_format: "Custom",
  overs_per_innings: 8,
  balls_per_over: 6,
  current_over: 0,
  current_ball: 0,
  scheduled_at: "2026-11-01T09:48:00.000Z",
  team1_id: "nikhil",
  team2_id: "varun",
  team1: {
    id: "nikhil",
    name: "Nikhil",
    short_name: "NIK",
    team_players: squad("nikhil", ["nikhil", "tarun", "dheeraj", "arjun"]),
  },
  team2: {
    id: "varun",
    name: "Varun",
    short_name: "VAR",
    team_players: squad("varun", ["varun", "kunal", "pranav", "akshay"]),
  },
  club_id: "club",
  club: { id: "club", name: "Lakeside Cricket Club" },
  toss_winner_team_id: "nikhil",
  toss_decision: "bat",
};

export type MatchState = "finished" | "live" | "upcoming" | "break";

/** The same match before, during and after. */
export const SAMPLE_MATCH = {
  finished: {
    ...BASE,
    status: "completed",
    current_innings: 2,
    winning_team_id: "nikhil",
    result_description: "Nikhil won by 15 runs",
    player_of_the_match_id: "nikhil",
    player_of_the_match: person("nikhil"),
    actual_start_time: "2026-11-01T09:48:00.000Z",
    innings: [FIRST, SECOND],
  },
  live: {
    ...BASE,
    status: "live",
    current_innings: 2,
    innings: [
      FIRST,
      {
        ...SECOND,
        total_runs: 52,
        total_wickets: 3,
        total_balls: 36,
        total_overs: 6,
        is_completed: false,
      },
    ],
  },
  /**
   * Between the innings: the engine opens the chase as the first innings
   * closes, so the break is a second innings nobody has bowled at yet.
   */
  break: {
    ...BASE,
    status: "live",
    current_innings: 2,
    innings: [
      FIRST,
      {
        ...SECOND,
        total_runs: 0,
        total_wickets: 0,
        total_balls: 0,
        total_overs: 0,
        is_completed: false,
        extras_total: 0,
        extras_wides: 0,
        extras_no_balls: 0,
        batting_performances: [],
        bowling_performances: [],
        fall_of_wickets: [],
      },
    ],
  },
  upcoming: {
    ...BASE,
    status: "scheduled",
    current_innings: 0,
    toss_winner_team_id: null,
    toss_decision: null,
    innings: [],
  },
} as unknown as Record<MatchState, Match>;
