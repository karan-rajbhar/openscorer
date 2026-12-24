/** What a producer chooses from, in the control room and in the app. No web parts here. */

import type {
  ActiveLowerThirdStrap,
  LiveMatchState,
  PresentationCardType,
} from "~/components/overlay/types";
import type { Match, TeamPlayer } from "~/lib/match-types";
import type { SceneLayout } from "~/lib/overlay-state";
import { inSquadOrder } from "~/lib/player-order";

/** What a stream says in a pause. The picture has the words, and the score. */
export const NOTICES = [
  { type: "drinks", label: "Drinks break" },
  { type: "rain_delay", label: "Rain has stopped play" },
  { type: "innings_break", label: "Innings break" },
  { type: "timeout", label: "Time out" },
] as const;

/** Where the score bar sits. */
export const LAYOUTS: Array<{ id: SceneLayout; label: string }> = [
  { id: "bottom", label: "Bottom" },
  { id: "top", label: "Top" },
  { id: "compact", label: "Corner" },
];

/** Lower thirds from the live score. `strapAvailable` (`./strap-text`) says which can be shown. */
export const STRAPS: Array<{
  type: ActiveLowerThirdStrap["type"];
  label: string;
  hint: string;
  key: string;
}> = [
  {
    type: "batsman",
    label: "Striker",
    hint: "Runs, balls, strike rate",
    key: "B",
  },
  { type: "bowler", label: "Bowler", hint: "Wickets, runs, economy", key: "O" },
  {
    type: "partnership",
    label: "Partnership",
    hint: "The stand so far",
    key: "P",
  },
  { type: "target", label: "Chase", hint: "Runs needed from balls", key: "T" },
  {
    type: "last_wicket",
    label: "Last wicket",
    hint: "Who went, how, for what",
    key: "L",
  },
  {
    type: "win_predictor",
    label: "Win predictor",
    hint: "An estimate, labelled as one",
    key: "E",
  },
  {
    type: "commentary",
    label: "Commentary",
    hint: "The scorer's note on the last ball",
    key: "C",
  },
  { type: "powerplay", label: "Powerplay", hint: "While it is on", key: "Y" },
];

/** Full-screen cards: {@link presentationCardUnavailable} says which cannot. */
export const CARDS: Array<{ id: PresentationCardType; label: string }> = [
  { id: "toss", label: "Toss" },
  { id: "playing_xi", label: "Playing XI" },
  { id: "scorecard", label: "Scorecard" },
  { id: "partnership", label: "Partnership" },
  { id: "over_summary", label: "This over" },
  { id: "result", label: "Result" },
];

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

/** Whether a card has the data it shows (the control room disables it otherwise). */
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
      return state.status === "completed" && !!state.result_description;
  }
}

const CARD_REASON: Record<PresentationCardType, string> = {
  none: "",
  toss: "No toss recorded yet",
  playing_xi: "No playing XI picked yet",
  scorecard: "Starts with the first innings",
  partnership: "Only while an innings is in play",
  over_summary: "Only while an over is in progress",
  result: "After the match",
};

/**
 * Why a card cannot go up (the control room's hint), or null when it can:
 * {@link presentationCardAvailable} in words.
 */
export function presentationCardUnavailable(
  card: PresentationCardType,
  state: LiveMatchState,
  match: Match | null | undefined,
): string | null {
  return presentationCardAvailable(card, state, match)
    ? null
    : CARD_REASON[card] || "Not available yet";
}
