import type { MatchSettingsUpdate } from "~/lib/match-changes";
import type { Match } from "~/lib/match-types";

/** All that "Match settings" holds; a target is the chase's own. */
export type MatchSettings = Required<Omit<MatchSettingsUpdate, "targetRuns">>;

/** What the match plays to now, with what an older one leaves open filled in. */
export function settingsOf(match: Match): MatchSettings {
  return {
    title: match.title || "",
    matchFormat: match.match_format || "T20",
    oversPerInnings: match.overs_per_innings || 20,
    wicketsPerInnings: match.wickets_per_innings || 10,
    ballsPerOver: match.balls_per_over || 6,
    maxBallsPerOver: match.max_balls_per_over ?? null,
    wideCountsAsBallFaced: Boolean(match.wide_counts_as_ball_faced),
    // On unless switched off (the Laws' convention; older matches too).
    noBallCountsAsBallFaced: match.noball_counts_as_ball_faced !== false,
    wideRunsToBatsman: Boolean(match.wide_runs_to_batsman),
    noballExtrasToBatsman: Boolean(match.noball_extras_to_batsman),
    lastManStands: Boolean(match.last_man_stands),
    goldenBall: Boolean(match.golden_ball),
    // On unless switched off (matches made before the setting play them).
    freeHit: match.free_hit !== false,
    // Both sides unless set (older club matches count both).
    clubSide: match.club_side ?? "both",
  };
}
