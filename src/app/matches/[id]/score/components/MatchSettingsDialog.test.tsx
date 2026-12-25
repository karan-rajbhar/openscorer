import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MatchSettingsDialog } from "./MatchSettingsDialog";
import type { Match } from "~/lib/match-types";

describe("MatchSettingsDialog (Mid-Game Rules & Format Adjustment)", () => {
  const dummyMatch: Match = {
    id: "m-123",
    title: "Championship Final",
    match_format: "T20",
    overs_per_innings: 20,
    status: "live",
    current_innings: 2,
    current_over: 5,
    current_ball: 2,
    wickets_per_innings: 10,
    last_man_stands: false,
    golden_ball: false,
    team1_id: "t1",
    team2_id: "t2",
    team1: { id: "t1", name: "Hawks" },
    team2: { id: "t2", name: "Eagles" },
    innings: [
      {
        id: "inn-1",
        match_id: "m-123",
        innings_number: 1,
        team_id: "t1",
        total_runs: 160,
        total_wickets: 7,
        total_balls: 120,
        total_overs: 20,
        is_completed: true,
        extras_total: 10,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 5,
        extras_no_balls: 5,
        extras_penalties: 0,
      },
      {
        id: "inn-2",
        match_id: "m-123",
        innings_number: 2,
        team_id: "t2",
        total_runs: 45,
        total_wickets: 1,
        total_balls: 32,
        total_overs: 5,
        is_completed: false,
        target_runs: 161,
        extras_total: 4,
        extras_byes: 0,
        extras_leg_byes: 0,
        extras_wides: 2,
        extras_no_balls: 2,
        extras_penalties: 0,
      },
    ],
  };

  it("renders mid-game format, overs, target, and special rules controls", () => {
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={vi.fn()}
        isProcessing={false}
      />,
    );

    // One name, as the menu item, and no jargon (S9).
    expect(screen.getByText("Match settings")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/stumps-grade|MCC|dragged/i);
    expect(screen.getByLabelText(/match format/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/overs per innings/i)).toHaveValue(20);
    expect(screen.getByLabelText(/target runs/i)).toHaveValue(161);
    expect(screen.getByLabelText(/wickets per innings/i)).toHaveValue(10);
    expect(screen.getByLabelText(/last batter bats on alone/i)).not.toBeChecked();
    expect(screen.getByLabelText(/golden ball/i)).not.toBeChecked();
  });

  it("allows changing overs per innings mid-game (e.g. rain-shortened match)", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );

    // Click 15 Overs quick preset button
    const preset15 = screen.getByRole("button", { name: "15" });
    fireEvent.click(preset15);
    expect(screen.getByLabelText(/overs per innings/i)).toHaveValue(15);

    // Save changes
    const saveButton = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        oversPerInnings: 15,
      }),
    );
  });

  it("allows revising target runs and toggling special rules mid-game", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );

    // Change target runs to 135 (e.g. DLS target)
    const targetInput = screen.getByLabelText(/target runs/i);
    fireEvent.change(targetInput, { target: { value: "135" } });

    // Toggle Last Man Stands
    const lmsCheckbox = screen.getByLabelText(/last batter bats on alone/i);
    fireEvent.click(lmsCheckbox);

    // Toggle Golden Ball
    const gbCheckbox = screen.getByLabelText(/golden ball/i);
    fireEvent.click(gbCheckbox);

    const saveButton = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        targetRuns: 135,
        lastManStands: true,
        goldenBall: true,
      }),
    );
  });

  it("sends the target only when it was edited", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );
    fireEvent.click(screen.getByLabelText(/golden ball/i));
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("targetRuns");
  });

  it("shows the current chase's target, a super over's included", () => {
    const onSave = vi.fn();
    const inn = dummyMatch.innings![1]!;
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={{
          ...dummyMatch,
          current_innings: 4,
          innings: [
            ...dummyMatch.innings!,
            { ...inn, id: "inn-3", innings_number: 3, target_runs: null },
            { ...inn, id: "inn-4", innings_number: 4, target_runs: 11 },
          ],
        }}
        onSave={onSave}
        isProcessing={false}
      />,
    );
    expect(screen.getByLabelText(/target runs/i)).toHaveValue(11);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("targetRuns");
  });

  it("saves a match with up to 15 wickets, as the match wizard allows", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={{ ...dummyMatch, wickets_per_innings: 12 }}
        onSave={onSave}
        isProcessing={false}
      />,
    );
    const wickets = screen.getByLabelText(/wickets per innings/i);
    expect(wickets).toHaveValue(12);
    expect(wickets).toBeValid();
    fireEvent.change(wickets, { target: { value: "15" } });
    expect(wickets).toBeValid();
    fireEvent.change(wickets, { target: { value: "16" } });
    expect(wickets).toBeInvalid();
  });

  it("has no target to set before a chase", () => {
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={{ ...dummyMatch, current_innings: 1 }}
        onSave={vi.fn()}
        isProcessing={false}
      />,
    );
    expect(screen.queryByLabelText(/target runs/i)).not.toBeInTheDocument();
  });

  it("allows setting custom balls per over and max balls per over with extras", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );

    // Change balls per over input to 5
    const bpoInput = screen.getByLabelText(/^balls per over$/i);
    fireEvent.change(bpoInput, { target: { value: "5" } });

    const saveButton = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        ballsPerOver: 5,
      }),
    );
  });

  it("allows configuring custom local extras crediting to batsman", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );

    // Checkboxes for extras
    const wideBallCheckbox = screen.getByRole("checkbox", {
      name: /count wides as balls faced/i,
    });
    const wideRunsCheckbox = screen.getByRole("checkbox", {
      name: /give wide runs to the batter/i,
    });
    const nbExtrasCheckbox = screen.getByRole("checkbox", {
      name: /give no-ball runs to the batter/i,
    });

    fireEvent.click(wideBallCheckbox);
    fireEvent.click(wideRunsCheckbox);
    fireEvent.click(nbExtrasCheckbox);

    const saveButton = screen.getByRole("button", { name: /save changes/i });
    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        wideCountsAsBallFaced: true,
        wideRunsToBatsman: true,
        noballExtrasToBatsman: true,
      }),
    );
  });

  it("counts no-balls as balls faced unless switched off, and saves the choice", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );
    const box = screen.getByRole("checkbox", {
      name: /count no-balls as balls faced/i,
    });
    expect(box).toBeChecked();
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ noBallCountsAsBallFaced: false }),
    );
  });

  it("plays free hits unless the match switched them off, and saves the choice", () => {
    const onSave = vi.fn();
    const { unmount } = render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );
    const freeHit = screen.getByRole("checkbox", {
      name: /free hit after a no-ball/i,
    });
    // A match from before the setting: free hits on, as they were.
    expect(freeHit).toBeChecked();
    fireEvent.click(freeHit);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ freeHit: false }),
    );
    unmount();

    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={{ ...dummyMatch, free_hit: false }}
        onSave={vi.fn()}
        isProcessing={false}
      />,
    );
    expect(
      screen.getByRole("checkbox", { name: /free hit after a no-ball/i }),
    ).not.toBeChecked();
  });

  it("triggers onOpenAbandon when abandon match button in danger zone is clicked", () => {
    const onOpenAbandon = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={vi.fn()}
        onOpenAbandon={onOpenAbandon}
        isProcessing={false}
      />,
    );

    const abandonButton = screen.getByRole("button", { name: /^abandon$/i });
    fireEvent.click(abandonButton);

    expect(onOpenAbandon).toHaveBeenCalled();
  });

  it("asks a club match whose stats count, and saves one team for an outside opponent", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={{
          ...dummyMatch,
          club_id: "c1",
          club: { id: "c1", name: "Riverside CC" },
        }}
        onSave={onSave}
        isProcessing={false}
      />,
    );

    const group = screen.getByRole("group", {
      name: /whose stats count for riverside cc/i,
    });
    expect(group).toBeInTheDocument();
    // Older club matches count both teams.
    expect(screen.getByRole("radio", { name: /both teams/i })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: /only hawks/i }));
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ clubSide: "team1" }),
    );
  });

  it("does not ask a match without a club", () => {
    const onSave = vi.fn();
    render(
      <MatchSettingsDialog
        open={true}
        onOpenChange={vi.fn()}
        match={dummyMatch}
        onSave={onSave}
        isProcessing={false}
      />,
    );

    expect(screen.queryByText(/whose stats count/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("clubSide");
  });
});
