import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BatsmenDialog } from "./BatsmenDialog";
import { BowlerDialog } from "./BowlerDialog";
import { PickerMatchState } from "./PickerMatchState";

const state = (over: Partial<Parameters<typeof PickerMatchState>[0]> = {}) => (
  <PickerMatchState
    score="110/3"
    overs="14.0"
    chase="Strikers need 37 runs from 36 balls"
    lastBall="1"
    {...over}
  />
);

describe("the match at the top of the pickers", () => {
  it("says the score, the overs and the chase", () => {
    render(state());
    expect(screen.getByTestId("picker-match-state")).toHaveTextContent(
      "110/3 14.0 ovStrikers need 37 runs from 36 balls",
    );
    // Nothing to take back unless the picker is up because of a ball.
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("takes the last ball back, saying which", () => {
    const onUndo = vi.fn();
    const { rerender } = render(state({ onUndo }));
    fireEvent.click(
      screen.getByRole("button", { name: "Undo last ball: 1 run" }),
    );
    expect(onUndo).toHaveBeenCalledTimes(1);
    rerender(state({ onUndo, lastBall: "W" }));
    expect(
      screen.getByRole("button", { name: "Undo last ball: Wicket" }),
    ).toHaveTextContent("Undo last ball");
  });

  it("waits while an undo is on its way", () => {
    const onUndo = vi.fn();
    render(state({ onUndo, undoDisabled: true }));
    const undo = screen.getByRole("button", { name: /^Undo last ball/ });
    expect(undo).toBeDisabled();
    fireEvent.click(undo);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("comes before the players in the bowler and the batter boxes", () => {
    const players = ["Kiran", "Sahil"].map((full_name, i) => ({
      id: `tp-${i}`,
      team_id: "t",
      user_id: `u-${i}`,
      user: { id: `u-${i}`, full_name },
    }));
    const before = (box: HTMLElement) => {
      const [first] = screen.getAllByRole("radio");
      return Boolean(
        box.compareDocumentPosition(first!) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
    };
    const bowler = render(
      <BowlerDialog
        open
        onOpenChange={vi.fn()}
        bowlingTeamPlayers={players}
        currentBowlerId={null}
        lastOverBowlerId={null}
        onConfirm={vi.fn()}
        isProcessing={false}
        matchState={state()}
      />,
    );
    expect(before(screen.getByTestId("picker-match-state"))).toBe(true);
    bowler.unmount();
    render(
      <BatsmenDialog
        open
        onOpenChange={vi.fn()}
        battingTeamPlayers={players}
        strikerId={null}
        nonStrikerId="someone"
        onConfirm={vi.fn()}
        isProcessing={false}
        matchState={state()}
      />,
    );
    expect(before(screen.getByTestId("picker-match-state"))).toBe(true);
  });
});
