/** What a card has to show, from the live score and the match. No web parts here. */

import type {
  LiveMatchState,
  PresentationCardType,
} from "~/components/overlay/types";
import type { Match, TeamPlayer } from "~/lib/match-types";
import { inSquadOrder } from "~/lib/player-order";

/** "this over" tokens from `live_state.this_over_balls`. */
export function overTokens(state: Pick<LiveMatchState, "this_over_balls">) {
  return (state.this_over_balls ?? "").split(" ").filter(Boolean);
}

/** The playing XI of a team: players flagged for this match, in order. */
export function playingXi(players: TeamPlayer[] | undefined): TeamPlayer[] {
  // A set batting order, then A to Z (the stored order was shuffled).
  return inSquadOrder(
    (players ?? []).filter((p) => p.is_playing_xi === true),
  );
}

/** The side that won the toss, from the match's team ids. */
export function tossWinnerName(
  state: LiveMatchState,
  match: Match | null | undefined,
): string | null {
  if (!state.toss_winner_team_id || !match) return null;
  if (state.toss_winner_team_id === match.team1_id) return state.team1_name;
  if (state.toss_winner_team_id === match.team2_id) return state.team2_name;
  return null;
}

/** Whether a card has the data it shows. */
export function presentationCardAvailable(
  card: PresentationCardType,
  state: LiveMatchState,
  match: Match | null | undefined,
): boolean {
  switch (card) {
    case "none":
      return false;
    case "toss":
      return !!state.toss_winner_team_id && !!tossWinnerName(state, match);
    case "playing_xi":
      return (
        playingXi(match?.team1?.team_players).length > 0 ||
        playingXi(match?.team2?.team_players).length > 0
      );
    case "scorecard":
      return (state.innings_number ?? 0) > 0;
    case "partnership":
      return (
        state.partnership_runs !== null &&
        !!state.striker_name &&
        !!state.non_striker_name
      );
    case "over_summary":
      return overTokens(state).length > 0;
    case "result":
      // A match in its super over has a line about that.
      return (state.status === "completed" || state.status === "abandoned") && !!state.result_description;
  }
}
