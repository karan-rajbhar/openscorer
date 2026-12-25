import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const askedAbout = vi.hoisted(() => vi.fn());
vi.mock("~/components/matches/club-suggestion", () => ({
  ClubSuggestionCard: ({ match }: { match: unknown }) => void askedAbout(match),
}));

/** What a scorer goes on to, as `useNextStep` has it. */
let step: NextStep | null;
vi.mock("./use-next-step", () => ({ useNextStep: () => step }));

import { makeInnings, makeMatch } from "~/test/factories";
import { MatchNotices } from "./match-notices";
import type { NextStep } from "./use-next-step";
import type { LoadedScreen } from "./use-scoring-screen";

beforeEach(() => {
  step = null;
});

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

it("leads a scorer on to what comes next, after a match given up too", () => {
  step = { kind: "match", title: "Next: Tin Shed v Copper Mill", note: "Today, 09:50 · Riverside Cricket Ground", path: "/matches/m2/score" };
  for (const status of ["completed", "abandoned"] as const) {
    const s = { match: makeMatch({ status }), isScorer: true, matchShare: {}, battingTeamPlayers: [], bowlingTeamPlayers: [] } as unknown as LoadedScreen;
    const { unmount } = render(<MatchNotices s={s} />);
    expect(screen.getByRole("link", { name: "Next: Tin Shed v Copper Mill Today, 09:50 · Riverside Cricket Ground" })).toHaveAttribute("href", "/matches/m2/score");
    // Where it is played comes last, and must not be cut off.
    expect(screen.getByText(/Riverside Cricket Ground$/)).toHaveClass("whitespace-normal");
    unmount();
  }
});

it("leads nowhere without a signal, and asks again when it did not load", () => {
  const s = { match: makeMatch({ status: "completed" }), isScorer: true, matchShare: {}, battingTeamPlayers: [], bowlingTeamPlayers: [] } as unknown as LoadedScreen;
  step = { kind: "again", title: "Play again", note: "Needs a signal: try again later", path: null };
  const { rerender } = render(<MatchNotices s={s} />);
  expect(screen.getByText("Needs a signal: try again later")).toBeInTheDocument();
  expect(screen.queryByRole("link")).toBeNull();
  const retry = vi.fn();
  step = { kind: "match", title: "Next match", note: "It did not load. Tap to try again.", path: null, retry };
  rerender(<MatchNotices s={s} />);
  fireEvent.click(screen.getByRole("button", { name: /Next match/ }));
  expect(retry).toHaveBeenCalled();
});
