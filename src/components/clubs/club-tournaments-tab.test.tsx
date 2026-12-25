import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, beforeAll } from "vitest";
import { updateTournament } from "~/app/tournaments/actions";
import { ClubTournamentsTab } from "./club-tournaments-tab";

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

vi.mock("~/app/tournaments/actions", () => ({
  updateTournament: vi.fn(),
  deleteTournament: vi.fn(),
  registerTeamForTournament: vi.fn(),
  getRegistrableTeams: vi.fn(),
  createTournamentTeam: vi.fn(),
}));

describe("ClubTournamentsTab Component", () => {
  const dummyTournaments = [
    {
      id: "tourn-1",
      name: "Championship 2026",
      status: "ongoing",
      tournament_format: "league",
      match_format: "T20",
      venue: "Main Ground",
      season_id: "season-1",
    },
    {
      id: "tourn-2",
      name: "Winter Cup 2025",
      status: "completed",
      tournament_format: "knockout",
      match_format: "ODI",
      venue: "North Oval",
      season_id: "season-2",
    },
  ];

  const dummySeasons = [
    { id: "season-1", name: "2026 Summer", is_current: true },
    { id: "season-2", name: "2025 Winter", is_current: false },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders tournament list and season badges", () => {
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={dummyTournaments}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );

    expect(screen.getByText("Championship 2026")).toBeInTheDocument();
    expect(screen.getByText("Winter Cup 2025")).toBeInTheDocument();
    expect(screen.getByText("2026 Summer")).toBeInTheDocument();
    expect(screen.getByText("2025 Winter")).toBeInTheDocument();
  });

  it("filters tournaments by search query", () => {
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={dummyTournaments}
        seasons={dummySeasons}
        isAdmin={false}
      />,
    );

    const searchInput = screen.getByLabelText(/search tournaments/i);
    fireEvent.change(searchInput, { target: { value: "Winter" } });

    expect(screen.queryByText("Championship 2026")).not.toBeInTheDocument();
    expect(screen.getByText("Winter Cup 2025")).toBeInTheDocument();
  });

  it("says and filters what is on by its days, not by what was last set", () => {
    const inDays = (n: number) =>
      new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const cup = (name: string, from: number, to: number) => ({
      ...dummyTournaments[0]!,
      id: name,
      name,
      status: "upcoming",
      start_date: inDays(from),
      end_date: inDays(to),
    });
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={[cup("Now Cup", -3, 3), cup("Next Cup", 3, 9), cup("Last Cup", -9, -3)]}
        seasons={[]}
        isAdmin={false}
      />,
    );
    const card = (name: string) => screen.getByRole("link", { name: new RegExp(name) });
    expect(card("Now Cup")).toHaveTextContent("Ongoing");
    expect(card("Next Cup")).toHaveTextContent("Upcoming");
    expect(card("Last Cup")).toHaveTextContent("Ended");

    const only = (choice: string) => {
      fireEvent.click(screen.getByRole("combobox", { name: /status/i }));
      fireEvent.click(screen.getByRole("option", { name: choice }));
      return screen.getAllByRole("link").map((a) => a.textContent);
    };
    expect(only("Ongoing")).toEqual([expect.stringContaining("Now Cup")]);
    expect(only("Completed")).toEqual([expect.stringContaining("Last Cup")]);
  });

  it("renders host tournament button when admin", () => {
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={dummyTournaments}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );

    expect(screen.getByRole("link", { name: /new tournament/i })).toBeInTheDocument();
  });

  it("offers to add teams only while a tournament is not over", () => {
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={dummyTournaments}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Add teams to Championship 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add teams to Winter Cup 2025" }),
    ).not.toBeInTheDocument();
  });

  it("renders empty state when no tournaments exist", () => {
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={[]}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );

    expect(screen.getByText(/no tournaments yet/i)).toBeInTheDocument();
  });

  it("keeps the status and wickets of a tournament saved from Manage", async () => {
    vi.mocked(updateTournament).mockResolvedValueOnce({ success: true } as never);
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={[
          { ...dummyTournaments[0]!, overs_per_innings: 20, wickets_per_innings: 7 },
        ]}
        seasons={dummySeasons}
        isAdmin={true}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );
    fireEvent.change(screen.getByLabelText(/venue/i), {
      target: { value: "North Oval" },
    });
    fireEvent.submit(screen.getByTestId("tournament-manage-form"));

    await waitFor(() => expect(updateTournament).toHaveBeenCalled());
    const fd = vi.mocked(updateTournament).mock.calls[0]![1];
    expect(fd.get("venue")).toBe("North Oval");
    // Not sent, it stays as it is.
    expect(fd.has("status")).toBe(false);
    expect(fd.get("wickets_per_innings")).toBe("7");
  });

  it("places a tournament without a season by its start date", () => {
    render(
      <ClubTournamentsTab
        clubId="club-1"
        clubName="Metro CC"
        tournaments={[
          {
            ...dummyTournaments[0]!,
            id: "loose",
            name: "Loose Cup",
            season_id: null,
            start_date: "2026-05-02",
          },
          {
            ...dummyTournaments[0]!,
            id: "old",
            name: "Old Cup",
            season_id: null,
            start_date: "2020-05-02",
          },
        ]}
        seasons={[
          {
            id: "s26",
            name: "2026 Summer",
            is_current: true,
            start_date: "2026-04-01",
            end_date: "2026-09-30",
          },
        ]}
        isAdmin={false}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: /season/i }));
    fireEvent.click(screen.getByRole("option", { name: /^2026 Summer/ }));
    expect(screen.getByText("Loose Cup")).toBeInTheDocument();
    expect(screen.queryByText("Old Cup")).not.toBeInTheDocument();
  });
});
