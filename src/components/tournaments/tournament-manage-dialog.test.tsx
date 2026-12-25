import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { TournamentManageDialog } from "./tournament-manage-dialog";
import { updateTournament, deleteTournament } from "~/app/tournaments/actions";
import { toast } from "sonner";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

vi.mock("~/app/tournaments/actions", () => ({
  updateTournament: vi.fn(),
  deleteTournament: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// The list of a select asks for both; jsdom has neither.
Element.prototype.scrollIntoView ??= vi.fn();
Element.prototype.hasPointerCapture ??= vi.fn(() => false);

describe("TournamentManageDialog Component", () => {
  const dummyTournament = {
    id: "tourn-1",
    name: "Summer Championship 2026",
    description: "Annual club cup",
    tournament_format: "league",
    match_format: "T20",
    overs_per_innings: 20,
    venue: "Oval Ground",
    start_date: "2026-06-01",
    end_date: "2026-06-15",
    season_id: "season-1",
  };

  const dummySeasons = [
    { id: "season-1", name: "2026 Summer Season" },
    { id: "season-2", name: "2025 Winter Season" },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it("shows how it stands by its days, and closes nothing by itself", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-10T06:00:00Z"), toFake: ["Date"] });
    vi.mocked(updateTournament).mockResolvedValueOnce({ success: true } as never);
    // Made as "upcoming", which nobody changes on the first day.
    render(
      <TournamentManageDialog tournament={{ ...dummyTournament, status: "upcoming" }} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );
    expect(screen.getByLabelText("Status")).toHaveTextContent("Ongoing");
    fireEvent.change(screen.getByLabelText("End date"), {
      target: { value: "2026-06-09" },
    });
    expect(screen.getByLabelText("Status")).toHaveTextContent("Ended");

    fireEvent.submit(screen.getByTestId("tournament-manage-form"));
    await waitFor(() => expect(updateTournament).toHaveBeenCalled());
    expect(vi.mocked(updateTournament).mock.calls[0]![1].has("status")).toBe(false);
  });

  it("renders manage trigger button and opens dialog", () => {
    render(
      <TournamentManageDialog
        tournament={dummyTournament}
        seasons={dummySeasons}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: /manage tournament settings/i,
    });
    expect(trigger).toBeInTheDocument();

    fireEvent.click(trigger);

    expect(
      screen.getByRole("heading", {
        name: /manage summer championship 2026/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tournament name")).toHaveValue(
      "Summer Championship 2026",
    );
  });

  it("submits updated details to updateTournament action", async () => {
    vi.mocked(updateTournament).mockResolvedValueOnce({ success: true } as never);

    render(
      <TournamentManageDialog
        tournament={dummyTournament}
        seasons={dummySeasons}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );

    const nameInput = screen.getByLabelText("Tournament name");
    fireEvent.change(nameInput, {
      target: { value: "Updated Summer Cup 2026" },
    });

    const form = screen.getByTestId("tournament-manage-form");
    fireEvent.submit(form);

    await waitFor(() => {
      expect(updateTournament).toHaveBeenCalledWith(
        "tourn-1",
        expect.any(FormData),
      );
      expect(toast.success).toHaveBeenCalledWith("Tournament settings saved");
    });
  });

  it("asks whether the last batter bats on alone", async () => {
    vi.mocked(updateTournament).mockResolvedValue({ success: true } as never);
    render(<TournamentManageDialog tournament={{ ...dummyTournament, last_man_stands: true }} />);
    const saved = async (n: number) => {
      fireEvent.submit(screen.getByTestId("tournament-manage-form"));
      await waitFor(() => expect(updateTournament).toHaveBeenCalledTimes(n));
      return vi.mocked(updateTournament).mock.calls[n - 1]![1].get("last_man_stands");
    };
    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: /manage tournament settings/i }));
      return screen.getByLabelText("The last batter bats on alone");
    };
    expect(open()).toBeChecked();
    expect(await saved(1)).toBe("true");
    await waitFor(() => expect(screen.queryByTestId("tournament-manage-form")).toBeNull());
    fireEvent.click(open());
    expect(await saved(2)).toBe("false");
  });

  it("validates that tournament name cannot be empty", async () => {
    render(
      <TournamentManageDialog
        tournament={dummyTournament}
        seasons={dummySeasons}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );

    const nameInput = screen.getByLabelText("Tournament name");
    fireEvent.change(nameInput, { target: { value: "   " } });

    const form = screen.getByTestId("tournament-manage-form");
    fireEvent.submit(form);

    expect(toast.error).toHaveBeenCalledWith("Tournament name is required");
    expect(updateTournament).not.toHaveBeenCalled();
  });

  it("switches to the Delete tab and deletes the tournament when confirmed", async () => {
    vi.mocked(deleteTournament).mockResolvedValueOnce({ success: true } as never);

    render(
      <TournamentManageDialog
        tournament={dummyTournament}
        seasons={dummySeasons}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );

    // Switch to the Delete tab
    const dangerTab = screen.getByRole("tab", { name: "Delete" });
    fireEvent.pointerDown(dangerTab, { button: 0, ctrlKey: false });
    fireEvent.click(dangerTab);
    fireEvent.keyDown(dangerTab, { key: "Enter" });
    fireEvent.keyDown(dangerTab, { key: " " });

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /permanently delete tournament/i,
        }),
      ).toBeInTheDocument();
    });

    const deleteBtn = screen.getByRole("button", {
      name: /permanently delete tournament/i,
    });
    expect(deleteBtn).toBeDisabled();

    // Type the confirmation tournament name
    const confirmInput = screen.getByLabelText(/type .* to confirm:/i);
    fireEvent.change(confirmInput, {
      target: { value: "Summer Championship 2026" },
    });

    expect(deleteBtn).not.toBeDisabled();

    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(deleteTournament).toHaveBeenCalledWith("tourn-1");
      expect(toast.success).toHaveBeenCalledWith("Tournament deleted");
    });
  });

  it("sends the status, overs and wickets, keeping the format in step with the overs", async () => {
    vi.mocked(updateTournament).mockResolvedValueOnce({ success: true } as never);
    render(
      <TournamentManageDialog
        tournament={{ ...dummyTournament, status: "ongoing", wickets_per_innings: 8 }}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );
    fireEvent.keyDown(screen.getByLabelText("Status"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "Completed" }));
    expect(screen.getByLabelText("Status")).toHaveTextContent("Completed");
    fireEvent.change(screen.getByLabelText("Overs per innings"), {
      target: { value: "10" },
    });
    fireEvent.submit(screen.getByTestId("tournament-manage-form"));

    await waitFor(() => expect(updateTournament).toHaveBeenCalled());
    const fd = vi.mocked(updateTournament).mock.calls[0]![1];
    expect(fd.get("status")).toBe("completed");
    expect(fd.get("overs_per_innings")).toBe("10");
    expect(fd.get("match_format")).toBe("T10");
    expect(fd.get("wickets_per_innings")).toBe("8");
  });

  it("starts from the format's overs when the tournament stores none", () => {
    render(
      <TournamentManageDialog
        tournament={{ ...dummyTournament, match_format: "ODI", overs_per_innings: null }}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );
    expect(screen.getByLabelText("Overs per innings")).toHaveValue(50);
  });

  it("says so when the server cannot be reached", async () => {
    vi.mocked(updateTournament).mockRejectedValueOnce(new TypeError("fetch"));
    render(<TournamentManageDialog tournament={dummyTournament} />);
    fireEvent.click(
      screen.getByRole("button", { name: /manage tournament settings/i }),
    );
    fireEvent.submit(screen.getByTestId("tournament-manage-form"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Could not reach the server. Try again.",
      ),
    );
  });
});
