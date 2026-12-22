import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fielderIdOf, WicketDialog } from "./WicketDialog";

describe("WicketDialog", () => {
  const mockFielders = [
    { user_id: "u-1", user: { full_name: "Ravindra Jadeja" } },
    { user_id: "u-2", user: { full_name: "KL Rahul" } },
  ];

  it("renders WicketDialog with rapid dismissal chips", () => {
    render(
      <WicketDialog
        open={true}
        onOpenChange={vi.fn()}
        dismissalType="bowled"
        onDismissalTypeChange={vi.fn()}
        fielderId=""
        onFielderChange={vi.fn()}
        bowlingTeamPlayers={mockFielders}
        strikerId="s-1"
        nonStrikerId="ns-1"
        strikerName="Virat Kohli"
        nonStrikerName="Rohit Sharma"
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );

    expect(screen.getByRole("heading", { name: "Record wicket" })).toBeInTheDocument();
    expect(screen.getByText("How was the batter out?")).toBeInTheDocument();

    // Check rapid chips
    const bowledChip = screen.getByRole("button", { name: "Bowled" });
    const caughtChip = screen.getByRole("button", { name: "Caught" });
    expect(bowledChip).toBeInTheDocument();
    expect(caughtChip).toBeInTheDocument();
  });

  it("triggers onDismissalTypeChange when a rapid chip is tapped", () => {
    const handleDismissalChange = vi.fn();
    render(
      <WicketDialog
        open={true}
        onOpenChange={vi.fn()}
        dismissalType="bowled"
        onDismissalTypeChange={handleDismissalChange}
        fielderId=""
        onFielderChange={vi.fn()}
        bowlingTeamPlayers={mockFielders}
        strikerId="s-1"
        nonStrikerId="ns-1"
        strikerName="Virat Kohli"
        nonStrikerName="Rohit Sharma"
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );

    const caughtChip = screen.getByRole("button", { name: "Caught" });
    fireEvent.click(caughtChip);
    expect(handleDismissalChange).toHaveBeenCalledWith("caught");
  });

  it("filters dismissals on a no-ball", () => {
    render(
      <WicketDialog
        open={true}
        onOpenChange={vi.fn()}
        dismissalType="run_out"
        onDismissalTypeChange={vi.fn()}
        fielderId=""
        onFielderChange={vi.fn()}
        bowlingTeamPlayers={mockFielders}
        strikerId="s-1"
        nonStrikerId="ns-1"
        extraType="no_ball"
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );

    expect(screen.getByText(/No ball: the batter can be out only run out/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bowled" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run out" })).toBeInTheDocument();
  });

  it("picks a fielder from the list A to Z, the marked keeper not moved up for a stumping", () => {
    const onFielderChange = vi.fn();
    render(
      <WicketDialog
        open={true}
        onOpenChange={vi.fn()}
        dismissalType="stumped"
        onDismissalTypeChange={vi.fn()}
        fielderId=""
        onFielderChange={onFielderChange}
        bowlingTeamPlayers={[
          ...mockFielders,
          {
            user_id: "u-3",
            role_in_team: "wicket_keeper",
            user: { full_name: "MS Dhoni" },
          },
        ]}
        strikerId="s-1"
        nonStrikerId="ns-1"
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );
    const fielders = screen.getAllByRole("radio", { name: /Jadeja|Rahul|Dhoni/ });
    // "(wk)" is a standing squad role; today's keeper may be someone else.
    expect(fielders.map((f) => f.getAttribute("aria-label") ?? f.textContent)).toEqual([
      expect.stringContaining("KL Rahul"),
      expect.stringContaining("MS Dhoni"),
      expect.stringContaining("Ravindra Jadeja"),
    ]);
    expect(fielders[1]).toHaveAccessibleName("MS Dhoni (wk)");
    fireEvent.click(screen.getByRole("radio", { name: /Jadeja/ }));
    expect(onFielderChange).toHaveBeenCalledWith("u-1");
  });

  it("only lets a run out take the non-striker", () => {
    const onDismissed = vi.fn();
    const props = {
      open: true,
      onOpenChange: vi.fn(),
      onDismissalTypeChange: vi.fn(),
      fielderId: "",
      onFielderChange: vi.fn(),
      bowlingTeamPlayers: mockFielders,
      strikerId: "s-1",
      nonStrikerId: "ns-1",
      strikerName: "Virat Kohli",
      nonStrikerName: "Rohit Sharma",
      dismissedPlayerId: "s-1",
      onDismissedPlayerChange: onDismissed,
      onConfirm: vi.fn(),
      isProcessing: false,
    };
    const { rerender } = render(<WicketDialog {...props} dismissalType="bowled" />);
    expect(screen.getByRole("radio", { name: /Rohit Sharma/ })).toBeDisabled();

    rerender(<WicketDialog {...props} dismissalType="run_out" />);
    fireEvent.click(screen.getByRole("radio", { name: /Rohit Sharma/ }));
    expect(onDismissed).toHaveBeenCalledWith("ns-1");
  });

  it("adds a substitute fielder inline", async () => {
    const onCreateFielder = vi.fn().mockResolvedValue("u-sub");
    const onFielderChange = vi.fn();
    render(
      <WicketDialog
        open={true}
        onOpenChange={vi.fn()}
        dismissalType="caught"
        onDismissalTypeChange={vi.fn()}
        fielderId=""
        onFielderChange={onFielderChange}
        bowlingTeamPlayers={mockFielders}
        bowlingTeamName="India"
        onCreateFielder={onCreateFielder}
        strikerId="s-1"
        nonStrikerId="ns-1"
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Sub Fielder" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Add .Sub Fielder. as a new player to India/ }),
    );
    await waitFor(() => expect(onFielderChange).toHaveBeenCalledWith("u-sub"));
  });

  it("offers a retirement apart from dismissals, for either batter, never on an extra", () => {
    const props = {
      open: true,
      onOpenChange: vi.fn(),
      onDismissalTypeChange: vi.fn(),
      fielderId: "",
      onFielderChange: vi.fn(),
      bowlingTeamPlayers: mockFielders,
      strikerId: "s-1",
      nonStrikerId: "ns-1",
      strikerName: "Virat Kohli",
      nonStrikerName: "Rohit Sharma",
      onDismissedPlayerChange: vi.fn(),
      onConfirm: vi.fn(),
      isProcessing: false,
    };
    const { rerender } = render(
      <WicketDialog {...props} dismissalType="retired_hurt" dismissedPlayerId="ns-1" />,
    );
    expect(
      screen.getByRole("group", { name: "Or a retirement (not a ball)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(/not out/i);
    // Either batter can retire; the button says who.
    expect(screen.getByRole("radio", { name: /Rohit Sharma/ })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Retire hurt: Rohit Sharma" }),
    ).toBeInTheDocument();

    // Back to a dismissal only the striker can take: the striker is picked.
    fireEvent.click(screen.getByRole("button", { name: "Bowled" }));
    expect(props.onDismissalTypeChange).toHaveBeenCalledWith("bowled");
    expect(props.onDismissedPlayerChange).toHaveBeenCalledWith("s-1");

    // A wicket on a no-ball: no retirement offered.
    rerender(
      <WicketDialog {...props} dismissalType="run_out" extraType="no_ball" />,
    );
    expect(screen.queryByRole("button", { name: "Retired hurt" })).toBeNull();
  });

  describe("asks rather than assumes", () => {
    const base = {
      open: true,
      onOpenChange: vi.fn(),
      onDismissalTypeChange: vi.fn(),
      fielderId: "",
      onFielderChange: vi.fn(),
      bowlingTeamPlayers: mockFielders,
      strikerId: "s-1",
      nonStrikerId: "ns-1",
      strikerName: "Virat Kohli",
      nonStrikerName: "Rohit Sharma",
      onDismissedPlayerChange: vi.fn(),
      onConfirm: vi.fn(),
      isProcessing: false,
    };

    it("preselects no dismissal and says what is missing", () => {
      const { rerender } = render(<WicketDialog {...base} dismissalType="" />);
      const confirm = screen.getByRole("button", { name: "Confirm wicket" });
      expect(confirm).toBeDisabled();
      expect(confirm).toHaveAccessibleDescription(
        "Choose how the batter was out",
      );
      for (const name of ["Bowled", "Caught", "LBW"]) {
        expect(screen.getByRole("button", { name })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      }
      // Caught needs the catcher before it can be confirmed.
      rerender(<WicketDialog {...base} dismissalType="caught" />);
      expect(
        screen.getByRole("button", { name: "Confirm wicket" }),
      ).toHaveAccessibleDescription("Choose the catcher");
      rerender(<WicketDialog {...base} dismissalType="caught" fielderId="u-1" />);
      // Complete: the button says what it records.
      expect(
        screen.getByRole("button", { name: /^Confirm: .+ c / }),
      ).toBeEnabled();
    });

    it("takes a catch nobody saw: no guess, no made-up player", () => {
      const onFielderChange = vi.fn();
      const { rerender } = render(
        <WicketDialog
          {...base}
          dismissalType="caught"
          onFielderChange={onFielderChange}
        />,
      );
      fireEvent.click(screen.getByRole("radio", { name: "Not sure who" }));
      const picked = onFielderChange.mock.calls[0]![0] as string;
      rerender(
        <WicketDialog {...base} dismissalType="caught" fielderId={picked} />,
      );
      // Recorded with no fielder, and the button says so.
      expect(fielderIdOf(picked)).toBeNull();
      const confirm = screen.getByRole("button", { name: /^Confirm: .+ caught/ });
      expect(confirm).toBeEnabled();
      expect(confirm).not.toHaveTextContent("Not sure who");
    });

    it("drops a dismissal the armed extra rules out instead of picking one", () => {
      const onDismissalTypeChange = vi.fn();
      render(
        <WicketDialog
          {...base}
          onDismissalTypeChange={onDismissalTypeChange}
          dismissalType="bowled"
          extraType="wide"
        />,
      );
      expect(onDismissalTypeChange).toHaveBeenCalledWith("");
      expect(screen.getByRole("note")).toHaveTextContent(
        "Wide: the batter cannot be out bowled, caught or LBW.",
      );
    });

    it("lets either batter be out obstructing the field", () => {
      render(
        <WicketDialog
          {...base}
          dismissalType="obstructing"
          dismissedPlayerId="ns-1"
        />,
      );
      expect(screen.getByRole("radio", { name: /Rohit Sharma/ })).toBeEnabled();
      expect(screen.getByRole("radio", { name: /Rohit Sharma/ })).toHaveAttribute(
        "aria-checked",
        "true",
      );
    });

    it("asks what a run out's runs were, on a no-ball too, but not on a wide", () => {
      const onRunsKindChange = vi.fn();
      const props = {
        ...base,
        dismissalType: "run_out",
        fielderId: "u-1",
        runsCompleted: 2,
        onRunsCompletedChange: vi.fn(),
        runsKind: "bat" as const,
        onRunsKindChange,
      };
      const { rerender } = render(<WicketDialog {...props} />);
      const group = screen.getByRole("radiogroup", { name: "The runs were" });
      expect(group).toBeInTheDocument();
      // No warning about wides when nothing (or a bye) was armed.
      expect(screen.queryByText(/Wide:/)).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: "Byes" }));
      expect(onRunsKindChange).toHaveBeenCalledWith("bye");

      rerender(<WicketDialog {...props} extraType="no_ball" />);
      expect(
        screen.getByRole("radiogroup", { name: "The runs were" }),
      ).toBeInTheDocument();

      rerender(<WicketDialog {...props} extraType="wide" />);
      expect(
        screen.queryByRole("radiogroup", { name: "The runs were" }),
      ).toBeNull();
    });
  });

  describe("a fielder's name typed", () => {
    const caught = (over: Partial<React.ComponentProps<typeof WicketDialog>>) => (
      <WicketDialog
        open={true}
        onOpenChange={vi.fn()}
        dismissalType="caught"
        onDismissalTypeChange={vi.fn()}
        fielderId=""
        onFielderChange={vi.fn()}
        bowlingTeamPlayers={mockFielders}
        bowlingTeamName="Chennai"
        strikerId="s-1"
        nonStrikerId="ns-1"
        strikerName="Virat Kohli"
        nonStrikerName="Rohit Sharma"
        onCreateFielder={vi.fn()}
        onConfirm={vi.fn()}
        isProcessing={false}
        {...over}
      />
    );

    it("is never taken for \"Not sure who\"", () => {
      const onFielderChange = vi.fn();
      render(caught({ onFielderChange }));
      expect(screen.getByRole("radio", { name: "Not sure who" })).toBeEnabled();
      const box = screen.getByRole("searchbox");
      // "su" of Suresh is also in "sure".
      for (const typed of ["su", "sur", "no", "who"]) {
        fireEvent.change(box, { target: { value: typed } });
        expect(screen.queryByRole("radio", { name: "Not sure who" })).toBeNull();
        fireEvent.keyDown(box, { key: "Enter" });
      }
      expect(onFielderChange).not.toHaveBeenCalledWith("unknown-fielder");
    });

    it("drops a fielder the server would not add, but not \"Not sure who\"", () => {
      const onFielderChange = vi.fn();
      const more = [
        ...mockFielders,
        { user_id: "u-new", user: { full_name: "Amit Kale" } },
      ];
      const { rerender } = render(
        caught({ onFielderChange, fielderId: "u-new", bowlingTeamPlayers: more }),
      );
      expect(onFielderChange).not.toHaveBeenCalled();
      rerender(caught({ onFielderChange, fielderId: "u-new" }));
      expect(onFielderChange).toHaveBeenCalledWith("");
      onFielderChange.mockClear();
      rerender(caught({ onFielderChange, fielderId: "unknown-fielder", bowlingTeamPlayers: more }));
      rerender(caught({ onFielderChange, fielderId: "unknown-fielder" }));
      expect(onFielderChange).not.toHaveBeenCalled();
    });
  });
});
