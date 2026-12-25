/**
 * The matches that broke a graphic before: the gallery's match, bent. What
 * its innings' rows and its ball log say does not always agree: only how a
 * graphic takes it counts.
 */
import { galleryMatch, type GalleryState } from "~/components/overlay/packages/gallery-data";
import type { LiveMatchState, OverlaySnapshots } from "~/components/overlay/types";
import type { Innings, Match, TeamPlayer } from "~/lib/match-types";

export interface OddMatch {
  state: LiveMatchState;
  match: Match | null;
  snapshots?: OverlaySnapshots | null;
}

const at = (moment: GalleryState): { state: LiveMatchState; match: Match } => galleryMatch(moment, "normal");
const RIV = "Riverside Rangers";
const HAW = "Harbour Hawks";
const { state: live, match: full } = at("live");
const [hawks, rangers] = full.innings! as [Innings, Innings];

/** An innings of a super over: three may bat, one bowls. */
const superOver = (n: number, of: Innings, bowled: Innings, made: Partial<Innings>): Innings => ({
  ...of,
  id: `super-${n}`,
  innings_number: n,
  extras_total: 0,
  extras_wides: 0,
  batting_performances: of.batting_performances!.slice(0, 2).map((b, i) => ({ ...b, id: `${b.id}-s`, runs_scored: 3 + i, balls_faced: 2 + i, fours: 0, sixes: 0, is_out: false, dismissal_type: null, is_current_batsman: true, is_striker: i === 0 })),
  bowling_performances: bowled.bowling_performances!.slice(0, 1).map((b) => ({ ...b, id: `${b.id}-s`, balls_bowled: made.total_balls ?? 6, runs_conceded: made.total_runs ?? 0, wickets_taken: 0 })),
  fall_of_wickets: [],
  partnerships: [],
  ball_by_ball: [],
  ...made,
});

const tied = { ...rangers, total_runs: 156, total_wickets: 7, total_balls: 120, is_completed: true };
const superFirst = superOver(3, rangers, hawks, { total_runs: 11, total_wickets: 1, total_balls: 6, is_completed: true });
const superSecond = superOver(4, hawks, rangers, { total_runs: 5, total_wickets: 0, total_balls: 3, is_completed: false });

const player = (side: "team1" | "team2", n: number): TeamPlayer => {
  const like = full[side]!.team_players![0]!;
  const id = `${side}-extra-${n}`;
  return { ...like, id, user_id: id, role_in_team: "player", user: { id, full_name: `Extra Player${n}` } };
};
const more = (side: "team1" | "team2") => ({ ...full[side]!, team_players: [...full[side]!.team_players!, player(side, 1), player(side, 2)] });

const nameless = (innings: Innings): Innings => ({
  ...innings,
  batting_performances: innings.batting_performances!.map((b) => ({ ...b, user: undefined })),
  bowling_performances: innings.bowling_performances!.map((b) => ({ ...b, user: undefined })),
});
const unnamed = (side: "team1" | "team2") => ({ ...full[side]!, team_players: full[side]!.team_players!.map((p) => ({ ...p, user: undefined })) });

const test = (n: number, of: Innings, made: Partial<Innings>): Innings => ({ ...of, id: `test-${n}`, innings_number: n, is_completed: true, ...made });

export const ODD: Record<string, OddMatch> = {
  "a chase in a super over": {
    state: {
      ...live, innings_number: 4, current_innings: 4, batting_team_name: HAW, batting_team_short_name: "HAW", bowling_team_name: RIV, bowling_team_short_name: "RIV",
      total_runs: 5, total_wickets: 0, total_balls: 3, target_runs: 12, runs_needed: 7, balls_remaining: 3, required_run_rate: 14, current_run_rate: 10,
      striker_name: "Ethan Brooks", striker_id: hawks.batting_performances![0]!.user_id, striker_runs: 3, striker_balls: 2, striker_fours: 0, striker_sixes: 0,
      non_striker_name: "Kabir Shah", non_striker_id: hawks.batting_performances![1]!.user_id, non_striker_runs: 4, non_striker_balls: 3, non_striker_fours: 0, non_striker_sixes: 0,
      current_bowler_name: "Ben Carter", bowler_id: rangers.batting_performances!.at(-1)!.user_id, bowler_balls: 3, bowler_runs: 5, bowler_wickets: 0, bowler_maidens: 0,
      this_over_balls: "1 4 0", this_over_runs: 5, partnership_runs: 5, partnership_balls: 3, last_wicket: null, current_over: 0, current_ball: 3,
    },
    match: { ...full, innings: [hawks, tied, superFirst, superSecond] },
  },
  "a match won in the super over": {
    state: { ...at("result").state, innings_number: 4, total_runs: 12, total_wickets: 0, total_balls: 4, result_description: `${HAW} won (Super Over)` },
    match: { ...at("result").match, innings: [hawks, tied, superFirst, { ...superSecond, total_runs: 12, total_balls: 4, is_completed: true }] },
  },
  "a target changed by rain": {
    state: { ...live, dls_overs: 12, target_runs: 98, total_runs: 60, total_wickets: 2, total_balls: 40, current_over: 6, current_ball: 4, runs_needed: 38, balls_remaining: 32, required_run_rate: 7.13, current_run_rate: 9 },
    match: full,
  },
  "a break after rain": {
    state: { ...at("break").state, dls_overs: 12, target_runs: 98, runs_needed: 98, balls_remaining: 72, required_run_rate: 8.17 },
    match: full,
  },
  "an awarded match": {
    state: { ...at("pre").state, status: "completed", result_type: "awarded", winning_team_name: HAW, result_description: `Match awarded to ${HAW}: ${RIV} did not turn up` },
    match: { ...full, status: "completed", innings: [] },
  },
  "an abandoned match": {
    state: { ...at("first").state, status: "abandoned", result_type: "abandoned", result_description: "Match abandoned: Rain" },
    match: { ...full, status: "abandoned", innings: [hawks] },
  },
  "the last batter alone": { state: galleryMatch("live", "alone").state, match: full },
  "sides of thirteen": {
    state: live,
    match: { ...full, team1: more("team1"), team2: more("team2") },
  },
  "nobody with a name": {
    state: { ...live, striker_name: null, non_striker_name: null, current_bowler_name: null, last_wicket: { ...live.last_wicket!, name: "" } },
    match: { ...full, team1: unnamed("team1"), team2: unnamed("team2"), innings: [nameless(hawks), nameless(rangers)] },
  },
  "a match without a tournament": {
    state: { ...live, tournament_name: null, title: `${RIV} vs ${HAW}` },
    match: { ...full, title: `${RIV} vs ${HAW}`, tournament: null },
    snapshots: null,
  },
  "a match that is still being read": { state: live, match: null, snapshots: null },
  "overs of eight balls": {
    state: { ...live, overs_per_innings: 10, total_runs: 70, total_balls: 66, target_runs: 90, runs_needed: 20, balls_remaining: 14, current_over: 8, current_ball: 2, bowler_balls: 10, current_run_rate: 8.48, required_run_rate: 11.43 },
    match: { ...full, overs_per_innings: 10, balls_per_over: 8 },
  },
  "the third innings of a Test": {
    state: { ...live, innings_per_side: 2, match_format: "Test", innings_number: 3, day: 3, target_runs: null, runs_needed: null, balls_remaining: null, required_run_rate: null, overs_per_innings: null, total_runs: 138, total_wickets: 5 } as LiveMatchState,
    match: {
      ...full, match_format: "Test",
      innings: [test(1, rangers, { total_runs: 211, total_wickets: 10, total_balls: 420 }), test(2, hawks, { total_runs: 398, total_wickets: 8, total_balls: 660, declared: true }), test(3, rangers, { is_completed: false })],
    },
  },
  "a Test won by an innings": {
    state: { ...at("result").state, innings_per_side: 2, match_format: "Test", innings_number: 3, overs_per_innings: null, total_runs: 138, total_wickets: 10, result_description: `${HAW} won by an innings and 49 runs` } as LiveMatchState,
    match: {
      ...at("result").match, match_format: "Test",
      innings: [test(1, rangers, { total_runs: 211, total_wickets: 10, total_balls: 420 }), test(2, hawks, { total_runs: 398, total_wickets: 8, total_balls: 660, declared: true }), test(3, rangers, { total_runs: 138, total_wickets: 10 })],
    },
  },
};
