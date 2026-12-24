/** On a phone a note lies over the title of a window: what one does in the window, the window says itself. */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { expect, it, vi } from "vitest";
import { Toaster } from "~/components/ui/toaster";
import { makeInnings, makeMatch } from "~/test/factories";
import { ConsoleBanners } from "./console";
import { Scoreboard } from "./scoreboard";
import type { LoadedScreen } from "./use-scoring-screen";

it("starting the next innings takes away the note that asked for its openers, and nothing that went wrong", async () => {
  const next = makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", target_runs: 121 });
  const startNextInnings = vi.fn();
  const s = {
    match: makeMatch({ current_innings: 2, innings: [makeInnings({ total_runs: 120, is_completed: true }), next] }),
    currentInnings: next,
    isScorer: true,
    isChase: true,
    atInningsBreak: true,
    startNextInnings,
  } as unknown as LoadedScreen;
  render(<><Toaster /><ConsoleBanners s={s} /></>);
  act(() => {
    toast.info("Innings break: choose the openers and the bowler for the next innings.");
    toast.error("A ball could not be saved");
  });
  expect(await screen.findByText(/^Innings break: choose/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Start the chase" }));
  expect(startNextInnings).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByText(/^Innings break: choose/)).not.toBeInTheDocument());
  expect(screen.getByText("A ball could not be saved")).toBeInTheDocument();
});

it("the toss's window opens without a note that says the same", async () => {
  const setTossDialogDismissed = vi.fn();
  const s = {
    matchId: "m1",
    match: makeMatch({ status: "scheduled" }),
    isScorer: true,
    lastBalls: [],
    rawDeliveries: [],
    battingTeamPlayers: [],
    bowlingTeamPlayers: [],
    setTossDialogDismissed,
  } as unknown as LoadedScreen;
  const info = vi.spyOn(toast, "info");
  render(<Scoreboard s={s} />);
  const taps = [...screen.getAllByRole("button", { name: "Assign" }), screen.getByRole("button", { name: "Change current bowler" })];
  expect(taps).toHaveLength(3);
  for (const tap of taps) fireEvent.click(tap);
  expect(setTossDialogDismissed.mock.calls).toEqual([[false], [false], [false]]);
  expect(info).not.toHaveBeenCalled();
});
