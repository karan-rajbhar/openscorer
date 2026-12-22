import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BatsmenDialog } from "./BatsmenDialog";
import type { TeamPlayer } from "~/lib/match-types";

describe("BatsmenDialog", () => {
  const mockPlayers: TeamPlayer[] = [
    {
      id: "tp-1",
      team_id: "team-1",
      user_id: "user-1",
      user: { id: "user-1", full_name: "Virat Kohli" },
    },
    {
      id: "tp-2",
      team_id: "team-1",
      user_id: "user-2",
      user: { id: "user-2", full_name: "Rohit Sharma" },
    },
  ];

  it("renders BatsmenDialog with Striker and Non-Striker fields", () => {
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        strikerId={null}
        nonStrikerId={null}
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Choose the opening batters" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("role-band-batting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose both batters" })).toBeDisabled();
    expect(screen.getByText("Striker")).toBeInTheDocument();
    expect(screen.getByText("Non-striker")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Virat Kohli/ }),
    ).toBeInTheDocument();
  });

  it("adds a new player inline and puts them in the open slot", async () => {
    const onCreatePlayer = vi.fn().mockResolvedValue("user-new");
    const onConfirm = vi.fn();
    const { rerender } = render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        battingTeamName="Mumbai"
        strikerId={null}
        nonStrikerId={null}
        onConfirm={onConfirm}
        isProcessing={false}
        onCreatePlayer={onCreatePlayer}
      />,
    );
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "KL Rahul" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Add .KL Rahul. as a new player to Mumbai/ }),
    );
    await waitFor(() =>
      expect(onCreatePlayer).toHaveBeenCalledWith("KL Rahul"),
    );
    // The squad reloads with the new player in it.
    rerender(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={[
          ...mockPlayers,
          {
            id: "tp-new",
            team_id: "team-1",
            user_id: "user-new",
            user: { id: "user-new", full_name: "KL Rahul" },
          },
        ]}
        battingTeamName="Mumbai"
        strikerId={null}
        nonStrikerId={null}
        onConfirm={onConfirm}
        isProcessing={false}
        onCreatePlayer={onCreatePlayer}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Rohit Sharma/ }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Start with KL Rahul on strike and Rohit Sharma",
      }),
    );
    expect(onConfirm).toHaveBeenCalledWith({
      strikerId: "user-new",
      nonStrikerId: "user-2",
    });
  });

  it("fills the striker then the non-striker, changing nothing before Confirm", () => {
    const onConfirm = vi.fn();
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        strikerId={null}
        nonStrikerId={null}
        onConfirm={onConfirm}
        isProcessing={false}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Virat Kohli/ }));
    // Picking the non-striker now, the striker chosen stays in the list,
    // marked with their end, and the hint says so (S13).
    expect(screen.getByRole("radio", { name: /Virat Kohli/ })).toHaveAccessibleName(
      /Striker/,
    );
    expect(
      screen.getByText(
        "Now tap the non-striker. Virat Kohli stays marked as striker.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Rohit Sharma/ }));
    // Both stay marked, each with their own end.
    expect(screen.getByRole("radio", { name: /Rohit Sharma/ })).toHaveAccessibleName(
      /Non-striker/,
    );
    expect(screen.getByRole("radio", { name: /Virat Kohli/ })).toHaveAccessibleName(
      /Striker/,
    );
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Start with Virat Kohli on strike and Rohit Sharma",
      }),
    );
    expect(onConfirm).toHaveBeenCalledWith({
      strikerId: "user-1",
      nonStrikerId: "user-2",
    });
  });

  describe("after a wicket", () => {
    const players: TeamPlayer[] = [
      ...mockPlayers,
      {
        id: "tp-3",
        team_id: "team-1",
        user_id: "user-3",
        user: { id: "user-3", full_name: "Shubman Gill" },
      },
      {
        id: "tp-4",
        team_id: "team-1",
        user_id: "user-4",
        user: { id: "user-4", full_name: "Shreyas Iyer" },
      },
    ];
    const afterWicket = (onConfirm = vi.fn()) =>
      render(
        <BatsmenDialog
          open={true}
          onOpenChange={vi.fn()}
          battingTeamPlayers={players}
          battingPerformances={[
            {
              id: "bp-2",
              match_id: "m",
              innings_id: "i",
              user_id: "user-2",
              runs_scored: 12,
              balls_faced: 9,
              fours: 2,
              sixes: 0,
              is_out: true,
              dismissal_type: "bowled",
            },
          ]}
          dismissedPlayerIds={new Set(["user-2"])}
          strikerId="user-1"
          nonStrikerId={null}
          onConfirm={onConfirm}
          isProcessing={false}
        />,
      );

    it("picks nobody for the scorer and lists only who can come in", () => {
      const onConfirm = vi.fn();
      afterWicket(onConfirm);
      expect(
        screen.getByRole("heading", { name: "Choose the new batter" }),
      ).toBeInTheDocument();
      // No "Next in": the empty end stays empty until a batter is tapped.
      expect(screen.queryByText("Next in")).toBeNull();
      const confirm = screen.getByRole("button", { name: "Confirm new batter" });
      expect(confirm).toBeDisabled();
      // The batter who is out and the one not out are not in the list.
      expect(screen.queryByRole("radio", { name: /Rohit Sharma/ })).toBeNull();
      expect(screen.queryByRole("radio", { name: /Virat Kohli/ })).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: /Shubman Gill/ }));
      fireEvent.click(confirm);
      expect(onConfirm).toHaveBeenCalledWith({
        strikerId: "user-1",
        nonStrikerId: "user-3",
      });
    });

    it("keeps the not-out batter: a pick always fills the empty end", () => {
      const onConfirm = vi.fn();
      afterWicket(onConfirm);
      const notOut = screen.getByRole("button", { name: /Striker.*Virat Kohli/ });
      expect(notOut).toBeDisabled();
      expect(notOut).toHaveTextContent("Not out");
      fireEvent.click(screen.getByRole("radio", { name: /Shreyas Iyer/ }));
      fireEvent.click(screen.getByRole("button", { name: /^Confirm/ }));
      expect(onConfirm).toHaveBeenCalledWith({
        strikerId: "user-1",
        nonStrikerId: "user-4",
      });
    });

    it("puts the new batter on strike with Swap ends", () => {
      const onConfirm = vi.fn();
      afterWicket(onConfirm);
      fireEvent.click(screen.getByRole("button", { name: "Swap ends" }));
      fireEvent.click(screen.getByRole("radio", { name: /Shreyas Iyer/ }));
      fireEvent.click(screen.getByRole("button", { name: /^Confirm/ }));
      expect(onConfirm).toHaveBeenCalledWith({
        strikerId: "user-4",
        nonStrikerId: "user-1",
      });
    });
  });

  it("swaps ends when the batter at the other end is picked", () => {
    const onConfirm = vi.fn();
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        strikerId="user-1"
        nonStrikerId="user-2"
        onConfirm={onConfirm}
        isProcessing={false}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Rohit Sharma/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Confirm/ }));
    expect(onConfirm).toHaveBeenCalledWith({
      strikerId: "user-2",
      nonStrikerId: "user-1",
    });
  });

  it("disables Confirm button when striker or non-striker is missing", () => {
    // Nobody is left to suggest, so the empty end stays empty.
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        dismissedPlayerIds={new Set(["user-2"])}
        strikerId="user-1"
        nonStrikerId={null}
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );

    const confirmButton = screen.getByRole("button", { name: /^Confirm/ });
    expect(confirmButton).toBeDisabled();
  });

  it("enables Confirm button when both striker and non-striker are chosen", () => {
    const handleConfirm = vi.fn();

    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        strikerId="user-1"
        nonStrikerId="user-2"
        onConfirm={handleConfirm}
        isProcessing={false}
      />,
    );

    const confirmButton = screen.getByRole("button", { name: /^Confirm/ });
    expect(confirmButton).toBeEnabled();

    fireEvent.click(confirmButton);
    expect(handleConfirm).toHaveBeenCalledTimes(1);
  });

  it("disables Confirm button and filters or disables bowler when bowler or bowling player is selected", () => {
    const bowlingTeamPlayerIds = new Set(["user-bowler-1"]);
    const handleConfirm = vi.fn();

    const { rerender } = render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        bowlingTeamPlayerIds={bowlingTeamPlayerIds}
        currentBowlerId="user-1"
        strikerId="user-1"
        nonStrikerId="user-2"
        onConfirm={handleConfirm}
        isProcessing={false}
      />,
    );

    // Confirm is disabled because striker is currentBowlerId
    expect(screen.getByRole("button", { name: /^Confirm/ })).toBeDisabled();

    // If striker is an opposing team player in bowlingTeamPlayerIds
    rerender(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mockPlayers}
        bowlingTeamPlayerIds={bowlingTeamPlayerIds}
        currentBowlerId={null}
        strikerId="user-bowler-1"
        nonStrikerId="user-2"
        onConfirm={handleConfirm}
        isProcessing={false}
      />,
    );

    expect(screen.getByRole("button", { name: /^Confirm/ })).toBeDisabled();
  });

  it("filters out opposing team players from selectable batting list when in bowlingTeamPlayerIds", () => {
    const mixedPlayers: TeamPlayer[] = [
      ...mockPlayers,
      {
        id: "tp-3",
        team_id: "team-2",
        user_id: "user-opp-3",
        user: { id: "user-opp-3", full_name: "Opposing Bowler" },
      },
    ];

    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={mixedPlayers}
        bowlingTeamPlayerIds={new Set(["user-opp-3"])}
        currentBowlerId={null}
        strikerId={null}
        nonStrikerId={null}
        onConfirm={vi.fn()}
        isProcessing={false}
      />,
    );

    expect(screen.queryByText("Opposing Bowler")).not.toBeInTheDocument();
  });
});

describe("BatsmenDialog with nobody left to bat", () => {
  it("offers ending the innings (all out) next to adding a player", () => {
    const players: TeamPlayer[] = [
      { id: "t1", team_id: "team-1", user_id: "a", user: { id: "a", full_name: "A" } },
      { id: "t2", team_id: "team-1", user_id: "b", user: { id: "b", full_name: "B" } },
      { id: "t3", team_id: "team-1", user_id: "c", user: { id: "c", full_name: "C" } },
    ];
    const onEndInnings = vi.fn();
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        dismissedPlayerIds={new Set(["b", "c"])}
        strikerId="a"
        nonStrikerId={null}
        onConfirm={vi.fn()}
        isProcessing={false}
        onEndInnings={onEndInnings}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Everyone in the squad has batted",
    );
    fireEvent.click(screen.getByRole("button", { name: "End innings (all out)" }));
    expect(onEndInnings).toHaveBeenCalledTimes(1);
  });
});

describe("BatsmenDialog changing one batter", () => {
  it("replaces only the batter whose Change was tapped", () => {
    const players: TeamPlayer[] = ["a", "b", "c"].map((id) => ({
      id: `t-${id}`,
      team_id: "team-1",
      user_id: id,
      user: { id, full_name: id.toUpperCase() },
    }));
    const onConfirm = vi.fn();
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        strikerId="a"
        nonStrikerId="b"
        focusEnd="nonStriker"
        onConfirm={onConfirm}
        isProcessing={false}
      />,
    );
    expect(screen.getByText("Change B")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^C/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Confirm/ }));
    expect(onConfirm).toHaveBeenCalledWith({ strikerId: "a", nonStrikerId: "c" });
  });

  it("offers Retire, not a replacement, for a batter who has batted", () => {
    const players: TeamPlayer[] = ["a", "b", "c"].map((id) => ({
      id: `t-${id}`,
      team_id: "team-1",
      user_id: id,
      user: { id, full_name: id.toUpperCase() },
    }));
    const batted = (user_id: string, runs: number, balls: number) => ({
      id: `i1_${user_id}`,
      match_id: "m1",
      innings_id: "i1",
      user_id,
      runs_scored: runs,
      balls_faced: balls,
      fours: 0,
      sixes: 0,
      is_out: false,
    });
    const onConfirm = vi.fn();
    const onRetire = vi.fn();
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        battingPerformances={[batted("a", 12, 8), batted("b", 0, 0)]}
        strikerId="a"
        nonStrikerId="b"
        focusEnd="striker"
        onConfirm={onConfirm}
        onRetire={onRetire}
        isProcessing={false}
      />,
    );
    // No list to pick a replacement from: A would be left "not out" off
    // the crease with their runs.
    expect(screen.getByRole("status")).toHaveTextContent(
      "A has batted (12 off 8)",
    );
    expect(screen.queryByRole("radio", { name: /^C/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retire A" }));
    expect(onRetire).toHaveBeenCalledWith("a");

    // The other batter has not faced a ball: still changeable.
    fireEvent.click(screen.getByRole("button", { name: /Non-striker/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^C/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Confirm/ }));
    expect(onConfirm).toHaveBeenCalledWith({ strikerId: "a", nonStrikerId: "c" });
  });

  it("counts a batter in a stand as batted, with no runs or balls of their own", () => {
    const players: TeamPlayer[] = ["a", "b", "c"].map((id) => ({
      id: `t-${id}`,
      team_id: "team-1",
      user_id: id,
      user: { id, full_name: id.toUpperCase() },
    }));
    const row = (user_id: string, runs: number, balls: number) => ({
      id: `i1_${user_id}`,
      match_id: "m1",
      innings_id: "i1",
      user_id,
      runs_scored: runs,
      balls_faced: balls,
      fours: 0,
      sixes: 0,
      is_out: false,
    });
    const onConfirm = vi.fn();
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        // A faced two dots with B at the other end.
        battingPerformances={[row("a", 0, 2), row("b", 0, 0)]}
        partnerships={[{ batsman1_id: "a", batsman2_id: "b", runs: 0 }]}
        strikerId="a"
        nonStrikerId="b"
        focusEnd="nonStriker"
        onConfirm={onConfirm}
        onRetire={vi.fn()}
        onReplace={vi.fn()}
        isProcessing={false}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "B has been at the crease for a ball.",
    );
    expect(screen.queryByRole("radio", { name: /^C/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Wrong player: replace B" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retire B" })).toBeInTheDocument();
  });

  it("corrects a wrong pick after balls: the runs and balls go to the right player", async () => {
    const players: TeamPlayer[] = ["a", "b", "c", "d"].map((id) => ({
      id: `t-${id}`,
      team_id: "team-1",
      user_id: id,
      user: { id, full_name: id.toUpperCase() },
    }));
    const row = (user_id: string, runs: number, balls: number) => ({
      id: `i1_${user_id}`,
      match_id: "m1",
      innings_id: "i1",
      user_id,
      runs_scored: runs,
      balls_faced: balls,
      fours: 0,
      sixes: 0,
      is_out: false,
    });
    const onReplace = vi.fn().mockResolvedValue({ error: null });
    render(
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        // D is out of the innings already; C has not batted.
        battingPerformances={[
          row("a", 12, 8),
          row("b", 3, 4),
          { ...row("d", 5, 6), is_out: true },
        ]}
        strikerId="a"
        nonStrikerId="b"
        focusEnd="striker"
        onConfirm={vi.fn()}
        onRetire={vi.fn()}
        onReplace={onReplace}
        isProcessing={false}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Wrong player: replace A" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "A's 12 runs off 8 balls in this innings",
    );
    // Only who can have been batting instead: not at the crease, not batted.
    expect(screen.getByRole("radio", { name: /^C/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^B/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /^D/ })).toBeNull();
    // Nobody is picked for the scorer.
    const confirm = screen.getByRole("button", {
      name: "Choose who was batting",
    });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /^C/ }));
    fireEvent.click(screen.getByRole("button", { name: "Replace with C" }));
    expect(onReplace).toHaveBeenCalledWith("a", "c");
  });

  it("drops a pick whose player the server would not add, and asks for that end again", async () => {
    const added: TeamPlayer = {
      id: "tp-new",
      team_id: "team-1",
      user_id: "user-new",
      user: { id: "user-new", full_name: "Amit Kale" },
    };
    const onConfirm = vi.fn();
    const dialog = (players: TeamPlayer[]) => (
      <BatsmenDialog
        open={true}
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        strikerId={null}
        nonStrikerId={null}
        onConfirm={onConfirm}
        isProcessing={false}
      />
    );
    const squad: TeamPlayer[] = [
      ["user-1", "Virat Kohli"],
      ["user-2", "Rohit Sharma"],
    ].map(([id, full_name]) => ({
      id: `tp-${id}`,
      team_id: "team-1",
      user_id: id!,
      user: { id: id!, full_name: full_name! },
    }));
    const { rerender } = render(dialog([...squad, added]));
    fireEvent.click(screen.getByRole("radio", { name: /Amit Kale/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Rohit Sharma/ }));
    rerender(dialog(squad));
    expect(screen.queryByText("Unknown")).toBeNull();
    expect(screen.queryByText("Amit Kale")).toBeNull();
    // The end that is empty again is the one being filled.
    fireEvent.click(screen.getByRole("radio", { name: /Virat Kohli/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Start with/ }));
    expect(onConfirm).toHaveBeenCalledWith({
      strikerId: "user-1",
      nonStrikerId: "user-2",
    });
  });
});
