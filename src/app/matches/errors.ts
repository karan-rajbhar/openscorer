import { DATABASE_UNAVAILABLE, isDatabaseFailure } from "~/lib/db-errors";

/**
 * Said when the database did not answer. Not that nothing was changed: some
 * actions save in steps, and a save can stand though its answer was lost.
 */
export const TRY_AGAIN =
  "The database did not answer. Please try again in a moment.";

export const ERROR_MESSAGES: Record<string, string> = {
  awaiting_new_batsman: "Select the new batsman before scoring the next ball.",
  bowler_not_set: "Select a bowler before scoring the next ball.",
  // Mostly another phone scoring the same match: it moved the strike, or
  // brought in the next batter, before this phone's ball reached the server.
  striker_mismatch:
    "The batters at the crease had changed, perhaps on another phone.",
  non_striker_mismatch:
    "The batters at the crease had changed, perhaps on another phone.",
  scored_elsewhere:
    "The score changed on another phone first. Check it and enter only what is missing.",
  same_bowler_next_over:
    "This bowler just bowled the previous over. Choose a different bowler.",
  player_not_in_batting_team: "Selected player is not on the batting team.",
  bowler_is_current_batsman:
    "This player is currently batting and cannot bowl.",
  bowler_in_batting_team: "Selected bowler belongs to the batting team.",
  batsman_is_current_bowler: "This player is currently bowling and cannot bat.",
  player_already_out: "That batsman is already dismissed.",
  player_already_batted: "That player has already batted in this innings.",
  batter_has_batted:
    "This batter has already been at the crease for a ball, so they cannot be changed. If the wrong player was recorded, use Wrong player: replace. If they are leaving the field, retire them.",
  player_not_in_match:
    "That player has nothing recorded in this match, so there is nothing to replace.",
  player_already_in_match:
    "That player already has a part in this match. Pick someone who did not play, or correct the balls one by one.",
  player_not_in_team: "Add the player to the team's squad first.",
  players_played_together:
    "These two played in the same match, so they are different people.",
  player_has_account:
    "This player has signed in or been invited, so their profile stays. Only a player who has never signed in can be merged or removed.",
  player_has_records:
    "This player has matches recorded, so they stay. Merge them into the right player instead.",
  player_in_match:
    "This player still has a part in this match, so they stay in the squad.",
  player_not_batted:
    "This batter has not faced a ball yet: change them instead of correcting.",
  later_batter_bowled:
    "That player bowled for the other side in this innings. Choose the batter who came in.",
  later_batter_at_crease:
    "That player was batting at the other end. Choose the batter who came in.",
  batter_at_other_end:
    "That player was batting at the other end. Choose who faced this ball.",
  batter_already_out:
    "That would put a batter at the crease after they were out. Check the ball where the mix-up starts and the ball where it ends.",
  over_not_found: "That over has no balls to correct.",
  ball_not_found:
    "That ball is no longer in the log, perhaps undone meanwhile.",
  innings_not_found: "That innings could not be found. Open the match again.",
  too_many_batsmen: "All 11 batsmen have already batted.",
  match_not_live: "The match is not live.",
  super_over_needs_tie:
    "A super over starts only after a tied match. It may have started already on another phone.",
  no_open_innings: "No open innings found.",
  draw_needs_two_innings:
    "Only a two-innings match (a Test) can be drawn. End a limited-overs match early instead.",
  par_moved:
    "The score has changed since. Look at who wins now before you end the match.",
  no_par_score:
    "This match cannot end by the par score now. Open it again and look at the score.",
  follow_on_unavailable:
    "The follow-on can be decided only before the third innings' first ball, when the side batting first leads by enough.",
  nothing_to_undo: "Nothing to undo.",
  innings_not_migrated:
    "This innings is still in the old storage format. Run the stage 2 migration, then retry.",
  not_authorized: "You do not have permission to score this match.",
  "ON CONFLICT specification":
    "A scoring synchronization issue occurred. Open the match again and try once more.",
  "violates unique constraint":
    "This player already has a record in this innings.",
  "violates foreign key constraint":
    "The referenced player, team, or match could not be found.",
  [DATABASE_UNAVAILABLE]: TRY_AGAIN,
  "fetch failed":
    "Database connection error. Please check your connection and retry.",
  "connection refused":
    "Database server is unreachable. Please verify connection and retry.",
  "statement timeout": "The database query timed out. Please retry.",
  "canceling statement due to statement timeout":
    "The database query timed out. Please retry.",
  "JWT expired": "Your session has expired. Please sign in again.",
  "token expired": "Your session has expired. Please sign in again.",
  team_not_found: "The selected team could not be found.",
  name_required: "Please enter a player name.",
};

/**
 * Failures that say nothing about the action itself (the connection, the
 * session): sending it again later may work. Every other entry above is the
 * engine refusing the action by its rules.
 */
const NOT_REFUSALS = new Set([
  DATABASE_UNAVAILABLE,
  "ON CONFLICT specification",
  "fetch failed",
  "connection refused",
  "statement timeout",
  "canceling statement due to statement timeout",
  "JWT expired",
  "token expired",
  // Database conflicts: may pass on a second try, as before.
  "violates unique constraint",
  "violates foreign key constraint",
]);

/**
 * Whether `message` (raw, or as {@link friendlyError} words it) is the
 * engine refusing an action by its rules, so that sending it again cannot
 * succeed: the batters changed, the score moved on, the innings is over.
 */
export function isRefusal(message: string): boolean {
  if (!message) return false;
  return Object.entries(ERROR_MESSAGES).some(
    ([key, text]) =>
      !NOT_REFUSALS.has(key) && (message === text || message.includes(key)),
  );
}

/** Entries that are the database not answering (see `~/lib/db-errors`). */
const FAILURES = [
  DATABASE_UNAVAILABLE,
  "fetch failed",
  "connection refused",
  "statement timeout",
  "canceling statement due to statement timeout",
];

/**
 * Whether `message` (raw, or as {@link friendlyError} words it) is the
 * database not answering: nothing was decided about the action, which is to
 * be sent again as it is.
 */
export function isTryAgain(message: string): boolean {
  if (!message) return false;
  return (
    isDatabaseFailure(message) ||
    FAILURES.some((key) => message === ERROR_MESSAGES[key])
  );
}

export function friendlyError(message: string): string {
  if (!message) return message;
  for (const [key, translation] of Object.entries(ERROR_MESSAGES)) {
    if (message.includes(key)) {
      return translation;
    }
  }
  return isDatabaseFailure(message) ? TRY_AGAIN : message;
}
