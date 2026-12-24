import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { LeaderboardView } from "./leaderboard-view";
import { buildLeaderboardData } from "~/lib/leaderboard";

vi.mock("sonner", () => ({ toast: vi.fn() }));

/** Radix tabs switch on pointer down, as a real click starts. */
function selectTab(tab: HTMLElement) {
  fireEvent.mouseDown(tab, { button: 0 });
}

describe("LeaderboardView Component", () => {
  it("renders empty state when no data exists", () => {
    const emptyData = buildLeaderboardData({ batting: [], bowling: [], fallOfWickets: [] });
    render(<LeaderboardView data={emptyData} />);

    expect(screen.getByText(/no leaderboard figures yet/i)).toBeInTheDocument();
  });

  const mockData = buildLeaderboardData({
    batting: [
      {
        match_id: "m1",
        user_id: "u1",
        runs_scored: 104,
        balls_faced: 52,
        fours: 8,
        sixes: 6,
        is_out: false,
        user: { full_name: "Virat Kohli" },
      },
      {
        match_id: "m1",
        user_id: "u2",
        runs_scored: 45,
        balls_faced: 30,
        fours: 4,
        sixes: 1,
        is_out: true,
        user: { full_name: "Rohit Sharma" },
      },
    ],
    bowling: [
      {
        match_id: "m1",
        user_id: "u3",
        overs_bowled: 4.0,
        balls_bowled: 24,
        runs_conceded: 18,
        wickets_taken: 5,
        maidens: 1,
        user: { full_name: "Jasprit Bumrah" },
      },
    ],
    fallOfWickets: [
      {
        match_id: "m1",
        fielder_id: "u4",
        dismissal_type: "caught",
        fielder: { full_name: "Ravindra Jadeja" },
      },
      {
        match_id: "m1",
        fielder_id: "u5",
        dismissal_type: "stumped",
        fielder: { full_name: "MS Dhoni" },
      },
    ],
  });

  it("renders overview tab with highlight cards and top performers", () => {
    render(<LeaderboardView data={mockData} title="Tournament Leaderboard" />);

    expect(screen.getByText("Tournament Leaderboard")).toBeInTheDocument();
    // Titles say what they count, all at one size (T9).
    for (const title of ["Most runs", "Most wickets", "Most valuable player"]) {
      expect(screen.getByRole("heading", { level: 3, name: title })).toBeInTheDocument();
    }
    expect(screen.queryByText("Orange cap")).not.toBeInTheDocument();

    // Check top run scorer in highlight card
    expect(screen.getAllByText("Virat Kohli").length).toBeGreaterThan(0);
    // Check top bowler in highlight card
    expect(screen.getAllByText("Jasprit Bumrah").length).toBeGreaterThan(0);
  });

  it("moves between tabs with the arrow keys, each with its tab panel", async () => {
    const user = userEvent.setup();
    render(<LeaderboardView data={mockData} />);
    await user.click(screen.getByRole("tab", { name: /overview/i }));
    await user.keyboard("{ArrowRight}");
    const batting = screen.getByRole("tab", { name: /batting/i });
    expect(batting).toHaveFocus();
    expect(batting).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      batting.id,
    );
  });

  it("allows switching to Batting tab and shows detailed metrics", () => {
    render(<LeaderboardView data={mockData} />);

    const battingTabTrigger = screen.getByRole("tab", { name: /batting/i });
    selectTab(battingTabTrigger);

    // Verify batting table headers
    // A club page shows it too: "Runs", never "Tournament runs".
    expect(screen.getAllByText("Runs").length).toBeGreaterThan(0);
    expect(screen.queryByText(/tournament runs/i)).toBeNull();
    // Each name opens the player's page.
    const links = screen.getAllByRole("link", { name: "Virat Kohli" });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("u1"));
    expect(screen.getByText("HS")).toBeInTheDocument();
    expect(screen.getByText("Avg")).toBeInTheDocument();
    expect(screen.getByText("SR")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("50")).toBeInTheDocument();

    // Verify player stats in table
    expect(screen.getAllByText("104*").length).toBeGreaterThan(0);
  });

  it("allows switching to Bowling tab and shows detailed metrics", () => {
    render(<LeaderboardView data={mockData} />);

    const bowlingTabTrigger = screen.getByRole("tab", { name: /bowling/i });
    selectTab(bowlingTabTrigger);

    // Verify bowling table headers
    expect(screen.getByText("Wkts")).toBeInTheDocument();
    expect(screen.getByText("BBI")).toBeInTheDocument();
    expect(screen.getByText("Econ")).toBeInTheDocument();
    expect(screen.getAllByText("5/18").length).toBeGreaterThan(0);
  });

  it("allows switching to Fielding tab and shows catches and stumpings", () => {
    render(<LeaderboardView data={mockData} />);

    const fieldingTabTrigger = screen.getByRole("tab", { name: /fielding/i });
    selectTab(fieldingTabTrigger);

    expect(screen.getAllByText("Ravindra Jadeja").length).toBeGreaterThan(0);
    expect(screen.getAllByText("MS Dhoni").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Catches (Ct)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Stumpings (St)").length).toBeGreaterThan(0);
  });

  it("allows switching to MVP tab and shows impact points", () => {
    render(<LeaderboardView data={mockData} />);

    const mvpTabTrigger = screen.getByRole("tab", { name: /mvp/i });
    selectTab(mvpTabTrigger);

    expect(screen.getByText("Total points")).toBeInTheDocument();
    expect(screen.getByText("Bat pts")).toBeInTheDocument();
    expect(screen.getByText("Bowl pts")).toBeInTheDocument();
    expect(screen.getByText("Field pts")).toBeInTheDocument();
  });

  it("filters player list by search query", () => {
    render(<LeaderboardView data={mockData} />);

    const battingTabTrigger = screen.getByRole("tab", { name: /batting/i });
    selectTab(battingTabTrigger);

    const searchInput = screen.getByPlaceholderText(/search player name/i);
    fireEvent.change(searchInput, { target: { value: "Kohli" } });

    expect(screen.getAllByText("Virat Kohli").length).toBeGreaterThan(0);
    expect(screen.queryByText("Rohit Sharma")).not.toBeInTheDocument();
  });

  it("updates spotlight banner and details when changing sort metrics", () => {
    render(<LeaderboardView data={mockData} />);

    const battingTabTrigger = screen.getByRole("tab", { name: /batting/i });
    selectTab(battingTabTrigger);

    // Default is Most Runs
    expect(screen.getByText(/Batting Leaderboard • Most Runs/i)).toBeInTheDocument();

    // Click Highest Score
    const hsButton = screen.getByRole("button", { name: /highest score/i });
    fireEvent.click(hsButton);

    expect(screen.getByText(/Batting Leaderboard • Highest Score/i)).toBeInTheDocument();
    expect(screen.getByText(/Ranked by Highest Individual Score/i)).toBeInTheDocument();

    // Click Batting Avg
    const avgButton = screen.getByRole("button", { name: /batting avg/i });
    fireEvent.click(avgButton);

    expect(screen.getByText(/Batting Leaderboard • Batting Avg/i)).toBeInTheDocument();
    expect(screen.getByText(/Ranked by Batting Average/i)).toBeInTheDocument();
  });

  it("shows focused knock view for Highest Score and allows toggling to all columns", () => {
    render(<LeaderboardView data={mockData} />);

    const battingTabTrigger = screen.getByRole("tab", { name: /batting/i });
    selectTab(battingTabTrigger);

    // Switch to Highest Score
    const hsButton = screen.getByRole("button", { name: /highest score/i });
    fireEvent.click(hsButton);

    // Verify focused knock table headers / elements
    expect(screen.getByRole("columnheader", { name: /high score \(hs\)/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /balls \(knock\)/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /sr \(knock\)/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /knock 4s/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /knock 6s/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /total runs/i })).toBeInTheDocument();

    // Toggle to All Columns view
    const allColsButton = screen.getByRole("button", { name: /all columns/i });
    fireEvent.click(allColsButton);

    // Should now show standard columns
    expect(screen.getByRole("columnheader", { name: /^runs$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^hs$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^avg$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^sr$/i })).toBeInTheDocument();
  });

  it("shows focused spell view for Best Bowling and allows toggling", () => {
    render(<LeaderboardView data={mockData} />);

    const bowlingTabTrigger = screen.getByRole("tab", { name: /bowling/i });
    selectTab(bowlingTabTrigger);

    // Switch to Best Bowling
    const bbiButton = screen.getByRole("button", { name: /best bowling/i });
    fireEvent.click(bbiButton);

    // Verify focused spell table column headers
    expect(screen.getByRole("columnheader", { name: /best figures \(bbi\)/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /overs in spell/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /spell economy/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /total wickets/i })).toBeInTheDocument();

    // Toggle to All Columns view
    const allColsButton = screen.getByRole("button", { name: /all columns/i });
    fireEvent.click(allColsButton);

    // Should now show standard bowling columns
    expect(screen.getByRole("columnheader", { name: /^wkts$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^bbi$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^econ$/i })).toBeInTheDocument();
  });

  describe("downloads", () => {
    const downloads = (tab: string) => ({
      csv: `/files/${tab}.csv`,
      pdf: `/files/${tab}.pdf`,
    });

    it("offers CSV and PDF on the batting, bowling, fielding and MVP tabs", () => {
      render(
        <LeaderboardView
          data={mockData}
          downloads={downloads as never}
        />,
      );
      for (const [tab, label] of [
        ["batting", "Batting"],
        ["bowling", "Bowling"],
        ["fielding", "Fielding"],
        ["mvp", "Points"],
      ] as const) {
        selectTab(screen.getByRole("tab", { name: new RegExp(tab === "mvp" ? "mvp" : tab, "i") }));
        const csv = screen.getByRole("link", { name: `${label} CSV` });
        expect(csv).toHaveAttribute("href", `/files/${tab}.csv`);
        expect(csv).toHaveAttribute("download");
        const pdf = screen.getByRole("link", { name: `${label} PDF` });
        expect(pdf).toHaveAttribute("href", `/files/${tab}.pdf`);
        expect(pdf).toHaveAttribute("download");
        expect(pdf).not.toHaveAttribute("target");
      }
    });

    it("says at the tap that a PDF is being made, and nothing for a spreadsheet, which is there at once", () => {
      render(<LeaderboardView data={mockData} downloads={downloads as never} />);
      selectTab(screen.getByRole("tab", { name: /batting/i }));
      fireEvent.click(screen.getByRole("link", { name: "Batting CSV" }));
      expect(toast).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("link", { name: "Batting PDF" }));
      expect(toast).toHaveBeenCalledWith("Making the PDF", expect.anything());
    });

    it("shows none when the page gives no download links", () => {
      render(<LeaderboardView data={mockData} />);
      selectTab(screen.getByRole("tab", { name: /batting/i }));
      expect(screen.queryByRole("link", { name: /csv/i })).toBeNull();
    });
  });
});
