import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const askedAbout = vi.hoisted(() => vi.fn());
vi.mock("~/components/matches/club-suggestion", () => ({
  ClubSuggestionCard: ({ match }: { match: unknown }) => void askedAbout(match),
}));

import { makeInnings, makeMatch } from "~/test/factories";
import { MatchNotices } from "./match-notices";
import type { LoadedScreen } from "./use-scoring-screen";

it("says how the match ended, and who goes through where nobody won", () => {
  const match = makeMatch({
    status: "completed",
    result_description: "Match tied",
    through: { team_ids: ["t1"], cup: false },
  });
  const s = { match, matchShare: {}, battingTeamPlayers: [], bowlingTeamPlayers: [] } as unknown as LoadedScreen;
  render(<MatchNotices s={s} />);
  expect(screen.getByText("Match tied. Royal Tigers go through")).toBeInTheDocument();
});

it("names the player of the match by the scorecard where the squads have only their old id", () => {
  const batted = (id: string, full_name: string, runs_scored: number) => ({
    id, match_id: "m1", innings_id: "inn-1", user_id: id, runs_scored, balls_faced: 9, fours: 0, sixes: 0, is_out: false, user: { id, full_name },
  });
  const match = makeMatch({
    status: "completed",
    player_of_the_match_id: "now",
    innings: [makeInnings({ batting_performances: [batted("now", "Edvin Norling", 41), batted("a", "Dev Rao", 3)] })],
  });
  const inSquad = (user_id: string, full_name: string) => ({ user_id, user: { id: user_id, full_name } });
  const s = {
    match,
    isScorer: true,
    matchShare: {},
    battingTeamPlayers: [inSquad("before", "edvin"), inSquad("a", "Dev Rao")],
    bowlingTeamPlayers: [],
  } as unknown as LoadedScreen;
  render(<MatchNotices s={s} />);
  expect(screen.getByText("Player of the match: Edvin Norling")).toBeInTheDocument();
});

it("asks about the match's club with both squads, as only they tell which one it is", () => {
  const match = makeMatch({ status: "completed" });
  const squad = (id: string) => [{ user_id: id, user: { id, full_name: id } }];
  const s = {
    match,
    isScorer: true,
    matchShare: {},
    battingTeam: { id: match.team2.id, name: "Second" },
    bowlingTeam: { id: match.team1.id, name: "First" },
    battingTeamPlayers: squad("b1"),
    bowlingTeamPlayers: squad("a1"),
  } as unknown as LoadedScreen;
  render(<MatchNotices s={s} />);
  expect(askedAbout).toHaveBeenLastCalledWith(
    expect.objectContaining({
      id: match.id,
      team1: expect.objectContaining({ team_players: squad("a1") }),
      team2: expect.objectContaining({ team_players: squad("b1") }),
    }),
  );
});
