import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { HeadToHead } from "./head-to-head";
import * as matchQueries from "~/lib/hooks/useMatchQueries";

vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useHeadToHeadQuery: vi.fn(),
}));

describe("HeadToHead", () => {
  const team1 = { id: "t1", name: "Royal Tigers", short_name: "RTG" };
  const team2 = { id: "t2", name: "Coastal Kings", short_name: "CKS" };

  it("renders loading indicator while query is pending", () => {
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: null,
      isLoading: true,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(
      screen.getByText(/loading head-to-head records/i),
    ).toBeInTheDocument();
  });

  it("renders zero matches view when no prior matches exist", () => {
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(screen.getByText("Head-to-head record")).toBeInTheDocument();
    expect(
      screen.getByText(/no completed matches between royal tigers/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("Past meetings")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("lists a live match apart from the record when nothing has finished", () => {
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [
        {
          id: "live-1",
          title: "Tigers vs Kings",
          status: "live",
          scheduled_at: "2026-10-20T17:00:00Z",
          venue: null,
          tournament_snapshot: { name: "Autumn Cup" },
          winning_team_id: null,
          result_type: null,
          result_description: null,
          team1_id: "t1",
          team2_id: "t2",
          innings: [],
        },
      ],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(screen.getByText("Live and upcoming")).toBeInTheDocument();
    expect(screen.getByText("Royal Tigers")).toBeInTheDocument();
    expect(screen.getByText("Coastal Kings")).toBeInTheDocument();
    expect(screen.getByText(/Autumn Cup/)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/matches/live-1");
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByText("Past meetings")).not.toBeInTheDocument();
    expect(screen.getByText(/no completed matches/i)).toBeInTheDocument();
  });

  it("renders historical matches and win tally when records exist", () => {
    const mockMatches = [
      {
        id: "hist-1",
        title: "Tigers vs Kings - Final",
        status: "completed",
        scheduled_at: "2026-05-10T14:00:00Z",
        // Played before its day.
        actual_end_time: "2026-05-08T14:00:00Z",
        venue: "National Cricket Stadium",
        winning_team_id: "t1",
        result_type: "win",
        result_description: "Royal Tigers won by 15 runs",
        team1_id: "t1",
        team2_id: "t2",
        innings: [
          { team_id: "t1", total_runs: 175, total_wickets: 5, total_overs: 20 },
          { team_id: "t2", total_runs: 160, total_wickets: 8, total_overs: 20 },
        ],
      },
    ];

    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: mockMatches,
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(screen.getByText("Head-to-head record")).toBeInTheDocument();
    expect(screen.getByText("Royal Tigers won by 15 runs")).toBeInTheDocument();
    expect(screen.getByText(/^Fri 8 May.*National Cricket Stadium/)).toBeInTheDocument();
    expect(screen.getByText("Past meetings")).toBeInTheDocument();
    expect(screen.queryByText("Live and upcoming")).not.toBeInTheDocument();
    expect(screen.queryByText("This match")).not.toBeInTheDocument();
  });

  it("shows both innings of a Test, the side that batted first on top", () => {
    const inn = (n: number, team_id: string, runs: number, wickets: number, balls: number, more = {}) => ({
      id: `i${n}`, team_id, innings_number: n, total_runs: runs, total_wickets: wickets, total_balls: balls, total_overs: Math.floor(balls / 6), is_completed: true, ...more,
    });
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [
        {
          id: "test-1",
          title: "Test",
          status: "completed",
          scheduled_at: "2026-05-10T14:00:00Z",
          venue: null,
          innings_per_side: 2,
          winning_team_id: "t2",
          result_type: "win",
          result_description: "Coastal Kings won by 75 runs",
          team1_id: "t1",
          team2_id: "t2",
          innings: [inn(1, "t2", 245, 10, 480), inn(2, "t1", 312, 10, 600), inn(3, "t2", 290, 8, 500, { declared: true }), inn(4, "t1", 148, 10, 300)],
        },
      ],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(screen.getByRole("link")).toHaveAccessibleName(/Coastal Kings 245 & 290.*Royal Tigers 312 & 148/);
  });

  it("counts the finished match being viewed and marks it", () => {
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [
        {
          id: "m1",
          title: "Final",
          status: "completed",
          scheduled_at: "2026-05-10T14:00:00Z",
          venue: null,
          winning_team_id: "t1",
          result_type: "win",
          result_description: "Royal Tigers won by 15 runs",
          team1_id: "t1",
          team2_id: "t2",
          innings: [],
        },
      ],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(screen.getAllByText("1")).toHaveLength(2);
    expect(screen.getByText("This match")).toBeInTheDocument();
    expect(screen.getByText("Royal Tigers won by 15 runs")).toBeInTheDocument();
  });

  it("says who went through from a tie, which is no win", () => {
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [
        {
          id: "semi",
          title: "Semi-final 1",
          status: "completed",
          scheduled_at: "2026-05-10T14:00:00Z",
          venue: null,
          winning_team_id: null,
          result_type: "tie",
          result_description: "Match tied",
          through: { team_ids: ["t2"], cup: false },
          team1_id: "t1",
          team2_id: "t2",
          innings: [],
        },
      ],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(
      screen.getByText("Match tied. Coastal Kings go through"),
    ).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Royal Tigers 0 wins, Coastal Kings 0 wins, 1 tied or no result",
    );
  });

  it("names a side that has won the last meetings in a row", () => {
    const won = (id: string) => ({
      id,
      title: id,
      status: "completed",
      scheduled_at: "2026-05-10T14:00:00Z",
      venue: null,
      winning_team_id: "t2",
      result_type: "win",
      result_description: "Coastal Kings won",
      team1_id: "t1",
      team2_id: "t2",
      innings: [],
    });
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [won("a"), won("b")],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(
      screen.getByText("Coastal Kings have won the last 2 meetings."),
    ).toBeInTheDocument();
  });

  it("shows an upcoming meeting as a fixture", () => {
    vi.mocked(matchQueries.useHeadToHeadQuery).mockReturnValue({
      data: [
        {
          id: "up-1",
          title: "Rematch",
          status: "scheduled",
          scheduled_at: "2030-01-05T09:30:00Z",
          venue: "National Cricket Stadium",
          tournament_snapshot: null,
          winning_team_id: null,
          result_type: null,
          result_description: null,
          team1_id: "t2",
          team2_id: "t1",
          innings: [],
        },
      ],
      isLoading: false,
      error: null,
    } as never);

    render(<HeadToHead team1={team1} team2={team2} currentMatchId="m1" />);

    expect(screen.getByText("Live and upcoming")).toBeInTheDocument();
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByText("National Cricket Stadium")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/matches/up-1");
  });
});
