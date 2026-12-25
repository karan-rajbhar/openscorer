import { describe, expect, it } from "vitest";
import {
  DEMO_MATCH_DETAILS,
  DEMO_MATCH_STATE,
  DEMO_PRE_STATE,
  DEMO_RESULT_STATE,
} from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState } from "~/components/overlay/types";
import type { Match } from "~/lib/match-types";
import { CARDS, presentationCardUnavailable, STRAPS } from "./desk";
import { strapAvailable, strapText } from "./strap-text";

/** Nothing has happened yet, not even the toss. */
const EMPTY: LiveMatchState = {
  ...DEMO_PRE_STATE,
  toss_winner_team_id: null,
  last_ball_commentary: null,
};
const unpicked = (team: Match["team1"]): Match["team1"] => ({
  ...team,
  team_players: team.team_players?.map((p) => ({ ...p, is_playing_xi: null })),
});
const NOBODY: Match = {
  ...DEMO_MATCH_DETAILS,
  team1: unpicked(DEMO_MATCH_DETAILS.team1),
  team2: unpicked(DEMO_MATCH_DETAILS.team2),
};

describe("what a producer may put on the picture now", () => {
  it("is a lower third with something to say", () => {
    const now = (state: LiveMatchState) =>
      STRAPS.filter((s) => strapAvailable(s.type, state)).map((s) => s.type);
    expect(now(EMPTY)).toEqual([]);
    expect(now({ ...EMPTY, striker_name: "Asha Rao" })).toEqual(["batsman"]);
    // Nobody at the other end yet, after a wicket.
    expect(
      now({ ...EMPTY, striker_name: "Asha Rao", partnership_runs: 0 }),
    ).toEqual(["batsman"]);
    expect(now({ ...EMPTY, current_bowler_name: "Meera Das" })).toEqual([
      "bowler",
    ]);
    // A target set at the break: nobody chases it yet.
    expect(now({ ...EMPTY, target_runs: 151 })).toEqual([]);
    expect(now({ ...EMPTY, target_runs: 151, runs_needed: 151 })).toEqual([
      "target",
    ]);
    // What it says and whether it can are one thing.
    for (const { type } of STRAPS) {
      for (const state of [EMPTY, DEMO_MATCH_STATE]) {
        const says = strapText({ id: "s", type, title: "" }, state);
        expect(strapAvailable(type, state), type).toBe(says !== null);
      }
    }
  });

  it("is a card with its data, or the reason why not", () => {
    const why = (state: LiveMatchState, match: Match) =>
      CARDS.map((c) => presentationCardUnavailable(c.id, state, match));
    expect(why(EMPTY, NOBODY)).toEqual([
      "No toss recorded yet",
      "No playing XI picked yet",
      "Starts with the first innings",
      "Only while an innings is in play",
      "Only while an over is in progress",
      "After the match",
    ]);
    expect(why(DEMO_RESULT_STATE, DEMO_MATCH_DETAILS)).toEqual(
      CARDS.map(() => null),
    );
  });
});
