import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { endMatchByPar, updateDlsTarget } from "~/app/matches/mutations";
import { getPendingCount } from "~/lib/offline-queue";

vi.mock("~/app/matches/mutations", () => ({
  updateDlsTarget: vi.fn(),
  endMatchByPar: vi.fn(),
}));
vi.mock("~/lib/offline-queue", () => ({ getPendingCount: vi.fn(() => 0) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { DlsCalculatorModal } from "./dls-calculator-modal";
import type { Match } from "~/lib/match-types";

describe("DlsCalculatorModal", () => {
  const baseMatch: Match = {
    id: "m-1",
    title: "Test Match",
    match_format: "T20",
    overs_per_innings: 20,
    status: "live",
    current_innings: 1,
    current_over: 5,
    current_ball: 2,
    team1_id: "t-1",
    team2_id: "t-2",
    team1: { id: "t-1", name: "Team 1" },
    team2: { id: "t-2", name: "Team 2" },
    innings: [
      {
        id: "inn-1",
        match_id: "m-1",
        team_id: "t-1",
        innings_number: 1,
        total_runs: 45,
        total_wickets: 1,
        total_balls: 32,
        total_overs: 5.2,
        extras_total: 2,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 2,
        extras_no_balls: 0,
        extras_penalties: 0,
        is_completed: false,
      },
    ],
  };

  it("renders trigger button when match is live and limited-overs", () => {
    render(<DlsCalculatorModal match={baseMatch} canEdit={true} />);
    expect(
      screen.getByRole("button", { name: /DLS calculator/i }),
    ).toBeInTheDocument();
  });

  it("returns null and does not render trigger when match is completed", () => {
    const completedMatch: Match = {
      ...baseMatch,
      status: "completed",
    };
    const { container } = render(
      <DlsCalculatorModal match={completedMatch} canEdit={true} />,
    );
    expect(container.firstChild).toBeNull();
    expect(
      screen.queryByRole("button", { name: /DLS calculator/i }),
    ).not.toBeInTheDocument();
  });

  it("returns null and does not render trigger when match is scheduled", () => {
    const scheduledMatch: Match = {
      ...baseMatch,
      status: "scheduled",
    };
    const { container } = render(
      <DlsCalculatorModal match={scheduledMatch} canEdit={true} />,
    );
    expect(container.firstChild).toBeNull();
    expect(
      screen.queryByRole("button", { name: /DLS calculator/i }),
    ).not.toBeInTheDocument();
  });

  it("returns null and does not render trigger when match is abandoned", () => {
    const abandonedMatch: Match = {
      ...baseMatch,
      status: "abandoned",
    };
    const { container } = render(
      <DlsCalculatorModal match={abandonedMatch} canEdit={true} />,
    );
    expect(container.firstChild).toBeNull();
  });

  // 160 in 20 overs; the chase is 30/1 after 5 overs when rain stops play.
  const chase: Match = {
    ...baseMatch,
    current_innings: 2,
    innings: [
      { ...baseMatch.innings![0]!, total_runs: 160, is_completed: true },
      {
        ...baseMatch.innings![0]!,
        id: "inn-2",
        team_id: "t-2",
        innings_number: 2,
        total_runs: 30,
        total_wickets: 1,
        total_balls: 30,
        total_overs: 5,
        target_runs: 161,
      },
    ],
  };

  it("sends the revised overs with the revised target", async () => {
    vi.mocked(updateDlsTarget).mockResolvedValue({
      success: true,
      error: null,
    });
    render(<DlsCalculatorModal match={chase} canEdit={true} />);
    fireEvent.click(screen.getByRole("button", { name: /DLS calculator/i }));
    fireEvent.change(screen.getByLabelText("Second innings overs"), {
      target: { value: "12" },
    });
    // 56.6% - (44.1% at 15 overs left, 1 down - 23.1% at 7 left) = 35.6%:
    // 160 x 35.6 / 56.6 = 100.6, so 101.
    fireEvent.click(
      screen.getByRole("button", { name: "Set target: 101 runs in 12 overs" }),
    );
    await waitFor(() =>
      expect(updateDlsTarget).toHaveBeenCalledWith("m-1", "inn-2", 101, 12),
    );
  });

  it("speaks of one over as one", () => {
    render(<DlsCalculatorModal match={chase} canEdit={true} />);
    fireEvent.click(screen.getByRole("button", { name: /DLS calculator/i }));
    fireEvent.change(screen.getByLabelText("Overs bowled"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Second innings overs"), {
      target: { value: "1" },
    });
    expect(screen.getByText("1 over")).toBeInTheDocument();
    expect(screen.getByText("runs in 1 over")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Set target: \d+ runs in 1 over$/ }),
    ).toBeInTheDocument();
  });

  it("counts the overs and wickets at the stoppage in the target", () => {
    render(<DlsCalculatorModal match={chase} canEdit={true} />);
    fireEvent.click(screen.getByRole("button", { name: /DLS calculator/i }));
    expect(screen.getByLabelText("Overs bowled")).toHaveValue(5);
    expect(screen.getByLabelText("Wickets down")).toHaveValue(1);
    fireEvent.change(screen.getByLabelText("Second innings overs"), {
      target: { value: "12" },
    });
    fireEvent.change(screen.getByLabelText("Wickets down"), {
      target: { value: "5" },
    });
    // 56.6% - (33.5% - 20.1%) = 43.2%: 160 x 43.2 / 56.6 = 122.1, so 123.
    expect(
      screen.getByRole("button", { name: "Set target: 123 runs in 12 overs" }),
    ).toBeInTheDocument();
    // Par if no more play: 160 x (56.6 - 33.5) / 56.6 = 65.3.
    expect(
      screen.getByText("Par score if play does not resume").parentElement
        ?.nextElementSibling,
    ).toHaveTextContent("65");
    // Before the chase starts: the 12 overs alone, 160 x 37.6 / 56.6 = 106.3.
    fireEvent.change(screen.getByLabelText("Overs bowled"), {
      target: { value: "0" },
    });
    expect(
      screen.getByRole("button", { name: "Set target: 107 runs in 12 overs" }),
    ).toBeInTheDocument();
  });

  it("says when the chase has been revised before", () => {
    render(
      <DlsCalculatorModal
        match={{
          ...chase,
          dls_revision: { innings_number: 2, target_runs: 130, overs: 16 },
        }}
        canEdit={true}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /DLS calculator/i }));
    expect(
      screen.getByText(/already has a revised target/),
    ).toBeInTheDocument();
    // The par of one stop is a wrong one for the second.
    expect(screen.queryByText(/Par score/)).toBeNull();
  });

  describe("when nobody plays on", () => {
    /** 160 in all 20 overs. */
    const full: Match = {
      ...chase,
      innings: [
        { ...chase.innings![0]!, total_balls: 120, total_wickets: 6 },
        chase.innings![1]!,
      ],
    };
    const onOpenChange = vi.fn();
    beforeEach(() => vi.clearAllMocks());
    const open = (match = full, canEdit = true) =>
      render(
        <DlsCalculatorModal
          match={match}
          canEdit={canEdit}
          open
          onOpenChange={onOpenChange}
        />,
      );
    const tap = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));

    it("says who has won, asks once, and ends the match by it", async () => {
      vi.mocked(endMatchByPar).mockResolvedValue({ data: null, error: null });
      open();
      // 12.5% of 56.6% used: 160 x 12.5 / 56.6 = 35.3.
      expect(screen.getByText("Team 1 win by 5 runs")).toBeInTheDocument();
      expect(
        screen.getByText("Team 2 had to be at 35 by now. They are at 30."),
      ).toBeInTheDocument();
      tap("End the match");
      expect(await screen.findByText("End it now?")).toBeInTheDocument();
      tap("Not now");
      await waitFor(() => expect(screen.queryByText("End it now?")).toBeNull());
      expect(endMatchByPar).not.toHaveBeenCalled();

      tap("End the match");
      tap("End it");
      await waitFor(() =>
        expect(endMatchByPar).toHaveBeenCalledWith("m-1", 35, {
          innings: 2,
          balls: 30,
          runs: 30,
          wickets: 1,
        }),
      );
      expect(toast.success).toHaveBeenCalledWith(
        "Match ended: Team 1 win by 5 runs",
      );
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("stays, and says why, when it was not ended", async () => {
      vi.mocked(endMatchByPar).mockResolvedValueOnce({
        data: null,
        error: "The score has changed since.",
      });
      open();
      tap("End the match");
      tap("End it");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("The score has changed since."),
      );
      // Its answer lost, the match may be over all the same.
      vi.mocked(endMatchByPar).mockRejectedValueOnce(new Error("fetch failed"));
      tap("End the match");
      tap("End it");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "No answer came. Look whether the match is over, and try again if not.",
        ),
      );
      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("waits for the balls this browser has not sent", async () => {
      vi.mocked(getPendingCount).mockReturnValueOnce(2);
      open();
      tap("End the match");
      tap("End it");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "The last balls are not sent yet. Try again when there is a signal.",
        ),
      );
      expect(endMatchByPar).not.toHaveBeenCalled();
    });

    it("goes by the score alone, and is for scorers", () => {
      const { unmount } = open();
      // Tried out with other numbers, the par is not this match's.
      fireEvent.change(screen.getByLabelText("Wickets down"), {
        target: { value: "5" },
      });
      expect(screen.queryByRole("button", { name: "End the match" })).toBeNull();
      expect(screen.queryByText("Team 1 win by 5 runs")).toBeNull();
      unmount();
      open(full, false);
      expect(screen.queryByRole("button", { name: "End the match" })).toBeNull();
    });
  });
});
