import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, beforeAll } from "vitest";
import { ClubMatchesTab } from "./club-matches-tab";

// Match cards follow live_state (server-only queries); not what these test.
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useLiveListMatch: <T,>(m: T) => m,
}));

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
  window.HTMLElement.prototype.setPointerCapture = vi.fn();
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

describe("ClubMatchesTab Component", () => {
  const dummyMatches = [
    {
      id: "match-1",
      status: "live",
      venue: "Center Stadium",
      season_id: "season-1",
      team1: { id: "t-1", name: "Metro Hawks" },
      team2: { id: "t-2", name: "Metro Eagles" },
      innings: [
        {
          id: "inn-1",
          team_id: "t-1",
          innings_number: 1,
          total_runs: 165,
          total_wickets: 4,
          total_balls: 120,
          total_overs: 20,
        },
      ],
    },
    {
      id: "match-2",
      status: "completed",
      venue: "West Ground",
      season_id: "season-2",
      result_description: "Metro Hawks won by 25 runs",
      team1: { id: "t-1", name: "Metro Hawks" },
      team2: { id: "t-3", name: "City Lions" },
      innings: [],
    },
  ];

  const dummySeasons = [
    { id: "season-1", name: "2026 Season", is_current: true },
    { id: "season-2", name: "2025 Season", is_current: false },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders matches with teams and live indicators", () => {
    render(
      <ClubMatchesTab
        clubId="club-1"
        matches={dummyMatches}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );

    expect(screen.getAllByText("Metro Hawks").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Metro Eagles")).toBeInTheDocument();
    expect(screen.getByText("City Lions")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    // A finished match's chip reads "Result".
    expect(screen.getByText("Result")).toBeInTheDocument();
  });

  it("has a result given ahead of its day in its place by the day it was given", () => {
    const [, played] = dummyMatches;
    const on = (id: string, scheduled_at: string, more = {}) => ({ ...played!, id, scheduled_at, ...more });
    render(
      <ClubMatchesTab
        clubId="club-1"
        matches={[
          on("awarded", "2026-12-28T04:30:00.000Z", { status: "abandoned", winning_team_id: "t-1", actual_end_time: "2026-12-21T04:30:00.000Z" }),
          on("sat", "2026-12-26T04:30:00.000Z", { status: "scheduled" }),
          on("tue", "2026-12-22T04:30:00.000Z"),
          on("sun", "2026-12-20T04:30:00.000Z"),
        ]}
        seasons={dummySeasons}
        isAdmin={false}
      />,
    );
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/matches/sat", "/matches/tue", "/matches/awarded", "/matches/sun"]);
  });

  it("filters matches by search query", () => {
    render(
      <ClubMatchesTab
        clubId="club-1"
        matches={dummyMatches}
        seasons={dummySeasons}
        isAdmin={false}
      />,
    );

    const searchInput = screen.getByLabelText(/search matches/i);
    fireEvent.change(searchInput, { target: { value: "City Lions" } });

    expect(screen.getByText("City Lions")).toBeInTheDocument();
    expect(screen.queryByText("Metro Eagles")).not.toBeInTheDocument();
  });

  it("shows empty state when no matches exist", () => {
    render(
      <ClubMatchesTab
        clubId="club-1"
        matches={[]}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );

    expect(screen.getByText(/no matches yet/i)).toBeInTheDocument();
  });

  it("adds up: every match is in a season or under No season, and an abandoned one is a result", () => {
    const match = (id: string, status: string, scheduled_at: string) => ({
      id,
      status,
      scheduled_at,
      season_id: null,
      team1: { id: "t-1", name: `Home ${id}` },
      team2: { id: "t-2", name: `Away ${id}` },
      innings: [],
    });
    render(
      <ClubMatchesTab
        clubId="club-1"
        matches={[
          match("one", "completed", "2026-05-02T09:00:00Z"),
          match("two", "abandoned", "2026-05-09T09:00:00Z"),
          match("three", "completed", "2024-01-09T09:00:00Z"),
        ]}
        seasons={[
          {
            id: "s26",
            name: "2026",
            is_current: true,
            start_date: "2026-04-01",
            end_date: "2026-12-31",
          },
        ]}
        isAdmin={false}
      />,
    );
    const choose = (filter: RegExp, option: RegExp) => {
      fireEvent.click(screen.getByRole("combobox", { name: filter }));
      fireEvent.click(screen.getByRole("option", { name: option }));
    };
    const shown = () =>
      ["one", "two", "three"].filter((id) => screen.queryByText(`Home ${id}`));

    choose(/season/i, /^2026/);
    expect(shown()).toEqual(["one", "two"]);
    choose(/status/i, /^Results$/);
    expect(shown()).toEqual(["one", "two"]);
    choose(/season/i, /^No season$/);
    expect(shown()).toEqual(["three"]);
  });
});
