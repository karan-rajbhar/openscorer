import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { makeMatch } from "~/test/factories";
import { MatchNotices } from "./match-notices";
import type { LoadedScreen } from "./use-scoring-screen";

vi.mock("~/components/matches/club-suggestion", () => ({
  ClubSuggestionCard: () => null,
}));

it("says how the match ended, and who goes through where nobody won", () => {
  const match = makeMatch({
    status: "completed",
    result_description: "Match tied",
    through: { team_ids: ["t1"], cup: false },
  });
  const s = {
    match,
    matchShare: {},
    battingTeamPlayers: [],
    bowlingTeamPlayers: [],
  } as unknown as LoadedScreen;
  render(<MatchNotices s={s} />);
  expect(
    screen.getByText("Match tied. Royal Tigers go through"),
  ).toBeInTheDocument();
});
